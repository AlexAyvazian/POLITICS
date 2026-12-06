import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('county national view has no instructional map overlay while state-specific labels remain',()=>{
 const map=read('assets/js/map.js');
 const css=read('assets/css/politics.css');
 assert.doesNotMatch(map,/U\.S\. map · select a state to explore its counties/);
 assert.match(map,/\$\('mapLabel'\)\.textContent='';/);
 assert.match(map,/state\.name\+' · state averages; select any county for local figures'/);
 assert.match(css,/#view-map \.mapLabel:empty\s*\{\s*display:\s*none/);
});
test('all six independent map legends contain exactly the requested labels in order',()=>{
 const expected={
  'congressional.html':['Democratic','Republican','Independent','Uncalled'],
  'congressional-state-senate.html':['Democratic','Republican','Independent','Non Partisan','Vacant','Uncalled'],
  'congressional-state-house.html':['Democratic','Republican','Independent','Vacant','Uncalled','Unicameral'],
  'congressional-us-senate.html':['Democratic','Republican','Split Control','Uncalled'],
  'congressional-governors.html':['Democratic','Republican','Independent','Uncalled'],
  'congressional-president.html':['Democratic','Republican','Uncalled']
 };
 const js=read('assets/js/congressional-map.js');
 const config=js.match(/const LEGEND_ITEMS=Object.freeze\(\{([\s\S]*?)\}\);/)[1];
 for(const [path,labels] of Object.entries(expected)){
  const html=read(path);
  const legend=html.match(/<div id="atlasPartyLegend"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(legend,path);
  assert.deepEqual([...legend.matchAll(/<span class="atlasLegendPair">[^<]*<i[^>]*><\/i>\s*([^<]+)<\/span>/g)].map(x=>x[1].trim()),labels,path);
  const layer=html.match(/data-atlas-map="([^"]+)"/)[1];
  const row=config.split('\n').find(line=>line.trim().startsWith(layer+':'));
  assert.deepEqual([...row.matchAll(/\['[^']+','([^']+)'\]/g)].map(x=>x[1]),labels,path+' runtime');
 }
});
test('legend swatches and feature fills agree for independent, split, nonpartisan and unicameral categories',()=>{
 const css=read('assets/css/congressional-map.css');
 for(const [party,color] of [['independent','#8970c3'],['split','#8970c3'],['nonpartisan','#c8cdd3'],['unicameral','#7b8796'],['pending','#d7ae37']]){
  assert.ok(css.includes('[data-party="'+party+'"]{fill:'+color));
  assert.ok(css.includes('.atlasPartySwatch.'+party+'{background:'+color));
 }
 assert.ok(css.includes('body[data-atlas-map="house"] #districtMap .atlasFeature[data-party="independent"]{fill:#af84df}'));
 assert.ok(css.includes('body[data-atlas-map="house"] .atlasPartySwatch.independent{background:#af84df}'));
});
test('vacancies use icy white in map and swatch, without changing confirmed red/blue color values',()=>{
 const css=read('assets/css/congressional-map.css');
 assert.match(css,/#districtMap \.atlasFeature\[data-party="vacant"\]\s*\{[^}]*fill:\s*#e9faff/i);
 assert.match(css,/\.atlasPartySwatch\.vacant\s*\{\s*background:\s*#e9faff/i);
 assert.doesNotMatch(css,/#districtMap \.atlasFeature\[data-party="vacant"\][^}]*#c58d35/);
 assert.match(css,/#districtMap \.atlasFeature\[data-party="democratic"\]\{fill:#2466d3\}/);
 assert.match(css,/#districtMap \.atlasFeature\[data-party="republican"\]\{fill:#c43c49\}/);
});
