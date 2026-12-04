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
 assert.equal(called.url.searchParams.get('page_size'),'100');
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


test('lobbying index page fetches 1000 official LDA filings and returns only compact fields',async()=>{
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
 assert.equal(called.url.searchParams.get('page_size'),'1000');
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
