import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../workers/politics-gateway.mjs';
const req=path=>new Request('https://example.workers.dev'+path);

test('LDA adapter maps voter search modes to documented filings filters',async()=>{
 let called;
 const fake=async (url,opts)=>{called={url:new URL(url),opts};return new Response(JSON.stringify({count:1,results:[]}),{status:200});};
 const r=await handle(req('/api/lda?mode=issue&q=Charlotte%20Woodward&year=2026&limit=5'),{LDA_API_KEY:'test-key'},{},fake);
 assert.equal(r.status,200);
 assert.equal(called.url.hostname,'lda.gov');
 assert.equal(called.url.pathname,'/api/v1/filings/');
 assert.equal(called.url.searchParams.get('filing_year'),'2026');
 assert.equal(called.url.searchParams.get('filing_specific_lobbying_issues'),'Charlotte Woodward');
 assert.equal(called.url.searchParams.get('page_size'),'5');
 assert.equal(called.url.searchParams.get('ordering'),'-dt_posted');
 assert.equal(called.url.searchParams.has('search'),false);
 assert.equal(called.opts.headers.Authorization,'Token test-key');
});
for(const [mode,param] of [['client','client_name'],['registrant','registrant_name']]){
 test('LDA '+mode+' search uses '+param,async()=>{
  let url;
  const fake=async u=>{url=new URL(u);return new Response('{"count":0,"results":[]}');};
  const r=await handle(req('/api/lda?mode='+mode+'&q=Example&year=2026'),{LDA_API_KEY:'key'},{},fake);
  assert.equal(r.status,200);
  assert.equal(url.searchParams.get(param),'Example');
 });
}
test('LDA search validates mode, year, and query before upstream fetch',async()=>{
 let calls=0;
 for(const path of ['/api/lda?mode=bad&q=x','/api/lda?mode=issue&q=&year=2026','/api/lda?mode=issue&q=test&year=1998']){
  const r=await handle(req(path),{LDA_API_KEY:'key'},{},async()=>{calls++;return new Response('{}');});
  assert.equal(r.status,400,path);
 }
 assert.equal(calls,0);
});


test('LDA all-filings mode supports pagination without a search query',async()=>{
 let called;
 const fake=async (url,opts)=>{called={url:new URL(url),opts};return new Response(JSON.stringify({count:50,next:null,results:[]}),{status:200});};
 const r=await handle(req('/api/lda?mode=all&year=2026&page=3&limit=100'),{LDA_API_KEY:'test-key'},{},fake);
 assert.equal(r.status,200);
 assert.equal(called.url.searchParams.get('filing_year'),'2026');
 assert.equal(called.url.searchParams.get('page'),'3');
 assert.equal(called.url.searchParams.get('page_size'),'25');
 assert.equal(called.url.searchParams.has('filing_specific_lobbying_issues'),false);
 assert.equal(called.url.searchParams.has('client_name'),false);
 assert.equal(called.url.searchParams.has('registrant_name'),false);
});

test('LDA all-filings mode rejects invalid page values',async()=>{
 let calls=0;
 const r=await handle(req('/api/lda?mode=all&year=2026&page=0'),{LDA_API_KEY:'key'},{},async()=>{calls++;return new Response('{}');});
 assert.equal(r.status,400);
 assert.equal(calls,0);
});


test('LDA gateway preserves up to 100 filing rows instead of generic 35-row cleaning cap',async()=>{
 const results=Array.from({length:100},(_,i)=>({filing_uuid:'row-'+i,client:{name:'Client '+i}}));
 const fake=async()=>new Response(JSON.stringify({count:100,next:null,previous:null,results}),{status:200});
 const r=await handle(req('/api/lda?mode=all&year=2026&page=1&limit=100'),{LDA_API_KEY:'key'},{},fake);
 const body=await r.json();
 assert.equal(body.data.results.length,100);
});


test('lobbying bulk proxy only forwards whitelisted official House LD ZIPs',async()=>{
 let called='';
 const fake=async (url,opts)=>{
  called=String(url);
  return new Response(new Uint8Array([0x50,0x4b,0x03,0x04]),{
   status:200,
   headers:{'Content-Type':'application/x-zip-compressed'}
  });
 };
 const r=await handle(req('/api/lobbying-bulk?file=2026_1stQuarter_XML.zip'),{}, {}, fake);
 assert.equal(r.status,200);
 assert.equal(called,'https://disclosurespreview.house.gov/data/LD/2026_1stQuarter_XML.zip');
 const bytes=new Uint8Array(await r.arrayBuffer());
 assert.deepEqual([...bytes],[0x50,0x4b,0x03,0x04]);
});

test('lobbying bulk proxy rejects arbitrary paths without fetching them',async()=>{
 let calls=0;
 const r=await handle(req('/api/lobbying-bulk?file=../../secret'),{}, {},async()=>{calls++;return new Response('bad');});
 assert.equal(r.status,400);
 assert.equal(calls,0);
});


test('lobbying index page requests the official 25-row page size, tolerates larger pages and returns only compact fields',async()=>{
 let called;
 const results=Array.from({length:1000},(_,i)=>({
  filing_uuid:'f-'+i,
  filing_type:'Q1',
  filing_year:2026,
  dt_posted:'2026-01-01T00:00:00Z',
  filing_document_url:'https://lda.gov/filings/'+i,
  registrant:{name:'Firm '+i,contact_name:'private detail'},
  client:{id:i,name:'Client '+i,general_description:'Business',client_government_entity:null,state:'CA',country:'US',country_display:'United States of America',address_1:'omit me'},
  lobbying_activities:[{general_issue_code:'TAX',general_issue_code_display:'Taxation/Internal Revenue Code',description:'omit long text',government_entities:[{name:'HOUSE OF REPRESENTATIVES'}]}],
  foreign_entities:[{name:'omit'}]
 }));
 const fake=async (url,opts)=>{
  called={url:new URL(url),opts};
  return new Response(JSON.stringify({count:84271,next:'https://lda.gov/api/v1/filings/?page=2',results}),{status:200});
 };
 const r=await handle(req('/api/lobbying-index-page?year=2026&page=1'),{LDA_API_KEY:'test-key'},{},fake);
 assert.equal(r.status,200);
 assert.equal(called.url.hostname,'lda.gov');
 assert.equal(called.url.searchParams.get('page_size'),'25');
 assert.equal(called.url.searchParams.get('page'),'1');
 assert.equal(called.opts.headers.Authorization,'Token test-key');
 const body=await r.json();
 assert.equal(body.count,84271);
 assert.equal(body.nextPage,2);
 assert.equal(body.results.length,1000);
 assert.deepEqual(body.results[0].registrant,{name:'Firm 0'});
 assert.equal(body.results[0].client.name,'Client 0');
 assert.equal(body.results[0].client.address_1,undefined);
 assert.equal(body.results[0].lobbying_activities[0].description,undefined);
 assert.deepEqual(body.results[0].lobbying_activities[0].government_entities,['HOUSE OF REPRESENTATIVES']);
 assert.equal(body.results[0].foreign_entities,undefined);
});

test('lobbying index page validates year and page before upstream fetch',async()=>{
 let calls=0;
 for(const path of ['/api/lobbying-index-page?year=1998&page=1','/api/lobbying-index-page?year=2026&page=0']){
  const r=await handle(req(path),{LDA_API_KEY:'key'},{},async()=>{calls++;return new Response('{}');});
  assert.equal(r.status,400);
 }
 assert.equal(calls,0);
});


test('LDA live search preserves filing details needed by the Lobbying Influence modal',async()=>{
 const results=[{
  filing_uuid:'aipac-q2',
  filing_type:'Q2',
  filing_type_display:'2nd Quarter Report',
  filing_year:2026,
  filing_period:'second_quarter',
  filing_period_display:'2nd Quarter (Apr 1 - Jun 30)',
  filing_document_url:'https://lda.gov/filings/public/filing/aipac-q2/print/',
  income:null,
  expenses:'810990.00',
  dt_posted:'2026-07-14T10:27:03-04:00',
  registrant:{id:1,name:'American Israel Public Affairs Committee',contact_name:'Rachel Hirsch'},
  client:{id:2,name:'AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE'},
  lobbying_activities:[{
   general_issue_code:'FOR',
   general_issue_code_display:'Foreign Relations',
   description:'Issues related to U.S.-Israel relations and H.R. 8800.',
   foreign_entity_issues:'',
   government_entities:[{id:1,name:'SENATE'},{id:2,name:'HOUSE OF REPRESENTATIVES'}],
   lobbyists:[{
    lobbyist:{id:10,first_name:'Marvin',middle_name:null,last_name:'Feuer',suffix:null},
    covered_position:null,new:false
   },{
    lobbyist:{id:11,first_name:'Lillian',middle_name:null,last_name:'Adelstein',suffix:null},
    covered_position:'Legislative Correspondent',new:true
   }]
  }],
  foreign_entities:[],
  affiliated_organizations:[]
 }];
 const fake=async()=>new Response(JSON.stringify({count:1,next:null,previous:null,results}),{status:200});
 const r=await handle(req('/api/lda?mode=client&q=AIPAC&year=2026&limit=10'),{LDA_API_KEY:'key'},{},fake);
 const body=await r.json();
 const row=body.data.results[0];
 assert.equal(row.lobbying_activities[0].description,'Issues related to U.S.-Israel relations and H.R. 8800.');
 assert.equal(row.lobbying_activities[0].government_entities[0].name,'SENATE');
 assert.equal(row.lobbying_activities[0].lobbyists[0].lobbyist.first_name,'Marvin');
 assert.equal(row.lobbying_activities[0].lobbyists[1].covered_position,'Legislative Correspondent');
 assert.equal(row.expenses,'810990.00');
 assert.equal(row.filing_document_url,'https://lda.gov/filings/public/filing/aipac-q2/print/');
});

test('both LDA routes accept this reporting year and refuse a future year',async()=>{
 const year=new Date().getUTCFullYear();
 for(const prefix of ['/api/lda?mode=client&q=Microsoft&','/api/lobbying-index-page?']){
  let calls=0;
  const run=y=>handle(req(prefix+'year='+y),{LDA_API_KEY:'key'},{},async url=>{
   calls++;
   assert.equal(new URL(url).searchParams.get('filing_year'),String(year));
   return Response.json({count:0,next:null,results:[]});
  });
  assert.equal((await run(year)).status,200);
  assert.equal((await run(year+1)).status,400);
  assert.equal(calls,1);
 }
});

test('a malformed or wrong-year LDA page cannot masquerade as an empty index',async()=>{
 for(const data of [{},{count:0,results:null},{count:10,results:[],next:null},
  {count:1,results:[{filing_uuid:'other',filing_year:2025}],next:null}]){
  const res=await handle(req('/api/lobbying-index-page?year=2026'),{LDA_API_KEY:'key'},{},async()=>Response.json(data));
  assert.equal(res.status,502);
 }
});
