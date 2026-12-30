import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const ctx={window:{}};
vm.runInNewContext(read('assets/data/elections/election-calendar-2026-2032.js'),ctx);
vm.runInNewContext(read('assets/js/election-schedule.js'),ctx);
const s=ctx.window.POLITICS_ELECTION_SCHEDULE;

test('published 2026-2032 calendar is integrated ahead of cycle-only future routing',()=>{
 const calendar=ctx.window.POLITICS_PUBLISHED_ELECTION_CALENDAR;
 assert.equal(calendar.rows.length,919);
 assert.ok(calendar.rows.some(row=>row.kind==='special'));
 assert.ok(s.publishedEvents('senate','FL',{from:2026,to:2026}).some(row=>row.kind==='special'));
 assert.equal(s.nextYear('governor','VA',2026),2029);
});

test('federal cycles route to the latest completed regular election',()=>{
 assert.equal(s.latestRegularYear('president','CA',2026),2024);
 assert.equal(s.nextYear('president','CA',2026),2028);
 assert.equal(s.latestRegularYear('house','CA',2026),2026);
 assert.equal(s.nextYear('house','CA',2026),2028);
});

test('senate classes and specials create state-specific fallback years',()=>{
 assert.deepEqual(Array.from(s.resultYears('senate','CA',2026).slice(0,3)),[2024,2022,2018]);
 assert.deepEqual(Array.from(s.resultYears('senate','FL',2026).slice(0,3)),[2026,2024,2022]);
 assert.deepEqual(Array.from(s.resultYears('senate','AK',2026).slice(0,3)),[2026,2022,2020]);
});

test('U.S. Senate schedule keeps both seats separate by class and applies special-election overrides',()=>{
 const ca=s.senateSeats('CA',2026);
 assert.deepEqual(Array.from(ca,x=>x.class),['I','III']);
 assert.equal(ca.find(x=>x.class==='I').latestResultYear,2024);
 assert.equal(ca.find(x=>x.class==='III').latestResultYear,2022);
 const fl=s.senateSeats('FL',2026);
 assert.equal(fl.find(x=>x.class==='I').latestResultYear,2024);
 assert.equal(fl.find(x=>x.class==='III').latestResultYear,2026);
 assert.equal(fl.find(x=>x.class==='III').latestWasSpecial,true);
 const ak=s.senateSeats('AK',2026);
 assert.deepEqual(Array.from(ak,x=>x.class),['II','III']);
 assert.equal(ak.find(x=>x.class==='II').latestResultYear,2026);
 assert.equal(ak.find(x=>x.class==='III').latestResultYear,2022);
});

test('governors use each states actual latest cycle and future term',()=>{
 for(const [state,latest,next] of [['AZ',2026,2030],['VA',2025,2029],['WA',2024,2028],['LA',2023,2027],['NH',2026,2028]]){
  assert.equal(s.latestRegularYear('governor',state,2026),latest,state);
  assert.equal(s.nextYear('governor',state,2026),next,state);
 }
 assert.equal(Object.keys(s.governors).length,50);
});

test('state legislative schedules distinguish staggered, four-year and odd-year chambers',()=>{
 assert.deepEqual(Array.from(s.resultYears('stateSenate','CA',2026).slice(0,3)),[2026,2024,2022]);
 assert.equal(s.scheduleFor('stateSenate','CA').staggered,true);
 assert.deepEqual(Array.from(s.resultYears('stateSenate','AL',2026).slice(0,3)),[2026,2022,2018]);
 assert.deepEqual(Array.from(s.resultYears('stateSenate','KS',2026).slice(0,2)),[2024,2020]);
 assert.deepEqual(Array.from(s.resultYears('stateHouse','NJ',2026).slice(0,3)),[2025,2023,2021]);
 assert.deepEqual(Array.from(s.resultYears('stateSenate','NJ',2026).slice(0,3)),[2023,2021,2017]);
 assert.equal(s.nextYear('stateSenate','NJ',2026),2027);
 assert.deepEqual(Array.from(s.yearsFor('stateSenate','NJ',{from:2027,to:2033})),[2027,2031,2033]);
 assert.equal(s.nextYear('stateHouse','NJ',2026),2027);
 assert.equal(s.yearsFor('stateHouse','NE').length,0);
 assert.equal(Object.keys(s.legislatures).length,50);
});

test('Congressional Atlas loads the schedule before the map and uses it for fallback routing',()=>{
 const html=read('congressional.html'),map=read('assets/js/congressional-map.js');
 assert.ok(html.indexOf('assets/js/election-schedule.js')>0);
 assert.ok(html.indexOf('assets/js/election-schedule.js')<html.indexOf('assets/js/congressional-map.js'));
 assert.match(map,/POLITICS_ELECTION_SCHEDULE/);
 assert.match(map,/resultYears/);
});
