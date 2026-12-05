import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function load(){
 const window={};
 vm.runInNewContext(read('assets/js/state-legislative-results.js'),{window,globalThis:window,fetch:async()=>{throw Error('not used')},AbortSignal:{timeout:()=>({})}});
 return window.POLITICS_STATE_LEGISLATIVE_RESULTS;
}

test('local 2026 state legislative cache is loaded before the runtime result router',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('assets/data/elections/state-legislative-2026.js'),ctx);
 const d=ctx.window.POLITICS_STATE_LEGISLATIVE_2026;
 assert.ok(d?.states?.CA?.stateSenate?.['2']);
 assert.ok(d?.states?.CA?.stateHouse?.['1']);
 assert.equal(d.states.CA.stateSenate['2'].year,2026);
 assert.match(d.states.CA.stateSenate['2'].source,/California Secretary of State/);
 assert.ok(Object.keys(d.states).length>=40);
});

test('Call the Map 2026 rows normalize single and multi-member district leaders',()=>{
 const api=load();
 const payload={
  last_updated_utc:'2026-11-27T20:37:00Z',
  columns:[{name:'state'},{name:'chamber'},{name:'district'},{name:'contest'},{name:'seats'},{name:'candidate'},{name:'party'},{name:'votes'},{name:'share_pct'},{name:'leads'},{name:'uncontested'},{name:'held_by_before'},{name:'total_votes'},{name:'precincts_reporting'},{name:'precincts_total'},{name:'count_updated_utc'},{name:'source'},{name:'source_url'},{name:'source_read_utc'}],
  rows:[
   ['CA','upper','2','State Senate District 2',1,'Damon Connolly','D',315270,74.76,'no','no','D',421736,null,null,'2026-11-27T20:37:00Z','California Secretary of State','https://example.test/ca','2026-11-28T10:25:19Z'],
   ['CA','upper','2','State Senate District 2',1,'Tief Gibbs','R',106466,25.24,'no','no','D',421736,null,null,'2026-11-27T20:37:00Z','California Secretary of State','https://example.test/ca','2026-11-28T10:25:19Z'],
   ['NH','lower','1','State House District 1',2,'A','D',100,40,'no','no','S',250,null,null,'2026-11-27T20:37:00Z','New Hampshire Secretary of State','https://example.test/nh','2026-11-28T10:25:19Z'],
   ['NH','lower','1','State House District 1',2,'B','R',90,36,'no','no','S',250,null,null,'2026-11-27T20:37:00Z','New Hampshire Secretary of State','https://example.test/nh','2026-11-28T10:25:19Z'],
   ['NH','lower','1','State House District 1',2,'C','D',60,24,'no','no','S',250,null,null,'2026-11-27T20:37:00Z','New Hampshire Secretary of State','https://example.test/nh','2026-11-28T10:25:19Z']
  ]
 };
 const rows=api.normalizeCurrent(payload);
 assert.equal(rows.CA.stateSenate['2'].year,2026);
 assert.equal(rows.CA.stateSenate['2'].mapParty,'democratic');
 assert.equal(rows.CA.stateSenate['2'].leader,'Damon Connolly');
 assert.equal(rows.NH.stateHouse['1'].mapParty,'split');
 assert.deepEqual(Array.from(rows.NH.stateHouse['1'].leaders),['A','B']);
});

test('Election Wrld history keeps actual winner flags, specials and multi-member splits',()=>{
 const api=load();
 const payload={
  'ocd-division/country:us/state:nj/sldl:35':[
   {year:2023,date:'2023-11-07',special:false,seats:2,candidates:[
    {name:'Old D',party:'D',votes:10,winner:true},{name:'Old R',party:'R',votes:9,winner:true}]},
   {year:2025,date:'2025-04-15',special:true,seats:1,candidates:[
    {name:'New D',party:'D',votes:20,winner:true},{name:'Other R',party:'R',votes:15,winner:false}]}
  ]
 };
 const rows=api.normalizeHistory('NJ',payload);
 assert.equal(rows.stateHouse['35'].length,2);
 const latest=api.latest(rows.stateHouse['35']);
 assert.equal(latest.year,2025);
 assert.equal(latest.special,true);
 assert.equal(latest.winner,'New D');
 assert.equal(latest.mapParty,'democratic');
 const old=rows.stateHouse['35'].find(x=>x.year===2023);
 assert.equal(old.mapParty,'split');
});

test('loadState uses fully local current and historical snapshots when both are available',async()=>{
 const window={
  POLITICS_STATE_LEGISLATIVE_2026:{states:{CA:{stateSenate:{'2':{year:2026,mapParty:'democratic'}},stateHouse:{}}}},
  POLITICS_STATE_LEGISLATIVE_HISTORY:{states:{CA:{stateSenate:{'2':[{year:2024,mapParty:'republican'}]},stateHouse:{}}}}
 };
 const requested=[];
 const fetch=async url=>{requested.push(url);return {ok:true,json:async()=>({})};};
 vm.runInNewContext(read('assets/js/state-legislative-results.js'),{window,globalThis:window,fetch,AbortSignal:{timeout:()=>({})}});
 const loaded=await window.POLITICS_STATE_LEGISLATIVE_RESULTS.loadState('CA');
 assert.equal(loaded.current.stateSenate['2'].year,2026);
 assert.equal(loaded.history.stateSenate['2'][0].year,2024);
 assert.equal(requested.length,0);
});

test('a loaded local registry treats states with no current-cycle race as intentionally empty, not a reason to hit the network',async()=>{
 const window={
  POLITICS_STATE_LEGISLATIVE_2026:{states:{CA:{stateSenate:{},stateHouse:{}}}},
  POLITICS_STATE_LEGISLATIVE_HISTORY:{states:{VA:{stateSenate:{'1':[{year:2023,mapParty:'democratic'}]},stateHouse:{'1':[{year:2025,mapParty:'republican'}]}}}}
 };
 const requested=[];
 const fetch=async url=>{requested.push(url);throw Error('network should not be used when local registries are loaded');};
 vm.runInNewContext(read('assets/js/state-legislative-results.js'),{window,globalThis:window,fetch,AbortSignal:{timeout:()=>({})}});
 const loaded=await window.POLITICS_STATE_LEGISLATIVE_RESULTS.loadState('VA');
 assert.deepEqual(Object.keys(loaded.current.stateSenate),[]);
 assert.equal(loaded.history.stateHouse['1'][0].year,2025);
 assert.equal(loaded.currentStatus,'local');
 assert.equal(loaded.historyStatus,'local');
 assert.equal(requested.length,0);
});

test('historical shard scripts merge post-2022 state results into one local registry',()=>{
 const ctx={window:{}};
 for(const shard of ['a-g','h-m','n-r','s-w'])vm.runInNewContext(read('assets/data/elections/state-legislative-history-'+shard+'.js'),ctx);
 const d=ctx.window.POLITICS_STATE_LEGISLATIVE_HISTORY;
 assert.ok(d.states.CA);
 assert.ok(d.states.NJ);
 assert.ok(d.states.VA);
 assert.ok(d.states.LA);
 assert.ok(d.states.MS);
 assert.ok(Object.keys(d.states).length>=49);
});

test('canceled-general supplement records seats decided before November without inventing votes',()=>{
 const ctx={window:{}};
 for(const path of [
  'assets/data/elections/state-legislative-2026.js',
  'assets/data/elections/state-legislative-history-a-g.js',
  'assets/data/elections/state-legislative-history-h-m.js',
  'assets/data/elections/state-legislative-history-n-r.js',
  'assets/data/elections/state-legislative-history-s-w.js',
  'assets/data/elections/state-legislative-decided-without-general.js'
 ])vm.runInNewContext(read(path),ctx);
 const current=ctx.window.POLITICS_STATE_LEGISLATIVE_2026.states;
 const history=ctx.window.POLITICS_STATE_LEGISLATIVE_HISTORY.states;
 assert.equal(current.OK.stateHouse['21'].winner,'Cody Maynard');
 assert.equal(current.OK.stateHouse['21'].mapParty,'republican');
 assert.equal(current.OK.stateHouse['21'].totalVotes,null);
 assert.equal(current.OK.stateHouse['97'].winner,'Aletia Haynes Timmons');
 assert.equal(current.OK.stateHouse['97'].winnerVotes,3872);
 assert.equal(history.FL.stateSenate['17'][0].winner,'Carlos Guillermo Smith');
 assert.equal(history.HI.stateSenate['1'][0].winner,'Lorraine Rodero Inouye');
 assert.equal(history.LA.stateSenate['3'][0].winner,'Joseph Bouie');
 assert.equal(history.LA.stateHouse['102'][0].winner,'Delisha Boyd');
 assert.equal(history.OK.stateSenate['11'][0].winner,'Regina Goodwin');
});

test('real 2025-2026 special-election overlay supersedes stale regular results by date',()=>{
 const ctx={window:{}};
 for(const path of [
  'assets/data/elections/state-legislative-2026.js',
  'assets/data/elections/state-legislative-history-a-g.js',
  'assets/data/elections/state-legislative-history-h-m.js',
  'assets/data/elections/state-legislative-history-n-r.js',
  'assets/data/elections/state-legislative-history-s-w.js',
  'assets/data/elections/state-legislative-decided-without-general.js',
  'assets/data/elections/state-legislative-specials-2025-2026.js'
 ])vm.runInNewContext(read(path),ctx);
 const current=ctx.window.POLITICS_STATE_LEGISLATIVE_2026.states;
 const history=ctx.window.POLITICS_STATE_LEGISLATIVE_HISTORY.states;
 const specials=ctx.window.POLITICS_STATE_LEGISLATIVE_SPECIALS.states;
 const api=load();
 const fl=api.resolveLoaded({current:current.FL,history:history.FL,specials:specials.FL},'stateSenate','15');
 assert.equal(fl.electionDate,'2025-09-02');
 assert.equal(fl.winner,'LaVon Bracy Davis');
 const la=api.resolveLoaded({current:current.LA,history:history.LA,specials:specials.LA},'stateSenate','3');
 assert.equal(la.electionDate,'2026-03-14');
 assert.equal(la.winner,'Sidney Barthelemy II');
 const ms77=api.resolveLoaded({current:current.MS,history:history.MS,specials:specials.MS},'stateHouse','77');
 assert.equal(ms77.electionDate,'2026-12-01');
 assert.equal(ms77.winner,'Melissa Sullivan');
 const ms70=api.resolveLoaded({current:current.MS,history:history.MS,specials:specials.MS},'stateHouse','70');
 assert.equal(ms70.electionDate,'2026-12-01');
 assert.equal(ms70.mapParty,'pending');
 assert.equal(ms70.winner,null);
});

test('district resolver accepts Census/result aliases without inventing a fuzzy match',()=>{
 const api=load();
 const stateData={
  current:{stateSenate:{ADD:{year:2026,mapParty:'democratic'},A:{year:2026,mapParty:'republican'}},stateHouse:{'A-1':{year:2026,mapParty:'democratic'}}},
  history:{stateSenate:{},stateHouse:{}}
 };
 assert.equal(api.resolveAliases(stateData,'stateSenate',['Addison','ADD'])?.year,2026);
 assert.equal(api.resolveAliases(stateData,'stateSenate',['00A','A'])?.mapParty,'republican');
 assert.equal(api.resolveAliases(stateData,'stateHouse',['Addison-1','A-1'])?.mapParty,'democratic');
 assert.equal(api.resolveAliases(stateData,'stateHouse',['not-a-real-district']),null);
});

test('district resolver chooses the newest completed event across regular, historical and special elections',()=>{
 const api=load();
 const stateData={
  current:{stateSenate:{
   '1':{year:2026,electionDate:'2026-11-03',mapParty:'republican'},
   '2':{year:2026,electionDate:'2026-11-03',mapParty:'republican'}
  },stateHouse:{}},
  history:{stateSenate:{
   '1':[{year:2024,electionDate:'2024-11-05',mapParty:'democratic'}],
   '2':[{year:2024,electionDate:'2024-11-05',mapParty:'democratic'}]
  },stateHouse:{}},
  specials:{stateSenate:{
   '1':[{year:2026,electionDate:'2026-03-03',special:true,mapParty:'democratic'}],
   '2':[{year:2026,electionDate:'2026-12-01',special:true,mapParty:'democratic'}]
  },stateHouse:{}}
 };
 assert.equal(api.resolveLoaded(stateData,'stateSenate','1').electionDate,'2026-11-03');
 assert.equal(api.resolveLoaded(stateData,'stateSenate','2').electionDate,'2026-12-01');
});

test('district resolver prefers a 2026 result, otherwise latest historical actual election',()=>{
 const api=load();
 const stateData={
  current:{stateSenate:{'2':{year:2026,electionDate:'2026-11-03',mapParty:'democratic'}},stateHouse:{}},
  history:{stateSenate:{
   '2':[{year:2024,electionDate:'2024-11-05',mapParty:'republican'}],
   '1':[{year:2025,electionDate:'2025-01-07',special:true,mapParty:'democratic'},{year:2024,electionDate:'2024-11-05',mapParty:'republican'}]
  },stateHouse:{}}
 };
 assert.equal(api.resolveLoaded(stateData,'stateSenate','002').year,2026);
 assert.equal(api.resolveLoaded(stateData,'stateSenate','001').year,2025);
 assert.equal(api.resolveLoaded(stateData,'stateSenate','099'),null);
});
