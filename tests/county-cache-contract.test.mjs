import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const assertNoProviderSelection=map=>{
 const selection=map.slice(map.indexOf('function renderCard()'),map.indexOf('function renderSearch()'));
 assert.doesNotMatch(selection,/\bfetch(?:LiveEnvironment|FccBroadbandSnapshot)?\s*\(/);
 assert.match(selection,/POLITICS_COUNTY_CACHE/);
 const fetchCalls=map.match(/\bfetch\s*\(/g)||[];
 assert.equal(fetchCalls.length,2,'Only the explicit live-source and local FCC snapshot helpers may fetch');
 assert.match(map,/async function fetchLiveEnvironment\(path\)[\s\S]*?fetch\(GATEWAY\+path/);
 assert.match(map,/async function fetchFccBroadbandSnapshot\(\)[\s\S]*?fetch\('assets\/data\/county\/fcc-broadband-availability.json'/);
};
test('one map uses saved county snapshots and no provider API on state or county clicks',()=>{
 const map=read('assets/js/map.js'),cache=read('assets/js/county-cache.js');
 assert.match(map,/renderCard/);
 assert.match(map,/stateLightTrace/);
 assert.match(map,/getStateAverages/);
 assertNoProviderSelection(map);
 assert.match(cache,/\/api\/county-snapshot/);
 assert.match(cache,/\/api\/category-snapshot/);
 assert.match(cache,/\/api\/state-snapshot/);
 assert.ok(!cache.includes('/api/eia')&&!cache.includes('/api/census'));
});
test('same page contains state, county interaction, and seven Census categories',()=>{
 const map=read('assets/js/map.js');
 for(const word of ['Housing & affordability','Jobs & wages','Income & inequality','Healthcare access','Education','Families & demographics','Infrastructure'])assert.ok(map.includes(word),word);
 assert.match(map,/selectState/);assert.match(map,/selectCounty/);
 assert.match(map,/stateMode\?goHome/);
 assert.match(map,/stateSelectedBoundary/);
});
test('retired internal data sources and health page is not public',()=>{
 assert.doesNotMatch(read('index.html'),/href="sources\.html"/i);
});
test('one scheduled trigger coordinates category refreshes instead of 27 crons',()=>{
 const config=JSON.parse(read('wrangler.jsonc'));
 assert.deepEqual(config.triggers.crons,['*/30 * * * *']);
});

test('keyless health and political data render in the same county/state card without on-click API calls',()=>{
 const map=read('assets/js/map.js'),cache=read('assets/js/county-cache.js');
 assert.match(cache,/\/api\/places-snapshot/);
 assert.match(cache,/\/api\/congress-snapshot/);
 assert.match(map,/renderCdcPlaces/);
 assert.match(map,/renderCongressionalDelegation/);
 assert.match(read('workers/politics-gateway.mjs'),/Loneliness/);
 assert.match(map,/Congressional delegation/);
 assert.match(map,/may cross county borders/);
 assertNoProviderSelection(map);
});

test('Open States and Congress.gov official House votes populate same map card using stored snapshots',()=>{
 const map=read('assets/js/map.js'),cache=read('assets/js/county-cache.js');
 assert.match(cache,/\/api\/openstates-snapshot/);
 assert.match(cache,/\/api\/house-votes-snapshot/);
 assert.match(map,/renderOpenStates/);
 assert.match(map,/renderHouseVotes/);
 assert.match(map,/Open States/);
 assert.match(map,/Congress\.gov/);
 assert.match(map,/House roll-call votes/);
 assertNoProviderSelection(map);
});
