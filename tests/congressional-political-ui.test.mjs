import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const wait=()=>new Promise(done=>setImmediate(done));
function mount({now='2026-12-30T20:00:00Z',next=false}={}){
 const listeners={};
 let partyResolver=null;
 const box={innerHTML:''};
 const names={politicalDetails:box};
 const window={
  addEventListener(name,fn){listeners[name]=fn},
  POLITICS_CONGRESSIONAL_ATLAS:{getSelection(){return null},setPartyResolver(fn){partyResolver=fn;}}
 };
 for(const path of ['assets/js/ncsl-control.js','assets/js/governors.js','assets/js/congressional-political-model.js']){
  vm.runInNewContext(read(path),{window});
 }
 vm.runInNewContext(read('assets/js/congress-terms.js'),{window,Date:class extends Date{static now(){return Date.parse(now);}}});
 const requests=[];
 const federal={source:'unitedstates/congress-legislators community data',asOf:'2026-11-02',count:534,states:{
  CA:{house:[{name:'Example District Five',party:'Republican',bioguide:'E000001',district:5}],
   senators:[{name:'Example Senator',party:'Democrat',bioguide:'E000002'}]},
  OH:{house:[],senators:[{name:'Bernie Moreno',party:'Republican',bioguide:'M001242'}]},
  FL:{house:[],senators:[{name:'Rick Scott',party:'Republican',bioguide:'S001217'}]}
 }};
 const sample={state:'CA',totalPeople:122,retrievedAt:'2026-11-01T20:44:29.109Z',people:[
  {name:'Example State Senator',role:'Senator',party:'Democratic',district:'39',url:'https://openstates.org/person/safe/'},
  ...Array.from({length:9},(_,i)=>({name:'Example State Representative '+i,role:'Representative',party:'Republican',district:String(i+1)}))
 ]};
 const fetch=async url=>{
  requests.push(url);
  const data=url.includes('congress-snapshot')?(next?{...federal,congress:120,asOf:'2027-01-04'}:federal):
   url.includes('roster-119')?JSON.parse(read('assets/data/records/roster-119.json')):sample;
  return {ok:true,json:async()=>data};
 };
 vm.runInNewContext(read('assets/js/congressional-political.js'),{
  window,document:{getElementById:id=>names[id]},fetch,AbortSignal:{timeout:()=>({})},
  console,encodeURIComponent
 });
 const choose=selection=>listeners['congressional-atlas:selection']({detail:selection});
 return {choose,requests,box,party:value=>partyResolver?.(value)};
}
test('clicking a real House GEOID reveals only the verified matching representative',async()=>{
 const app=mount();
 app.choose({state:'CA',scope:'district',layer:'house',district:'05',geoid:'0605'});
 await wait();await wait();
 assert.match(app.box.innerHTML,/Example District Five/);
 assert.match(app.box.innerHTML,/Republican/);
 assert.match(app.box.innerHTML,/Current U\.S\. representative/);
 assert.match(app.box.innerHTML,/NCSL seat counts/);
 assert.match(app.box.innerHTML,/2026-11-02/);
 assert.equal(app.requests.filter(x=>x.includes('congress-snapshot')).length,1);
 assert.equal(app.party({layer:'house',state:'CA',scope:'district',district:'05'}),'republican');
 assert.equal(app.party({layer:'house',state:'CA',scope:'district',district:'06'}),'unknown');
 assert.equal(app.requests.filter(x=>x.includes('openstates-snapshot')).length,0);
});
test('state legislative panel displays validated matching names and warns about partial coverage',async()=>{
 const app=mount();
 app.choose({state:'CA',scope:'district',layer:'stateSenate',district:'039',geoid:'06039'});
 await wait();await wait();
 assert.match(app.box.innerHTML,/Example State Senator/);
 assert.match(app.box.innerHTML,/Partial roster: 10 of 122/);
 assert.equal(app.party({layer:'stateSenate',state:'CA',scope:'district',district:'039'}),'democratic');
 assert.equal(app.party({layer:'stateSenate',state:'CA',scope:'district',district:'038'}),'unknown');
 assert.equal(app.requests.filter(x=>x.includes('assets/data/legislators/ca.json')).length,1);
 assert.equal(app.requests.filter(x=>x.includes('openstates-snapshot')).length,0);
 app.choose({state:'CA',scope:'district',layer:'stateSenate',district:'038',geoid:'06038'});
 await wait();
 assert.match(app.box.innerHTML,/not evidence that the seat is vacant/);
 assert.equal(app.requests.filter(x=>x.includes('assets/data/legislators/ca.json')).length,1);
 assert.equal(app.requests.filter(x=>x.includes('openstates-snapshot')).length,0);
});
test('Governor view shows the latest election winner before separate current-officeholder context',async()=>{
 const app=mount();
 app.choose({
  state:'CA',scope:'state',layer:'governor',district:null,geoid:'06',
  electionDate:'2026-11-03',electionStatus:'certified',sourceUrl:'https://example.test/governor',
  electionResult:{winner:'Incoming Governor',mapParty:'democratic',winnerPct:52.1}
 });
 await wait();await wait();
 const election=app.box.innerHTML.indexOf('Incoming Governor');
 const current=app.box.innerHTML.indexOf('Gavin Newsom');
 assert.ok(election>=0);
 assert.ok(current>=0);
 assert.ok(election<current,'latest election result must appear before current-term governor context');
 assert.match(app.box.innerHTML,/Current governor/);
});

test('state overview renders dated governor, statewide legislative breakdown and both senators',async()=>{
 const app=mount();
 app.choose({state:'CA',scope:'state',layer:'house',district:null,geoid:'06'});
 await wait();await wait();
 assert.match(app.box.innerHTML,/Gavin Newsom/);
 assert.match(app.box.innerHTML,/Example Senator/);
 assert.match(app.box.innerHTML,/2026-11-01/);
 assert.match(app.box.innerHTML,/State political control/);
});


test('official Senate appointee fallbacks complete Ohio and Florida delegations when community roster is missing them',async()=>{
 const app=mount();
 await wait();await wait();
 assert.equal(app.party({layer:'senate',state:'OH',scope:'state',district:null}),'republican');
 assert.equal(app.party({layer:'senate',state:'FL',scope:'state',district:null}),'republican');
 app.choose({state:'OH',scope:'state',layer:'senate',district:null,geoid:'39'});
 await wait();
 assert.match(app.box.innerHTML,/Bernie Moreno/);
 assert.match(app.box.innerHTML,/Jon Husted/);
 app.choose({state:'FL',scope:'state',layer:'senate',district:null,geoid:'12'});
 await wait();
 assert.match(app.box.innerHTML,/Rick Scott/);
 assert.match(app.box.innerHTML,/Ashley Moody/);
});

test('a later federal roster cannot be displayed as 119th members or linked to 119th votes',async()=>{
 const app=mount({now:'2027-01-04T12:00:00Z',next:true});
 app.choose({state:'CA',scope:'district',layer:'house',district:'05',geoid:'0605'});
 await wait();await wait();
 assert.ok(app.requests.includes('assets/data/records/roster-119.json'));
 assert.match(app.box.innerHTML,/119th Congress · archived House record/);
 assert.match(app.box.innerHTML,/120th Congress boundaries/);
 assert.match(app.box.innerHTML,/house.gov\/representatives\/find-your-representative/);
 assert.doesNotMatch(app.box.innerHTML,/Current U.S. representative|Example District Five|member=E000001/);
});
test('a delayed feed after handoff cannot announce old senators, inferred replacements or parties as current',async()=>{
 const app=mount({now:'2027-01-03T17:00:00Z'});
 app.choose({state:'OH',scope:'state',layer:'senate'});
 await wait();await wait();
 assert.match(app.box.innerHTML,/archived senators/);
 assert.doesNotMatch(app.box.innerHTML,/Current U.S. senators|Jon Husted/);
 assert.equal(app.party({layer:'senate',state:'OH',scope:'state'}),'unknown');
 assert.equal(app.party({layer:'house',state:'CA',scope:'district',district:'05'}),'unknown');
});
test('a missing district is not the at-large or delegate seat',()=>{
 const window={};
 vm.runInNewContext(read('assets/js/congressional-political-model.js'),{window});
 const house=window.CONGRESSIONAL_POLITICAL_MODEL.house;
 const data={states:{DC:{house:[{district:null},{district:''},{district:0}]}}};
 assert.equal(house(data,'DC','98').length,1);
 assert.equal(house(data,'DC',null).length,0);
});
