import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {clientQuery,normalizeLdaFilings,matchClientFilings} from '../assets/js/lobbying-detail.js';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
function fixture(fetch){
 class Now extends Date {constructor(...args){super(...(args.length?args:['2027-01-02T09:00:00Z']));}}
 const context={window:{},fetch,AbortSignal,Date:Now,document:{createElement:()=>({})}};
 vm.runInNewContext(read('assets/js/lobbying-year.js'),context);
 return context.window.POLITICS_LDA;
}
const response=body=>({ok:true,json:async()=>body});
const example=year=>({filing_uuid:'abc',filing_year:year,client:{name:'ACME',country:'US'},registrant:{name:'Firm'},lobbying_activities:[{description:'H.R. 101'}]});
const directory=year=>{
 const categories=Object.fromEntries(['corporations','foreign-governments','state-local-governments','special-interest-groups'].map(id=>[id,{clients:[],clientCount:0,filingCount:0}]));
 return {categories,year,totalFilings:0,totalClients:0,retrievedAt:'2027-01-02T17:00Z',detailParts:0};
};

test('the directory and standalone filing search include new and archived years',()=>{
 const {years}=fixture();
 for(const [file,first] of [['lobbying-influence.html',2026],['records.html',2024]]){
  assert.match(read(file),/lobbying-year\.js/);
  const options=[],select={append:opt=>options.push(opt.value)};
  years(select,first,2026);
  assert.equal(select.value,'2026');
  assert.equal(options[0],'2027');
  assert.equal(options.at(-1),String(first));
 }
});
test('wrong year, missing bucket and 404 are not empty years, and can be retried',async()=>{
 const bad=directory(2027);delete bad.categories.corporations;
 const replies=[{ok:false},response(directory(2026)),response(bad),response(directory(2027))];
 const api=fixture(async path=>{
  assert.equal(path,'assets/data/lobbying-influence/2027.json');
  return replies.shift();
 });
 for(let n=0;n<3;n++)await assert.rejects(api.index(2027));
 const data=await api.index(2027);
 const result=await api.savedSearch(data,'issue','health',1);
 assert.equal(result.totalFilings,0);
 assert.equal(result.savedAt,data.retrievedAt);
});
test('dated snapshot supports issue, client and firm searches with real pagination',async()=>{
 const rows=Array.from({length:13},(_,i)=>({...example(2027),filing_uuid:String(i)}));
 const api=fixture(async path=>{
  assert.equal(path,'assets/data/lobbying-influence/2027/0.json');
  return response([...rows]);
 });
 const data={year:2027,detailParts:1,totalFilings:13};
 for(const [mode,q] of [['client','acme'],['issue','H.R. 101'],['registrant','FIRM']]){
  const page=await api.savedSearch(data,mode,q,1);
  assert.equal(page.data.count,13);assert.equal(page.data.next,true);
  assert.equal(page.data.results.length,12);
  const last=await api.savedSearch(data,mode,q,2);
  assert.equal(last.data.next,false);assert.equal(last.data.results[0].filing_uuid,'0');
 }
 rows[0].filing_year=2026;
 await assert.rejects(api.savedSearch(data,'client','acme',1));
});
test('client details stay exact for both reporting years',async()=>{
 for(const year of [2026,2027]){
  const rows=[example(year),{...example(year),filing_uuid:'2',client:{name:'ACME Inc',country:'US'}},
   {...example(year),filing_uuid:'3',client:{name:'ACME',country:'CA'}}];
  const api=fixture(async url=>{assert.ok(url.endsWith(year+'/0.json'));return response(rows);});
  for await(const page of api.parts({year,detailParts:1,totalFilings:3},undefined,[0])){
   const result=matchClientFilings(normalizeLdaFilings({results:page}),{name:'Acme',country:'US'});
   assert.deepEqual(result.map(row=>row.filingUuid),['abc']);
  }
 }
});
test('punctuation and long names use a searchable fragment, never a fuzzy client match',()=>{
 assert.equal(clientQuery('Johnson & Johnson Services Inc'),'Johnson Services Inc');
 assert.equal(clientQuery('AT&T SERVICES INC.'),'T SERVICES INC.');
 assert.equal(clientQuery('A'.repeat(110)).length,70);
 assert.equal(clientQuery('ACME, Inc.'),'ACME, Inc.');
 assert.equal(clientQuery('U.S. Research / Public Policy Associates, Inc.'),'Public Policy Associates, Inc.');
});

import * as details from '../assets/js/lobbying-detail.js';
import {matchesClientSearch,displayText} from '../assets/js/lobbying-search.js';
const tick=()=>new Promise(done=>setImmediate(done));
function page(fetch){
 const node=()=>({events:{},value:'',dataset:{},hidden:true,focus(){},append(){},prepend(child){this.firstChild=child;},replaceChildren(){this.innerHTML='';},addEventListener(k,v){this.events[k]=v;}});
 const elements=Object.fromEntries([...read('lobbying-influence.html').matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],node()]));
 const location=new URL('https://example.org/lobbying-influence.html?year=2026#corporations');
 const ctx={window:{POLITICS_LDA:fixture(fetch),addEventListener(){}},fetch,location,history:{replaceState(a,b,url){location.href=url.href;}},
  document:{createElement:node,getElementById:k=>elements[k],querySelector:node,querySelectorAll:()=>[],addEventListener(){},body:{classList:{add(){},remove(){}}}},
  ...details,matchesClientSearch,displayText,URL,URLSearchParams,AbortController,AbortSignal};
 vm.runInNewContext(read('assets/js/lobbying-influence.js').replace(/^import .*$/gm,''),ctx);
 return {ctx,elements,select:year=>{elements.lobbyingYear.value=String(year);elements.lobbyingYear.events.change();}};
}
function filled(year){
 const data=directory(year);
 data.totalClients=data.totalFilings=1;
 data.categories.corporations={clientCount:1,filingCount:1,clients:[{name:'ACME',country:'US',filingCount:1}]};
 if(year===2026)delete data.detailParts;
 else data.detailParts=1;
 return data;
}
test('an old index response cannot replace an empty new year, even after switching back',async()=>{
 let finish;
 const wait=new Promise(resolve=>{finish=resolve;});
 const {elements,select}=page(url=>url.endsWith('/2026.json')?wait:response(directory(2027)));
 select(2027);await tick();
 finish(response(filled(2026)));await tick();
 assert.match(elements.lobbyingClientList.innerHTML,/No 2027 reports/);
 assert.equal(elements.lobbyingYearHeading.textContent,'2027');
 select(2026);await tick();
 assert.match(elements.lobbyingClientList.innerHTML,/ACME/);
 assert.equal(elements.lobbyingYearHeading.textContent,'2026');
});
test('real directory dialog resolves only the chosen filing year with an exact client and country',async()=>{
 const {ctx,elements,select}=page(async url=>{
  if(url.endsWith('/2027/0.json'))return response([example(2027)]);
  if(url.includes('/api/lda?')){
   assert.match(url,/year=2026/);
   return response({data:{count:2,results:[example(2026),{...example(2026),filing_uuid:'wrong',client:{name:'ACME',country:'GB'}}]}});
  }
  return response(filled(url.includes('2027')?2027:2026));
 });
 for(const y of [2026,2027]){
  select(y);await tick();
  await vm.runInNewContext('openClientModal(visibleRows[0])',ctx);
  assert.equal(elements.lobbyingModalYear.textContent,String(y));
  assert.match(elements.lobbyingModalMeta.textContent,new RegExp('^1 exact.*'+y));
  assert.match(elements.lobbyingModalBody.innerHTML,/H.R. 101/);
 }
});

test('a client found after five broad pages is not silently dropped, and more pages remain accessible',async()=>{
 let n=0;
 const {ctx,elements}=page(async url=>{
  if(!url.includes('/api/lda?')){
   const data=filled(2026);
   data.categories.corporations.clients[0].filingCount=2;
   return response(data);
  }
  ++n;
  const row={...example(2026),filing_uuid:String(n)};
  if(n<6)row.client.name='Other firm';
  return response({data:{count:7,results:[row],next:n<7?'next':null}});
 });
 await tick();
 await vm.runInNewContext('openClientModal(visibleRows[0])',ctx);
 assert.equal(n,6);
 assert.match(elements.lobbyingModalMeta.textContent,/1 exact.*partial/);
 elements.lobbyingModalBody.firstChild.events.click();
 await tick();
 assert.equal(n,7);
 assert.match(elements.lobbyingModalMeta.textContent,/2 exact/);
 assert.doesNotMatch(elements.lobbyingModalMeta.textContent,/partial/);
});
test('a failed continuation preserves matched reports and retries the failed page',async()=>{
 const pages=[];
 const {ctx,elements}=page(async url=>{
  if(!url.includes('/api/lda?')){
   const data=filled(2026);
   data.categories.corporations.clients[0].filingCount=2;
   return response(data);
  }
  const n=new URL(url).searchParams.get('page');
  pages.push(n);
  if(pages.length===2)return {ok:false,status:503};
  return response({data:{count:2,results:[{...example(2026),filing_uuid:n}],next:n==='1'?'next':null}});
 });
 await tick();
 await vm.runInNewContext('openClientModal(visibleRows[0])',ctx);
 assert.match(elements.lobbyingModalBody.innerHTML,/H.R. 101/);
 assert.match(elements.lobbyingModalBody.firstChild.textContent,/Retry/);
 elements.lobbyingModalBody.firstChild.events.click();
 await tick();
 assert.deepEqual(pages,['1','2','2']);
 assert.match(elements.lobbyingModalMeta.textContent,/2 exact/);
});
test('clean known display artifacts without reinterpreting markup or changing matching keys',()=>{
 assert.equal(displayText('&#226;€‹&#226;€‹Cable &amp; telecommunications'),'Cable & telecommunications');
 assert.equal(displayText('&lt;i&gt;'),'&lt;i&gt;');
 const row={name:'Research &AMP; Policy'};
 assert.equal(matchesClientSearch(row,'Research & Policy'),true);
 assert.equal(row.name,'Research &AMP; Policy');
});
