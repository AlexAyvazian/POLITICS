import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import '../assets/js/representation.js';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const json=name=>JSON.parse(read(name));
const rep=globalThis.POLITICS_REPRESENTATION;
const ca={name:'California',abbr:'CA'};
const caRoster=json('assets/data/legislators/ca.json');
const us=json('assets/data/records/roster-119.json');
test('stored state records remain searchable in all 50 states, with links or a text fallback',()=>{
 const counts=json('assets/data/legislators/manifest.json').recordCounts;
 assert.equal(Object.keys(counts).length,50);
 for(const [state,count] of Object.entries(counts)){
  const roster=json('assets/data/legislators/'+state.toLowerCase()+'.json');
  assert.equal(roster.state,state);
  assert.equal(roster.people.length,count);
  assert.equal(rep.filter(roster.people,'','').length,count);
  assert.equal(new Set(roster.people.map(p=>p.id)).size,count);
  for(const p of roster.people){
   assert.ok(p.id&&p.name&&p.role);
   assert.ok(rep.person(p).includes('countyFact'));
  }
 }
 assert.equal(rep.render(caRoster,{abbr:'DC'},false),'');
 assert.equal(rep.render(caRoster,{abbr:'TX'},false),'');
 assert.match(rep.render(caRoster,ca,false),/not a list of lawmakers assigned to this county/);
});
test('numeric filters do not accidentally match district 10 when looking for 1',()=>{
 const rows=[{name:'Ána Doe',role:'Senator',district:'1',party:'Democratic'},
 {name:'B',role:'Senator',district:'10'},{name:'C',role:'Representative',district:'1'},
 {name:'D',role:'Representative',district:'1A'},{name:'E',role:'Senator',district:'10th Bristol'}];
 assert.deepEqual(rep.filter(rows,'District 01','Senator'),[rows[0]]);
 assert.deepEqual(rep.filter(rows,'1A',''),[rows[3]]);
 assert.deepEqual(rep.filter(rows,'ana democratic',''),[rows[0]]);
 assert.deepEqual(rep.filter(rows,'10th Bristol',''),[rows[4]]);
 assert.deepEqual(rep.filter(rows,'','Senator').map(p=>p.district),['1','10','10th Bristol']);
});
test('legislator fields are escaped and profile links must be secure public URLs',()=>{
 const fixture={name:'Name <&>',party:'A"B',url:'javascript:alert(1)'};
 const html=rep.person(fixture);
 assert.doesNotMatch(html,/href=|<\&>/);assert.match(html,/Name &lt;&amp;&gt;/);
 assert.doesNotMatch(rep.person({...fixture,url:'https://user:pw@example.com/'}),/href=/);
 assert.match(rep.person({...fixture,url:'https://example.com/profile'}),/noopener noreferrer/);
});
test('state lookup paginates and resets to page one after changing the filter',()=>{
 const part=()=>({listeners:{},value:'',addEventListener(k,fn){this.listeners[k]=fn;}});
 const input=part(),select=part(),count=part(),results={querySelector:()=>null};
 const buttons=[-1,1].map(step=>({...part(),dataset:{step:String(step)}}));
 const pages={querySelectorAll:()=>buttons,querySelector:()=>part()};
 const elements={input,select,'[data-count]':count,'[data-results]':results,'.rosterPages':pages};
 const root={dataset:{roster:'CA'},querySelector:q=>elements[q]};
 rep.wire(root,caRoster);
 assert.match(count.textContent,/^1–8 of /);assert.equal(buttons[0].disabled,true);
 buttons[1].listeners.click();assert.match(count.textContent,/^9–16 of /);
 input.value=caRoster.people[0].name;input.listeners.input();
 assert.match(count.textContent,/^1–/);assert.equal(buttons[0].disabled,true);
 input.value='unmatched data 9876';input.listeners.input();
 assert.match(count.textContent,/No matching/);assert.equal(results.innerHTML,'');
});
function mapFunctions(){
 const js=read('assets/js/map.js');
 const ctx={window:{POLITICS_REPRESENTATION:rep},esc:v=>String(v||'')};
 vm.runInNewContext(read('assets/js/congress-terms.js'),ctx);
 for(const [start,end] of [['renderOpenStates','renderStatePoliticalControl'],['extraRecords','renderDataCollectionStatus']])
  vm.runInNewContext(js.slice(js.indexOf('function '+start+'('),js.indexOf('function '+end+'(')),ctx);
 return ctx;
}
test('California county view links the whole delegation to records without inferring local representation',()=>{
 const ctx=mapFunctions(),html=ctx.renderCongressionalDelegation({congress:us},ca,false);
 assert.match(html,/may cross county borders/);
 for(const person of [...us.states.CA.senators,...us.states.CA.house])
  assert.ok(html.includes('records.html#state=CA&amp;member='+person.bioguide+'&amp;tab=votes'));
 assert.match(html,/Browse the statewide/);assert.doesNotMatch(html,/Showing 8 of/);
 const later=ctx.renderCongressionalDelegation({congress:{...us,asOf:'2027-01-04'}},ca,true);
 assert.doesNotMatch(later,/amp;member=/);
 assert.match(later,/119th or 120th Congress/);
 const mixed=ctx.renderCongressionalDelegation({congress:{...us,congress:120}},ca,false);
 assert.doesNotMatch(mixed,/amp;member=/);
 assert.match(ctx.renderCongressionalDelegation({congress:us},{abbr:'DC'},true),/Delegate/);
});
test('stored House roll calls expose every state position and use the year of the vote',()=>{
 const ctx=mapFunctions();
 const rows=Array.from({length:11},(_,i)=>({name:'Representative '+i,cast:'Yea'}));
 const votes=[{voteNumber:123,date:'2025-11-01',stateVotes:{CA:rows}}];
 const html=ctx.renderHouseVotes({houseVotes:{votes}},ca,true);
 assert.match(html,/Show remaining 5/);assert.match(html,/Representative 10/);
 assert.match(html,/clerk.house.gov\/Votes\/2025123/);
});
test('directory and legislative samples remain independent, with no duplicate people sample',()=>{
 const ctx=mapFunctions();
 const openstates={CA:{bills:[{identifier:'AB 10',title:'Test bill'}],people:[{name:'Sample only'}]}};
 const html=ctx.renderOpenStates({legislators:{CA:caRoster},openstates},ca,true);
 assert.match(html,/countyRoster/);assert.match(html,/AB 10/);assert.doesNotMatch(html,/Sample only/);
 assert.match(ctx.renderOpenStates({openstates},ca,true),/Sample only/);
 assert.match(ctx.renderOpenStates({legislators:{CA:caRoster}},ca,true),/countyRoster/);
});
test('rosters are fetched from a local file once per state; mismatches are rejected and retryable',async()=>{
 const paths=[];let wrong=true;
 const fetch=async url=>{
  paths.push(url);
  return {ok:true,json:async()=>url.endsWith('/ca.json')?(wrong?{...caRoster,state:'OR'}:caRoster):{}};
 };
 const ctx={window:{dispatchEvent(){}},fetch,AbortSignal,Event,console:{warn(){}}};
 vm.runInNewContext(read('assets/js/county-cache.js'),ctx);
 const cache=ctx.window.POLITICS_COUNTY_CACHE;
 await cache.load();await cache.loadLegislators('DC');await cache.loadLegislators('../');
 assert.equal(paths.filter(p=>p.includes('/legislators/')).length,0);
 await cache.loadLegislators('CA');assert.equal(cache.get().rosterStatus.CA,'error');
 assert.equal(cache.get().legislators.CA,undefined);wrong=false;
 await Promise.all([cache.loadLegislators('CA'),cache.loadLegislators('CA')]);
 assert.equal(cache.get().legislators.CA,caRoster);
 assert.equal(paths.filter(p=>p==='assets/data/legislators/ca.json').length,2);
});
