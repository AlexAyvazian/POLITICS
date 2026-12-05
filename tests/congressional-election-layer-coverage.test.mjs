import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ctx={window:{}};
for(const path of [
 'assets/data/elections/election-calendar-2026-2032.js',
 'assets/js/election-schedule.js',
 'assets/data/elections/us-2026.js',
 'assets/data/elections/us-election-history.js'
])vm.runInNewContext(read(path),ctx);

const s=ctx.window.POLITICS_ELECTION_SCHEDULE;
const current=ctx.window.US_ELECTION_2026;
const history=ctx.window.POLITICS_ELECTION_RESULTS;

function latestRace(office,state){
 for(const year of s.resultYears(office,state,2026)){
  const result=year===2026?current?.[office]?.[state]:history?.[office]?.[year]?.[state];
  if(result)return {year,result};
 }
 return null;
}

test('all 50 states have the latest scheduled Governor and U.S. Senate election result',()=>{
 const states=Object.keys(s.governors).sort();
 assert.equal(states.length,50);
 for(const office of ['governor','senate']){
  const missing=states.filter(state=>!latestRace(office,state));
  assert.deepEqual(missing,[],office+' latest election gaps: '+missing.join(', '));
 }
});

function senateSeatRace(state,seat){
 for(const year of seat.resultYears){
  const raw=year===2026?current?.senate?.[state]:history?.senate?.[year]?.[state];
  if(!raw)continue;
  if(Array.isArray(raw.races)&&raw.races.length){
   const chosen=seat.latestWasSpecial?raw.races.find(r=>r.special===true):raw.races.find(r=>r.special!==true);
   if(chosen)return {year,result:chosen};
  }
  return {year,result:raw};
 }
 return null;
}

test('all 100 U.S. Senate seats resolve independently to their latest election result',()=>{
 const states=Object.keys(s.governors).sort();
 const missing=[];
 let seats=0;
 for(const state of states){
  const definitions=s.senateSeats(state,2026);
  assert.equal(definitions.length,2,state+' must expose two Senate seat classes');
  seats+=definitions.length;
  for(const seat of definitions){
   const race=senateSeatRace(state,seat);
   if(!race)missing.push(state+' Class '+seat.class);
  }
 }
 assert.equal(seats,100);
 assert.deepEqual(missing,[],'Senate seat result gaps: '+missing.join(', '));
});

test('latest statewide races have county results wherever the source reports county geography',()=>{
 const states=Object.keys(s.governors).sort();
 for(const office of ['governor','senate']){
  const empty=[];
  for(const state of states){
   if(state==='AK')continue;
   const race=latestRace(office,state)?.result;
   if(!race)continue;
   if(!Object.keys(race.units||race.counties||{}).length)empty.push(state);
  }
  assert.deepEqual(empty,[],office+' county-result gaps: '+empty.join(', '));
 }
 const president=history.president[2024];
 assert.equal(Object.keys(president).length,51);
 const missingPresident=Object.entries(president)
  .filter(([state,race])=>state!=='AK'&&state!=='DC'&&!Object.keys(race.units||race.counties||{}).length)
  .map(([state])=>state);
 assert.deepEqual(missingPresident,[]);
});

test('Hawaii 2024 Senate uses certified state county totals rather than falling back to 2022',()=>{
 const hi=latestRace('senate','HI');
 assert.equal(hi.year,2024);
 assert.equal(hi.result.winner,'Mazie K. Hirono');
 assert.equal(hi.result.mapParty,'democratic');
 assert.deepEqual(Object.keys(hi.result.units).sort(),['15001','15003','15007','15009']);
 assert.equal(hi.result.units['15001'].winnerVotes,54691);
 assert.equal(hi.result.units['15003'].winnerVotes,209780);
 assert.equal(hi.result.units['15007'].winnerVotes,18934);
 assert.equal(hi.result.units['15009'].winnerVotes,40789);
});
