import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recolorDensityRenderer,DENSITY_LAYERS,SOURCE_ITEM} from '../assets/js/population-map.js';

function fakeRenderer(length,field='POPDEN2020'){
 const symbol=()=>({color:'#123456',clone(){return {...this};}});
 const breaks=Array.from({length},(_,i)=>({minValue:i*50,maxValue:(i+1)*50,label:'class '+i,symbol:symbol()}));
 return {type:'class-breaks',field,classBreakInfos:breaks,defaultSymbol:symbol(),clone(){return {...this,classBreakInfos:this.classBreakInfos.map(b=>({...b,symbol:b.symbol.clone()}))};}};
}

test('Census density colors change but ranges, labels, and water symbol remain intact',()=>{
 for(const count of [6,8]){
  const input=fakeRenderer(count),result=recolorDensityRenderer(input);
  assert.deepEqual(result.classBreakInfos.map(b=>[b.minValue,b.maxValue,b.label]),input.classBreakInfos.map(b=>[b.minValue,b.maxValue,b.label]));
  assert.equal(result.classBreakInfos[0].symbol.color,count===6?'#d32632':'#ca0221');
  assert.equal(result.classBreakInfos.at(-1).symbol.color,'#24499a');
  assert.equal(new Set(result.classBreakInfos.map(b=>b.symbol.color)).size,count);
  assert.equal(input.classBreakInfos[0].symbol.color,'#123456');
  assert.equal(result.defaultSymbol.color,'#123456');
 }
 assert.throws(()=>recolorDensityRenderer(fakeRenderer(6,'POPCHG10_20')));
 assert.throws(()=>recolorDensityRenderer(fakeRenderer(5)));
 assert.deepEqual(DENSITY_LAYERS,[12,13,14,15]);
 assert.equal(SOURCE_ITEM,'8f41b1ade0634c2391f3bcfcb8173634');
});

test('Population is a separate seventh Atlas page linked from each existing map',()=>{
 for(const path of ["congressional.html","congressional-state-senate.html","congressional-state-house.html","congressional-us-senate.html","congressional-governors.html","congressional-president.html"]){
  const html=readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.match(html,/data-atlas-layer="population" aria-pressed="false">Population/);
  assert.equal((html.match(/<svg id="districtMap"/g)||[]).length,1);
 }
 const page=readFileSync(new URL('../congressional-population.html',import.meta.url),'utf8');
 assert.match(page,/data-atlas-map="population"/);
 assert.match(page,/data-atlas-layer="population" aria-pressed="true"/);
 assert.match(page,/<arcgis-map id="populationMap"/);
 assert.doesNotMatch(page,/assets\/js\/congressional-map\.js/);
});
