import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,readdirSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ctx={window:{}};
for(const path of [
 'assets/js/states.js',
 'assets/js/congressional-model.js',
 'assets/data/elections/state-legislative-2026.js',
 'assets/data/elections/state-legislative-history-a-g.js',
 'assets/data/elections/state-legislative-history-h-m.js',
 'assets/data/elections/state-legislative-history-n-r.js',
 'assets/data/elections/state-legislative-history-s-w.js',
 'assets/data/elections/state-legislative-decided-without-general.js',
 'assets/data/elections/state-legislative-specials-2025-2026.js'
])vm.runInNewContext(read(path),ctx);
vm.runInNewContext(read('assets/js/state-legislative-results.js'),{
 window:ctx.window,globalThis:ctx.window,
 fetch:async()=>{throw Error('coverage test must use local election caches only')},
 AbortSignal:{timeout:()=>({})}
});

const states=ctx.window.GEO_STATES;
const byFips=Object.fromEntries(states.map(s=>[s.fips,s.abbr]));
const model=ctx.window.CONGRESSIONAL_MODEL;
const api=ctx.window.POLITICS_STATE_LEGISLATIVE_RESULTS;
const current=ctx.window.POLITICS_STATE_LEGISLATIVE_2026?.states||{};
const history=ctx.window.POLITICS_STATE_LEGISLATIVE_HISTORY?.states||{};
const allowed=new Set(['democratic','republican','other','split','pending']);

function localStateData(state){
 return {
  current:current[state]||{stateSenate:{},stateHouse:{}},
  history:history[state]||{stateSenate:{},stateHouse:{}},
  specials:ctx.window.POLITICS_STATE_LEGISLATIVE_SPECIALS?.states?.[state]||{stateSenate:{},stateHouse:{}}
 };
}
function audit(layer,folder){
 const misses=[],summary={features:0,resolved:0};
 const dir=new URL('../assets/data/congressional/'+folder+'/',import.meta.url);
 for(const file of readdirSync(dir).filter(name=>name.endsWith('.geojson')).sort()){
  const fips=file.slice(0,2),state=byFips[fips];
  if(!state)continue;
  const geo=JSON.parse(read('assets/data/congressional/'+folder+'/'+file));
  for(const feature of geo.features||[]){
   if(!feature?.geometry)continue;
   const code=model.districtCode(feature.properties,layer);
   if(code===null)continue;
   summary.features++;
   const aliases=model.districtAliases(feature.properties,layer);
   const result=api.resolveAliases(localStateData(state),layer,aliases);
   if(result&&allowed.has(result.mapParty)){summary.resolved++;continue;}
   misses.push({state,layer,geoid:feature.properties?.GEOID||null,basename:feature.properties?.BASENAME||null,code,aliases,resultYear:result?.year||null,mapParty:result?.mapParty||null});
  }
 }
 return {summary,misses};
}

test('every cached state legislative polygon resolves to a local latest election result',()=>{
 const senate=audit('stateSenate','stateSenate');
 const house=audit('stateHouse','stateHouse');
 const misses=[...senate.misses,...house.misses];
 assert.equal(misses.length,0,'Unresolved legislative polygons:\n'+JSON.stringify(misses,null,2));
 assert.equal(senate.summary.resolved,senate.summary.features);
 assert.equal(house.summary.resolved,house.summary.features);
});
