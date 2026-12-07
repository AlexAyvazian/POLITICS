import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from '../workers/politics-gateway.mjs';
const vars=['BEA_API_KEY','BLS_API_KEY','CENSUS-API-KEY','CONGRESS_API_KEY','DATA_GOV_API_KEY','EIA_API_KEY','FDA_API_KEY','FDIC_API_KEY','FEC_API_KEY','FEDERAL_RESERVE_API_KEY','GOVINFO_API_KEY','LDA_API_KEY','MAPTILER_API_KEY','NOAA_API_KEY','OPENSTATES_API_KEY','REGULATIONS_API_KEY','USGS_API_KEY'];
const env=Object.fromEntries(vars.map(v=>[v,'test-'+v]));
const req=(p)=>new Request('https://example.workers.dev'+p);
test('catalog lists exactly 26 supported sources',async()=>{
 const r=await handle(req('/api/catalog'),env);
 assert.equal(r.status,200);
 const data=await r.json();
 assert.equal(data.providers.length,26);
 assert.equal(data.providers.find(x=>x.id==='census').configured,true);
});
test('unknown provider gets 404 and cannot SSRF arbitrary URLs',async()=>{
 const r=await handle(req('/api/https://example.com'),env);
 assert.equal(r.status,404);
});
test('validates county, zip, candidate q without upstream calls',async()=>{
 for(const p of ['/api/census','/api/bea','/api/airnow','/api/fec']){
  const r=await handle(req(p),env);
  assert.equal(r.status,400,p);
 }
});
test('adapters use fixed origins, correct bindings and no keys in response',async()=>{
 const cases={
  bea:'/api/bea?county=06019',bls:'/api/bls?county=06019',
  census:'/api/census?county=06019',congress:'/api/congress',
  datagov:'/api/datagov?q=housing',eia:'/api/eia?state=CA',
  fda:'/api/fda',fdic:'/api/fdic?state=CA',fec:'/api/fec?q=Smith',
  fred:'/api/fred?series=UNRATE',govinfo:'/api/govinfo?q=Medicare',lda:'/api/lda?q=Medicare',
  maptiler:'/api/maptiler?q=Fresno',
  noaa:'/api/noaa',openstates:'/api/openstates?jurisdiction=ca',
  regulations:'/api/regulations',usgs:'/api/usgs'
 };
 const urls={};
 for(const [provider,path] of Object.entries(cases)){
  const calls=[];
  const fake=async (url,opts)=>{calls.push({url,opts});return new Response(JSON.stringify({items:[{id:provider}]}),{status:200,headers:{'Content-Type':'application/json'}});};
  const result=await handle(req(path),env,{},fake);
  assert.equal(result.status,200,provider);
  const body=await result.json();
  assert.equal(body.provider,provider);
  assert.equal(calls.length,1);
  assert.ok(calls[0].url.startsWith('https://'),provider);
  assert.ok(!JSON.stringify(body).includes('test-'),provider);
  urls[provider]=new URL(calls[0].url).hostname;
 }
 assert.equal(Object.keys(urls).length,17);
 assert.equal(urls.census,'api.census.gov');
});

test('AirNow gateway is keyless and resolves ZIP through official public files',async()=>{
 const calls=[];
 const fake=async url=>{
  calls.push(new URL(url));
  if(String(url).endsWith('/cityzipcodes.csv'))return new Response('City|State|Zipcode|Latitude|Longitude\nFresno|CA|93720|36.8486|-119.7814\n',{status:200});
  return new Response('11/20/26|11/20/26|23:00|PST|0|O|Y|Fresno|CA|36.7806|-119.7929|PM2.5|83|Moderate|No||San Joaquin Valley Unified APCD\n',{status:200});
 };
 const result=await handle(req('/api/airnow?zip=93720'),{}, {},fake);
 assert.equal(result.status,200);
 assert.equal(calls.length,2);
 assert.equal(calls[0].hostname,'files.airnowtech.org');
 assert.equal(calls[1].hostname,'files.airnowtech.org');
 const body=await result.json();
 assert.equal(body.data[0].ReportingArea,'Fresno');
 assert.equal(body.data[0].AQI,83);
});

test('worker does not depend on dashboard-variable renaming or a private database',async()=>{
 const r=await handle(req('/api/census?county=06019'),{'CENSUS_API_KEY':'not-the-actual-binding'});
 assert.equal(r.status,503);
});

test('Open States gateway can request state people with the existing key and keep the bills default',async()=>{
 const seen=[];
 const fetcher=async (url,options)=>{
  seen.push({url,options});
  return new Response(JSON.stringify({results:[{id:'ocd-person/test',name:'Example Person'}]}),{status:200});
 };
 const state=new Request('https://example.workers.dev/api/openstates?jurisdiction=ca&record=people&limit=4');
 const res=await handle(state,env,{},fetcher);
 assert.equal(res.status,200);
 assert.match(new URL(seen[0].url).pathname,/\/people$/);
 assert.equal(seen[0].options.headers['X-API-KEY'],'test-OPENSTATES_API_KEY');
});

test('Congress.gov uses validated existing cross-agency 40-character key when Congress binding is malformed',async()=>{
 const valid='Z'.repeat(40),seen=[];
 const fetcher=async url=>{
  const u=new URL(url);seen.push(u);
  return new Response(JSON.stringify({bills:[{number:'123',title:'Test bill'}]}),{status:200});
 };
 const res=await handle(new Request('https://example.workers.dev/api/congress?limit=1'),
  {CONGRESS_API_KEY:'invalid-39-character-old-key',FEC_API_KEY:valid}, {},fetcher);
 assert.equal(res.status,200);
 assert.equal(seen.length,1);
 assert.equal(seen[0].searchParams.get('api_key'),valid);
 assert.equal((await res.json()).provider,'congress');
});


test('GovInfo topical search uses POST search service without leaking the API key into output',async()=>{
 const seen=[];
 const fetcher=async(url,options)=>{
  seen.push({url:new URL(url),options});
  return new Response(JSON.stringify({count:1,results:[{title:'Official publication',packageId:'TEST-1'}]}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const res=await handle(req('/api/govinfo?q=Medicare&limit=7'),env,{},fetcher);
 assert.equal(res.status,200);
 assert.equal(seen.length,1);
 assert.equal(seen[0].url.hostname,'api.govinfo.gov');
 assert.equal(seen[0].url.pathname,'/search');
 assert.equal(seen[0].options.method,'POST');
 const requestBody=JSON.parse(seen[0].options.body);
 assert.equal(requestBody.query,'Medicare');
 assert.equal(requestBody.pageSize,'7');
 assert.equal(requestBody.offsetMark,'*');
 assert.equal(requestBody.sorts[0].field,'publishdate');
 const body=await res.json();
 assert.equal(body.provider,'govinfo');
 assert.equal(JSON.stringify(body).includes('test-GOVINFO_API_KEY'),false);
});


test('USAspending agency directory is keyless, FY2024-bounded, and not truncated to 35 rows',async()=>{
 const seen=[];
 const results=Array.from({length:80},(_,i)=>({id:i+1,code:'A'+i,name:'Agency '+i,amount:1000+i}));
 const fetcher=async(url,options)=>{
  seen.push({url:new URL(url),options});
  return new Response(JSON.stringify({category:'awarding_agency',page_metadata:{page:1,hasNext:false},results}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const res=await handle(req('/api/usaspending?mode=agency&fy=all&award_type=contracts&page=1'),{}, {},fetcher);
 assert.equal(res.status,200);
 assert.equal(seen.length,1);
 assert.equal(seen[0].url.hostname,'api.usaspending.gov');
 assert.match(seen[0].url.pathname,/spending_by_category\/awarding_agency/);
 const payload=JSON.parse(seen[0].options.body);
 assert.equal(payload.filters.time_period[0].start_date,'2023-10-01');
 assert.ok(payload.filters.award_type_codes.includes('A'));
 assert.ok(!payload.filters.award_type_codes.includes('02'));
 const body=await res.json();
 assert.equal(body.data.results.length,80);
});

test('USAspending county drill-down scopes place of performance to the selected state',async()=>{
 const seen=[];
 const fetcher=async(url,options)=>{
  seen.push({url:new URL(url),options});
  return new Response(JSON.stringify({geo_layer:'county',results:[{shape_code:'06019',display_name:'Fresno County',aggregated_amount:123}]}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const res=await handle(req('/api/usaspending?mode=geography&layer=county&state=CA&fy=2024&award_type=grants'),{}, {},fetcher);
 assert.equal(res.status,200);
 const payload=JSON.parse(seen[0].options.body);
 assert.equal(payload.geo_layer,'county');
 assert.equal(payload.scope,'place_of_performance');
 assert.deepEqual(payload.filters.place_of_performance_locations,[{country:'USA',state:'CA'}]);
 assert.deepEqual(payload.filters.time_period,[{start_date:'2023-10-01',end_date:'2024-09-30'}]);
 assert.deepEqual(payload.filters.award_type_codes,['02','03','04','05']);
});


test('USAspending county geography preserves all 254 Texas counties',async()=>{
 const results=Array.from({length:254},(_,i)=>({
  shape_code:'48'+String(i+1).padStart(3,'0'),
  display_name:'County '+(i+1),
  aggregated_amount:i+1
 }));
 const fetcher=async()=>new Response(JSON.stringify({geo_layer:'county',results}),{status:200,headers:{'Content-Type':'application/json'}});
 const res=await handle(req('/api/usaspending?mode=geography&layer=county&state=TX&fy=all'),{}, {},fetcher);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.data.results.length,254);
});


test('SAM opportunities gateway uses the public SAM search backend and sanitizes results',async()=>{
 const seen=[];
 const fetcher=async(url,options)=>{
  seen.push({url:new URL(url),options});
  return new Response(JSON.stringify({
   page:{totalElements:1},
   _embedded:{results:[{
    noticeId:'abc123',
    title:'Software support',
    solicitationNumber:'TEST-001',
    organizationHierarchy:[{name:'DEPT OF TEST'},{name:'TEST AGENCY'}],
    dates:{modifiedDate:'2026-11-29T12:00:00Z',responseDate:'2026-12-15T12:00:00Z'}
   }]}
  }),{status:200,headers:{'Content-Type':'application/hal+json'}});
 };
 const res=await handle(req('/api/sam-opportunities?q=software&limit=10'),{}, {},fetcher);
 assert.equal(res.status,200);
 assert.equal(seen.length,1);
 assert.equal(seen[0].url.hostname,'sam.gov');
 assert.equal(seen[0].url.searchParams.get('index'),'opp');
 assert.equal(seen[0].url.searchParams.get('q'),'software');
 assert.equal(seen[0].options.headers.Accept,'application/hal+json');
 const body=await res.json();
 assert.equal(body.data[0].noticeId,'abc123');
 assert.equal(body.data[0].organization,'DEPT OF TEST → TEST AGENCY');
 assert.equal(body.data[0].url,'https://sam.gov/opp/abc123/view');
});


function memoryKv(){
 const map=new Map();
 return {
  async get(key,type){
   const value=map.get(key);
   if(value===undefined)return null;
   return type==='json'?JSON.parse(value):value;
  },
  async put(key,value,options){map.set(key,String(value));this.lastPut={key,value:String(value),options};},
  map
 };
}

test('company logo broker resolves once through provider fallback and reuses Cloudflare KV cache',async()=>{
 const kv=memoryKv();
 const calls=[];
 const fetcher=async(url,options={})=>{
  const u=new URL(url);calls.push({url:u,options});
  if(u.hostname==='api.brandfetch.io')return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.logo.dev')return new Response(JSON.stringify({data:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.context.dev')return new Response(JSON.stringify({results:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.api-ninjas.com')return new Response(JSON.stringify([{name:'Acme Corporation',ticker:'',image_thumbnail:'https://cdn.example.test/acme.png'}]),{status:200,headers:{'Content-Type':'application/json'}});
  throw Error('unexpected upstream '+u.hostname);
 };
 const logoEnv={
  COMPANY_LOGO_CACHE:kv,
  BRANDFETCH_CLIENT_ID:'public-client',
  LOGO_DEV_API_KEY:'logo-secret',
  CONTEXT_DEV_API_KEY:'context-secret',
  NINJA_API_KEY:'ninja-secret'
 };
 const first=await handle(req('/api/company-logo?name=Acme%20Corporation'),logoEnv,{},fetcher);
 assert.equal(first.status,200);
 const firstBody=await first.json();
 assert.equal(firstBody.found,true);
 assert.equal(firstBody.provider,'api-ninjas');
 assert.equal(firstBody.logoUrl,'https://cdn.example.test/acme.png');
 assert.equal(calls.length,4);
 const second=await handle(req('/api/company-logo?name=Acme%20Corporation'),logoEnv,{},fetcher);
 assert.equal(second.status,200);
 const secondBody=await second.json();
 assert.equal(secondBody.found,true);
 assert.equal(secondBody.cached,true);
 assert.equal(secondBody.logoUrl,'https://cdn.example.test/acme.png');
 assert.equal(calls.length,4,'cached lookup must not spend another provider request');
});

test('company logo broker prefers free Brandfetch search and accepts legal-suffix name variants',async()=>{
 const kv=memoryKv();let calls=0;
 const fetcher=async(url)=>{
  calls++;
  const u=new URL(url);
  assert.equal(u.hostname,'api.brandfetch.io');
  return new Response(JSON.stringify([{name:'Boeing',domain:'boeing.com'}]),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const res=await handle(req('/api/company-logo?name=THE%20BOEING%20COMPANY'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client'
 },{},fetcher);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.provider,'brandfetch');
 assert.equal(body.domain,'boeing.com');
 assert.match(body.logoUrl,/^https:\/\/cdn\.brandfetch\.io\/domain\/boeing\.com\?c=/);
 assert.equal(calls,1);
 const cachedAlias=await handle(req('/api/company-logo?name=Boeing%20Co.'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client'
 },{},fetcher);
 assert.equal(cachedAlias.status,200);
 assert.equal((await cachedAlias.json()).cached,true);
 assert.equal(calls,1,'legal-suffix aliases must share one cached lookup');
});

test('company logo broker uses documented Context brand retrieval response before API Ninjas',async()=>{
 const kv=memoryKv();const calls=[];
 const fetcher=async(url,options={})=>{
  const u=new URL(url);calls.push({url:u,options});
  if(u.hostname==='api.brandfetch.io')return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.logo.dev')return new Response(JSON.stringify({data:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.context.dev')return new Response(JSON.stringify({
   status:'ok',brand:{domain:'microsoft.com',title:'Microsoft',logos:[
    {url:'https://media.brand.dev/microsoft-icon.png',type:'icon',resolution:{width:128,height:128}}
   ]}
  }),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.api-ninjas.com')throw Error('API Ninjas should not be reached after Context resolves the logo');
  throw Error('unexpected upstream '+u.hostname);
 };
 const res=await handle(req('/api/company-logo?name=Microsoft'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client',
  LOGO_DEV_API_KEY:'logo-secret',CONTEXT_DEV_API_KEY:'context-secret',NINJA_API_KEY:'ninja-secret'
 },{},fetcher);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.provider,'context.dev');
 assert.equal(body.domain,'microsoft.com');
 assert.equal(body.logoUrl,'https://media.brand.dev/microsoft-icon.png');
 assert.equal(calls.length,3);
 assert.equal(calls[2].options.method,'POST');
 assert.equal(calls[2].url.pathname,'/v1/brand/retrieve');
 assert.deepEqual(JSON.parse(calls[2].options.body).type,'by_name');
});


test('company logo broker accepts a short parent brand only after two providers agree',async()=>{
 const kv=memoryKv();const calls=[];
 const fetcher=async(url,options={})=>{
  const u=new URL(url);calls.push(u.hostname);
  if(u.hostname==='api.brandfetch.io')return new Response(JSON.stringify([{name:'Dell',domain:'dell.com'}]),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.logo.dev')return new Response(JSON.stringify({data:[{name:'Dell',domain:'dell.com',logo_url:'https://img.logo.dev/dell.com'}]}),{status:200,headers:{'Content-Type':'application/json'}});
  throw Error('later providers should not be needed after two-source agreement');
 };
 const res=await handle(req('/api/company-logo?name=DELL%20FEDERAL%20SYSTEMS%20L.P.'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client',LOGO_DEV_API_KEY:'logo-secret',
  CONTEXT_DEV_API_KEY:'context-secret',NINJA_API_KEY:'ninja-secret'
 },{},fetcher);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.domain,'dell.com');
 assert.equal(body.provider,'brandfetch+logo.dev');
 assert.deepEqual(calls,['api.brandfetch.io','api.logo.dev']);
});

test('company logo broker can confirm a renamed subsidiary by shared domain across providers',async()=>{
 const kv=memoryKv();const calls=[];
 const fetcher=async(url,options={})=>{
  const u=new URL(url);calls.push(u.hostname);
  if(u.hostname==='api.brandfetch.io')return new Response(JSON.stringify([{name:'QTC Management',domain:'qtcm.com'}]),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.logo.dev')return new Response(JSON.stringify({data:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.context.dev')return new Response(JSON.stringify({
   brand:{domain:'qtcm.com',title:'Leidos QTC Health Services',logos:[{url:'https://media.brand.dev/qtc.png',type:'icon'}]}
  }),{status:200,headers:{'Content-Type':'application/json'}});
  throw Error('API Ninjas should not be needed after domain confirmation');
 };
 const res=await handle(req('/api/company-logo?name=QTC%20MEDICAL%20SERVICES%20INC'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client',LOGO_DEV_API_KEY:'logo-secret',
  CONTEXT_DEV_API_KEY:'context-secret',NINJA_API_KEY:'ninja-secret'
 },{},fetcher);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.domain,'qtcm.com');
 assert.equal(body.provider,'context.dev');
 assert.deepEqual(calls,['api.brandfetch.io','api.logo.dev','api.context.dev']);
});


test('company logo broker can fall back from a legal subsidiary name to a verified parent brand token',async()=>{
 const kv=memoryKv();const calls=[];
 const fetcher=async(url,options={})=>{
  const u=new URL(url);calls.push({host:u.hostname,body:options.body||''});
  if(u.hostname==='api.brandfetch.io')return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.logo.dev')return new Response(JSON.stringify({data:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.context.dev'){
   const body=JSON.parse(options.body||'{}');
   if(body.name==='KBR WYLE SERVICES')return new Response(JSON.stringify({}),{status:200,headers:{'Content-Type':'application/json'}});
   if(body.name==='KBR')return new Response(JSON.stringify({
    brand:{domain:'kbr.com',title:'KBR',logos:[{url:'https://media.brand.dev/kbr.png',type:'icon'}]}
   }),{status:200,headers:{'Content-Type':'application/json'}});
  }
  if(u.hostname==='api.api-ninjas.com')return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}});
  throw Error('unexpected provider');
 };
 const res=await handle(req('/api/company-logo?name=KBR%20WYLE%20SERVICES%20LLC'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client',LOGO_DEV_API_KEY:'logo-secret',
  CONTEXT_DEV_API_KEY:'context-secret',NINJA_API_KEY:'ninja-secret'
 },{},fetcher);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.domain,'kbr.com');
 assert.equal(body.provider,'context.dev-parent');
 assert.equal(calls.filter(x=>x.host==='api.context.dev').length,2);
});

test('company logo broker does not trust one ambiguous short-name provider result',async()=>{
 const kv=memoryKv();
 const fetcher=async(url)=>{
  const u=new URL(url);
  if(u.hostname==='api.brandfetch.io')return new Response(JSON.stringify([{name:'QTC',domain:'qtc.pe'}]),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.logo.dev')return new Response(JSON.stringify({data:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.context.dev')return new Response(JSON.stringify({}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.api-ninjas.com')return new Response('[]',{status:200,headers:{'Content-Type':'application/json'}});
  throw Error('unexpected provider');
 };
 const res=await handle(req('/api/company-logo?name=QTC%20MEDICAL%20SERVICES%20INC'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client',LOGO_DEV_API_KEY:'logo-secret',
  CONTEXT_DEV_API_KEY:'context-secret',NINJA_API_KEY:'ninja-secret'
 },{},fetcher);
 assert.equal((await res.json()).found,false);
});

test('company logo broker retries stale negative-cache entries after matcher upgrades',async()=>{
 const kv=memoryKv();
 await kv.put('company-logo:v1:dell-federal-systems',JSON.stringify({status:'miss',checkedAt:'2026-12-01T00:00:00Z'}));
 let calls=0;
 const fetcher=async(url)=>{
  calls++;const u=new URL(url);
  if(u.hostname==='api.brandfetch.io')return new Response(JSON.stringify([{name:'Dell',domain:'dell.com'}]),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.logo.dev')return new Response(JSON.stringify({data:[{name:'Dell',domain:'dell.com',logo_url:'https://img.logo.dev/dell.com'}]}),{status:200,headers:{'Content-Type':'application/json'}});
  throw Error('unexpected provider');
 };
 const res=await handle(req('/api/company-logo?name=DELL%20FEDERAL%20SYSTEMS%20L.P.'),{
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client',LOGO_DEV_API_KEY:'logo-secret'
 },{},fetcher);
 assert.equal((await res.json()).found,true);
 assert.equal(calls,2);
});

test('company logo broker negative-caches a confirmed miss so unknown companies do not repeatedly consume credits',async()=>{
 const kv=memoryKv();let calls=0;
 const fetcher=async(url)=>{
  calls++;
  const host=new URL(url).hostname;
  if(host==='api.brandfetch.io')return new Response('[]',{status:200});
  if(host==='api.logo.dev')return new Response(JSON.stringify({data:[]}),{status:200});
  if(host==='api.context.dev')return new Response(JSON.stringify({results:[]}),{status:200});
  if(host==='api.api-ninjas.com')return new Response('[]',{status:200});
  throw Error('unexpected upstream');
 };
 const logoEnv={
  COMPANY_LOGO_CACHE:kv,BRANDFETCH_CLIENT_ID:'public-client',
  LOGO_DEV_API_KEY:'logo-secret',CONTEXT_DEV_API_KEY:'context-secret',NINJA_API_KEY:'ninja-secret'
 };
 const a=await handle(req('/api/company-logo?name=No%20Such%20Company%20XYZ'),logoEnv,{},fetcher);
 assert.equal(a.status,200);
 assert.equal((await a.json()).found,false);
 assert.equal(calls,4);
 const b=await handle(req('/api/company-logo?name=No%20Such%20Company%20XYZ'),logoEnv,{},fetcher);
 assert.equal(b.status,200);
 const body=await b.json();
 assert.equal(body.found,false);
 assert.equal(body.cached,true);
 assert.equal(calls,4,'negative cache must prevent repeated provider calls');
});

test('company logo broker refuses to spend provider calls when persistent cache binding is missing',async()=>{
 let calls=0;
 const res=await handle(req('/api/company-logo?name=Microsoft'),{BRANDFETCH_CLIENT_ID:'public-client'}, {},async()=>{calls++;return new Response('[]');});
 assert.equal(res.status,503);
 assert.equal(calls,0);
});


test('candidate portrait broker rotates through all eight Diffbot keys, caches the result, and never exposes tokens',async()=>{
 const kv=memoryKv();
 const keys=Object.fromEntries(Array.from({length:8},(_,i)=>['DIFFBOT_API_KEY'+(i?'_'+(i+1):''),'diffbot-secret-'+(i+1)]));
 const candidates={total:1,candidates:[{
  slug:'jane-candidate',name:'Jane Candidate',jurisdictionId:'us.ca',district:'California',
  office:'Candidate for Governor',officeType:'governor',party:'Democratic',emailDomain:'janeforca.example'
 }]};
 const diffbotTokens=[];let voteristCalls=0;
 const fetcher=async(url)=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com'){
   voteristCalls++;
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  }
  assert.equal(u.hostname,'kg.diffbot.com');
  assert.equal(u.pathname,'/kg/v3/enhance');
  assert.equal(u.searchParams.get('location'),'California');
  assert.equal(u.searchParams.has('url'),false,'new campaign domains should verify matches, not suppress established-person lookup');
  assert.equal(u.searchParams.has('description'),false,'race copy should verify matches, not suppress established-person lookup');
  const token=u.searchParams.get('token');diffbotTokens.push(token);
  if(diffbotTokens.length<8)return new Response(JSON.stringify({message:'quota exhausted'}),{status:429,headers:{'Content-Type':'application/json'}});
  return new Response(JSON.stringify({
   hits:1,data:[{score:.93,entity:{
    id:'EPERSON123',name:'Jane Candidate',allNames:['Jane Candidate'],
    description:'California candidate for governor',
    image:'https://kg.diffbot.com/image/api/get?fetch=yes&url=portrait',
    images:[{url:'https://kg.diffbot.com/image/api/get?fetch=yes&url=portrait',primary:true}],
    locations:[{region:{name:'California'},country:{name:'United States'}}],
    homepageUri:'janeforca.example',politicalAffiliation:'Democratic'
   }}]
  }),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const workerEnv={COMPANY_LOGO_CACHE:kv,...keys};
 const first=await handle(req('/api/candidate-portrait?slug=jane-candidate'),workerEnv,{},fetcher);
 assert.equal(first.status,200);
 const body=await first.json();
 assert.equal(body.found,true);
 assert.equal(body.verified,true);
 assert.equal(body.cached,false);
 assert.equal(body.imageUrl,'https://kg.diffbot.com/image/api/get?fetch=yes&url=portrait');
 assert.equal(diffbotTokens.length,8);
 assert.equal(new Set(diffbotTokens).size,8,'all eight configured Diffbot quotas must be available as failover');
 assert.ok(diffbotTokens.every(token=>Object.values(keys).includes(token)));
 assert.ok(!JSON.stringify(body).includes('diffbot-secret-'),'Diffbot credentials must never be returned');

 const second=await handle(req('/api/candidate-portrait?slug=jane-candidate'),workerEnv,{},fetcher);
 const cached=await second.json();
 assert.equal(second.status,200);
 assert.equal(cached.found,true);
 assert.equal(cached.cached,true);
 assert.equal(diffbotTokens.length,8,'cached portraits must not spend another Diffbot request');
 assert.equal(voteristCalls,1,'candidate identity metadata should be cached alongside the portrait lookup');
});

test('candidate portrait broker refuses arbitrary names and only looks up a canonical Voterist candidate slug',async()=>{
 let calls=0;
 const res=await handle(req('/api/candidate-portrait?name=Made%20Up%20Person'),{
  COMPANY_LOGO_CACHE:memoryKv(),DIFFBOT_API_KEY:'diffbot-secret'
 },{},async()=>{calls++;return new Response('{}',{status:200});});
 assert.equal(res.status,400);
 assert.equal(calls,0);
});


test('candidate portrait broker rejects an exact-name same-state nonpolitician',async()=>{
 const kv=memoryKv();
 const candidates={candidates:[{
  slug:'andrew-lawson',name:'Andrew Lawson',jurisdictionId:'us.ca',district:'California',
  office:'Candidate for State Assembly Member',officeType:'state_assembly_member',
  party:'Republican',emailDomain:'andrewlawson4ad79.com'
 }]};
 const fetcher=async(url)=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  return new Response(JSON.stringify({data:[{score:.68,entity:{
   id:'EWRONG',name:'Andrew Lawson',allNames:['Andrew Lawson'],
   description:'Scottish geologist and professor at the University of California, Berkeley',
   image:'https://kg.diffbot.com/image/api/get?fetch=yes&url=old-geologist',
   locations:[{region:{name:'California'},country:{name:'United States'}}],
   wikipediaUri:'https://en.wikipedia.org/wiki/Andrew_Lawson'
  }}]}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const res=await handle(req('/api/candidate-portrait?slug=andrew-lawson'),{
  COMPANY_LOGO_CACHE:kv,DIFFBOT_API_KEY:'test-token'
 },{},fetcher);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.found,false);
 assert.equal(body.verified,false);
});


test('candidate portrait broker rejects a corporate exact-name match even with political metadata',async()=>{
 const kv=memoryKv();
 const candidates={candidates:[{
  slug:'william-brown-jr',name:'William Brown Jr.',jurisdictionId:'us.ca',district:'California',
  office:'Candidate for State Senator',officeType:'state_senator',
  party:'Libertarian',emailDomain:'williambrownsd12.com'
 }]};
 const fetcher=async(url)=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  return new Response(JSON.stringify({data:[{score:.777,entity:{
   id:'ECORPORATE',name:'William Brown',allNames:['William Brown Jr.'],
   description:'Corporate executive and chief executive officer',
   politicalAffiliation:'Libertarian',
   image:'https://kg.diffbot.com/image/api/get?fetch=yes&url=corporate',
   locations:[{region:{name:'California'},country:{name:'United States'}}],
   homepageUri:'https://3m.com/'
  }}]}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 const res=await handle(req('/api/candidate-portrait?slug=william-brown-jr'),{
  COMPANY_LOGO_CACHE:kv,DIFFBOT_API_KEY:'test-token'
 },{},fetcher);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.found,false);
 assert.equal(body.verified,false);
});


test('candidate portrait broker automatically uses the canonical campaign site through Keenable before Diffbot',async()=>{
 const kv=memoryKv();
 const calls=[];
 const candidates={candidates:[{
  slug:'jane-candidate',name:'Jane Candidate',jurisdictionId:'us.ca',
  office:'Candidate for Governor',party:'Democratic',emailDomain:'janeforca.example'
 }]};
 const fetcher=async(url,options={})=>{
  const u=new URL(url);calls.push({host:u.hostname,path:u.pathname,options});
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/fetch'){
   assert.equal(options.headers['X-API-Key'],'keen-test');
   const body=JSON.parse(options.body);
   assert.deepEqual(body.urls,['https://janeforca.example/']);
   assert.ok(body.content.images>=8);
   return new Response(JSON.stringify({results:[{
    url:'https://janeforca.example/',title:'Jane Candidate for Governor of California',
    content:'Jane Candidate is running for Governor of California.',
    image:'https://cdn.janeforca.example/jane-candidate-headshot.jpg',
    images:[{url:'https://cdn.janeforca.example/jane-candidate-headshot.jpg',alt:'Jane Candidate headshot'}]
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  throw new Error('unexpected upstream '+u.hostname+u.pathname);
 };
 const res=await handle(req('/api/candidate-portrait?slug=jane-candidate'),{
  COMPANY_LOGO_CACHE:kv,KEENABLE_API_KEY:'keen-test',DIFFBOT_API_KEY:'diffbot-test'
 },{},fetcher);
 assert.equal(res.status,200);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.verified,true);
 assert.equal(body.provider,'keenable');
 assert.equal(body.imageUrl,'https://cdn.janeforca.example/jane-candidate-headshot.jpg');
 assert.equal(calls.some(x=>x.host==='kg.diffbot.com'),false,'verified campaign portrait should avoid Diffbot');
});

test('candidate portrait broker automatically falls back to TinyFish for rendered campaign pages',async()=>{
 const kv=memoryKv();
 const candidates={candidates:[{
  slug:'jane-candidate',name:'Jane Candidate',jurisdictionId:'us.ca',
  office:'Candidate for Governor',party:'Democratic',emailDomain:'janeforca.example'
 }]};
 const fetcher=async(url,options={})=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.fetch.tinyfish.ai'){
   assert.equal(options.headers['X-API-Key'],'tiny-test');
   const body=JSON.parse(options.body);
   assert.equal(body.image_links,true);
   return new Response(JSON.stringify({results:[{
    url:'https://janeforca.example/',final_url:'https://janeforca.example/',
    title:'Jane Candidate for Governor',description:'Jane Candidate for California governor',
    text:'Jane Candidate is a candidate for Governor of California.',
    image_links:[
     'https://janeforca.example/assets/logo.svg',
     'https://images.janeforca.example/jane-candidate-headshot.webp'
    ]
   }],errors:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  throw new Error('unexpected upstream '+u.hostname+u.pathname);
 };
 const res=await handle(req('/api/candidate-portrait?slug=jane-candidate'),{
  COMPANY_LOGO_CACHE:kv,TINYFISH_API_KEY:'tiny-test'
 },{},fetcher);
 const body=await res.json();
 assert.equal(res.status,200);
 assert.equal(body.found,true);
 assert.equal(body.provider,'tinyfish');
 assert.equal(body.imageUrl,'https://images.janeforca.example/jane-candidate-headshot.webp');
});

test('candidate portrait broker resolves FEC-only candidates without requiring a Voterist slug',async()=>{
 const kv=memoryKv();
 const calls=[];
 const fetcher=async(url,options={})=>{
  const u=new URL(url);calls.push(u.hostname+u.pathname);
  if(u.hostname==='api.open.fec.gov'){
   assert.equal(u.searchParams.get('candidate_id'),'H0CA12345');
   return new Response(JSON.stringify({results:[{
    candidate_id:'H0CA12345',name:'DOE, JANE',office:'H',state:'CA',party:'DEM',
    election_years:[2028],candidate_inactive:false
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/search'){
   const body=JSON.parse(options.body);
   assert.match(body.query,/Jane Doe/);
   assert.match(body.query,/California/);
   return new Response(JSON.stringify({results:[{
    title:'Jane Doe for Congress',url:'https://janedoe.com/',
    snippet:'Jane Doe is running for U.S. House in California. ![Jane Doe headshot](https://janedoe.com/images/jane\\\\_doe-headshot.jpg)'
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/fetch'){
   throw new Error('search-result portrait should avoid a second Keenable fetch');
  }
  throw new Error('unexpected upstream '+u.hostname+u.pathname);
 };
 const res=await handle(req('/api/candidate-portrait?fecId=H0CA12345&year=2028'),{
  COMPANY_LOGO_CACHE:kv,FEC_API_KEY:'fec-test',KEENABLE_API_KEY:'keen-test'
 },{},fetcher);
 const body=await res.json();
 assert.equal(res.status,200);
 assert.equal(body.found,true);
 assert.equal(body.provider,'keenable');
 assert.equal(body.candidateName,'Jane Doe');
 assert.equal(body.imageUrl,'https://janedoe.com/images/jane_doe-headshot.jpg');
 assert.ok(calls.some(x=>x.startsWith('api.open.fec.gov/')));
});

test('automatic web portrait cache prevents repeated Keenable and TinyFish calls',async()=>{
 const kv=memoryKv();let calls=0;
 const candidates={candidates:[{
  slug:'jane-candidate',name:'Jane Candidate',jurisdictionId:'us.ca',
  office:'Candidate for Governor',party:'Democratic',emailDomain:'janeforca.example'
 }]};
 const fetcher=async(url,options={})=>{
  calls++;const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.keenable.ai')
   return new Response(JSON.stringify({results:[{
    url:'https://janeforca.example/',title:'Jane Candidate for Governor',
    content:'Jane Candidate is running for Governor of California.',
    image:'https://janeforca.example/jane-headshot.jpg',images:[]
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  throw new Error('unexpected');
 };
 const env={COMPANY_LOGO_CACHE:kv,KEENABLE_API_KEY:'keen-test'};
 const a=await handle(req('/api/candidate-portrait?slug=jane-candidate'),env,{},fetcher);
 assert.equal((await a.json()).found,true);
 const spent=calls;
 const b=await handle(req('/api/candidate-portrait?slug=jane-candidate'),env,{},fetcher);
 const cached=await b.json();
 assert.equal(cached.cached,true);
 assert.equal(calls,spent);
});


test('candidate portrait broker rejects campaign share cards and continues searching for a real headshot',async()=>{
 const kv=memoryKv();let fetchCount=0,searchCount=0;
 const candidates={candidates:[{
  slug:'xavier-test',name:'Xavier Example',jurisdictionId:'us.ca',
  office:'Candidate for Governor',party:'Democratic',emailDomain:'xavierexample.com'
 }]};
 const fetcher=async(url,options={})=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/fetch'){
   fetchCount++;
   const urls=JSON.parse(options.body).urls;
   if(urls[0]==='https://xavierexample.com/')
    return new Response(JSON.stringify({results:[{
     url:urls[0],title:'Xavier Example for Governor of California',
     content:'Xavier Example is running for Governor of California.',
     image:'https://xavierexample.com/assets/share.png',
     images:[{url:'https://xavierexample.com/assets/logo.png',alt:'campaign logo'}]
    }]}),{status:200,headers:{'Content-Type':'application/json'}});
   return new Response(JSON.stringify({results:[{
    url:'https://xavierexample.com/about',title:'Meet Xavier Example',
    content:'Xavier Example is running for Governor of California.',
    image:'https://xavierexample.com/images/xavier-example-headshot.jpg',images:[]
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/search'){
   searchCount++;
   return new Response(JSON.stringify({results:[{
    title:'Meet Xavier Example - Candidate for Governor',url:'https://xavierexample.com/about',
    snippet:'Xavier Example is running for Governor of California.'
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  throw new Error('unexpected '+u.hostname+u.pathname);
 };
 const res=await handle(req('/api/candidate-portrait?slug=xavier-test'),{
  COMPANY_LOGO_CACHE:kv,KEENABLE_API_KEY:'keen-test'
 },{},fetcher);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.imageUrl,'https://xavierexample.com/images/xavier-example-headshot.jpg');
 assert.equal(searchCount,1,'share image must not stop the resolver');
 assert.equal(fetchCount,2);
});


test('TinyFish campaign fetch rejects generic campaign imagery without portrait evidence',async()=>{
 const kv=memoryKv();let searchCalls=0;
 const candidates={candidates:[{
  slug:'brett-test',name:'Brett St. Amand',jurisdictionId:'us.ky',
  office:'Candidate for Governor',party:'Republican',emailDomain:'stamand4kentucky.example'
 }]};
 const fetcher=async(url,options={})=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.fetch.tinyfish.ai'){
   return new Response(JSON.stringify({results:[{
    url:'https://stamand4kentucky.example/',final_url:'https://stamand4kentucky.example/',
    title:'Brett St. Amand for Governor',text:'Brett St. Amand is running for Governor of Kentucky.',
    image_links:['https://img.example.com/two-people-voting.jpeg']
   }],errors:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  if(u.hostname==='api.search.tinyfish.ai'){
   searchCalls++;
   return new Response(JSON.stringify({results:[]}),{status:200,headers:{'Content-Type':'application/json'}});
  }
  throw new Error('unexpected '+u.hostname+u.pathname);
 };
 const res=await handle(req('/api/candidate-portrait?slug=brett-test'),{
  COMPANY_LOGO_CACHE:kv,TINYFISH_API_KEY:'tiny-test'
 },{},fetcher);
 const body=await res.json();
 assert.equal(body.found,false);
 assert.equal(searchCalls,1,'generic campaign imagery must not stop fallback search');
});


test('automatic portrait resolver rejects third-party images whose filename names someone else',async()=>{
 const kv=memoryKv();
 const candidates={candidates:[{
  slug:'eugene-washington',name:'Eugene Washington',jurisdictionId:'us.fl',
  office:'Candidate for U.S. House',party:'Independent',emailDomain:''
 }]};
 const fetcher=async(url,options={})=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/search')
   return new Response(JSON.stringify({results:[{
    title:'Eugene Washington candidate profile',url:'https://www.localcandidates.example/politicians/eugene-washington',
    snippet:'Eugene Washington is a candidate for U.S. House in Florida.'
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/fetch')
   return new Response(JSON.stringify({results:[{
    url:'https://www.localcandidates.example/politicians/eugene-washington',
    title:'Eugene Washington candidate profile',
    content:'Eugene Washington is a candidate for U.S. House in Florida.',
    images:[{url:'https://cdn.example.com/politician-images/aaron-bean.jpg',alt:'Eugene Washington'}]
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  throw new Error('unexpected '+u.hostname+u.pathname);
 };
 const res=await handle(req('/api/candidate-portrait?slug=eugene-washington'),{
  COMPANY_LOGO_CACHE:kv,KEENABLE_API_KEY:'keen-test'
 },{},fetcher);
 const body=await res.json();
 assert.equal(body.found,false);
});

test('automatic portrait resolver accepts generic filenames on a candidate-owned campaign site',async()=>{
 const kv=memoryKv();
 const candidates={candidates:[{
  slug:'james-bradley',name:'James Bradley',jurisdictionId:'us.ca',
  office:'Candidate for U.S. Senate',party:'Republican',emailDomain:'bradleysenate.example'
 }]};
 const fetcher=async(url,options={})=>{
  const u=new URL(url);
  if(u.hostname==='www.voterist.com')
   return new Response(JSON.stringify(candidates),{status:200,headers:{'Content-Type':'application/json'}});
  if(u.hostname==='api.keenable.ai'&&u.pathname==='/v1/fetch')
   return new Response(JSON.stringify({results:[{
    url:'https://bradleysenate.example/',title:'James Bradley for U.S. Senate',
    content:'James Bradley is running for U.S. Senate in California.',
    images:[{url:'https://bradleysenate.example/wp-content/uploads/IMG_0342.jpg',alt:'James Bradley'}]
   }]}),{status:200,headers:{'Content-Type':'application/json'}});
  throw new Error('unexpected '+u.hostname+u.pathname);
 };
 const res=await handle(req('/api/candidate-portrait?slug=james-bradley'),{
  COMPANY_LOGO_CACHE:kv,KEENABLE_API_KEY:'keen-test'
 },{},fetcher);
 const body=await res.json();
 assert.equal(body.found,true);
 assert.equal(body.imageUrl,'https://bradleysenate.example/wp-content/uploads/IMG_0342.jpg');
});
