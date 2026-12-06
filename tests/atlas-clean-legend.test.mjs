import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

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
  'congressional-state-house.html':['Democratic','Republican','Independent','Vacant','Uncalled / mixed / transition','Unicameral'],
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
 for(const [party,color] of [['independent','#af84df'],['split','#8970c3'],['nonpartisan','#c8cdd3'],['unicameral','#7b8796'],['pending','#d7ae37']]){
  assert.ok(css.includes('[data-party="'+party+'"]{fill:'+color));
  assert.ok(css.includes('.atlasPartySwatch.'+party+'{background:'+color));
 }
 assert.doesNotMatch(css,/body\[data-atlas-map[^\n]*independent/);
});
test('vacancies use icy white in map and swatch, without changing confirmed red/blue color values',()=>{
 const css=read('assets/css/congressional-map.css');
 assert.match(css,/#districtMap \.atlasFeature\[data-party="vacant"\]\s*\{[^}]*fill:\s*#e9faff/i);
 assert.match(css,/\.atlasPartySwatch\.vacant\s*\{\s*background:\s*#e9faff/i);
 assert.doesNotMatch(css,/#districtMap \.atlasFeature\[data-party="vacant"\][^}]*#c58d35/);
 assert.match(css,/#districtMap \.atlasFeature\[data-party="democratic"\]\{fill:#2466d3\}/);
 assert.match(css,/#districtMap \.atlasFeature\[data-party="republican"\]\{fill:#c43c49\}/);
});

test('verified party evidence restores condensed results without assigning an unsupported party',()=>{
 const js=read('assets/js/congressional-map.js');
 const start=js.indexOf('const PARTY_EVIDENCE='),end=js.indexOf('function updateAtlasInstruction',start);
 assert.ok(start>=0&&end>start);
 const classify=vm.runInNewContext(js.slice(start,end)+'\nlegendParty',{});
 const record={mapParty:'other',leader:'Jesse Battles',electionDate:'2026-11-03'};
 assert.equal(classify(record,'stateSenate','AL'),'independent');
 assert.equal(classify({...record,electionDate:'2028-11-07'},'stateSenate','AL'),'other');
 assert.equal(classify({mapParty:'other',winner:"Pa'ele Kiakona",electionDate:'2026-11-03'},'stateHouse','HI'),'green');
 assert.equal(classify({mapParty:'split'},'stateHouse','AZ'),'mixedUnspecified');
 assert.equal(classify({mapParty:'pending'},'stateHouse','AZ'),'pending');
 assert.equal(classify(null,'stateHouse','AZ'),'unknown');
});
test('DC at-large nonvoting delegate uses verified fallback only when the primary cache omits it',()=>{
 const js=read('assets/js/congressional-map.js');
 const start=js.indexOf('const houseRaceId='),end=js.indexOf('function stateLegElectionResult',start);
 const w={US_ELECTION_2026:{house:{}}};
 const find=vm.runInNewContext(js.slice(start,end)+'\nhouseElectionResult',{window:w});
 assert.equal(find('DC','98').winner,'Robert White');
 assert.equal(find('DC','98').mapParty,'democratic');
 assert.equal(find('CA','01'),null);
 w.US_ELECTION_2026.house['DC-AL']={mapParty:'democratic',winner:'Primary cache winner'};
 assert.equal(find('DC','98').winner,'Primary cache winner');
});

test('only explicit uncalled indicators trigger yellow, not certification metadata',()=>{
 const js=read('assets/js/congressional-map.js');
 const start=js.indexOf('const PARTY_EVIDENCE='),end=js.indexOf('function updateAtlasInstruction',start);
 const classify=vm.runInNewContext(js.slice(start,end)+'\nlegendParty',{});
 for(const layer of ['stateHouse','stateSenate']){
  assert.equal(classify({status:'unofficial',mapParty:'democratic',leader:'Candidate'},layer,'CA'),'democratic');
  assert.equal(classify({status:'unofficial',mapParty:'republican',leader:'Candidate'},layer,'CA'),'republican');
  assert.equal(classify({status:'unofficial',mapParty:'other',leader:'Candidate'},layer,'NE'),layer==='stateSenate'?'nonpartisan':'other');
  for(const status of ['pending','uncalled','counting'])assert.equal(classify({status,mapParty:'split',leader:'Candidate'},layer,'CA'),'pending');
  assert.equal(classify({status:'unofficial',mapParty:'pending'},layer,'CA'),'pending');
  assert.equal(classify({status:'certified',mapParty:'democratic'},layer,'CA'),'democratic');
  assert.equal(classify(null,layer,'CA'),'unknown');
 }
});
test('only an actual vacancy is white and explicit pending races are yellow',()=>{
 const js=read('assets/js/congressional-map.js');
 const start=js.indexOf('const PARTY_EVIDENCE='),end=js.indexOf('function updateAtlasInstruction',start);
 const classify=vm.runInNewContext(js.slice(start,end)+'\nlegislativeMapParty',{});
 const vacant={status:'vacant'};
 assert.equal(classify({status:'counting',mapParty:'republican'},'stateHouse','CA',vacant),'pending');
 assert.equal(classify({status:'unofficial',mapParty:'republican'},'stateHouse','CA',null),'republican');
 assert.equal(classify(null,'stateHouse','CA',vacant),'vacant');
 assert.equal(classify({status:'certified',mapParty:'republican'},'stateHouse','CA',vacant),'vacant');
 assert.equal(classify(null,'stateHouse','CA',null),'unknown');
});

test('Senate statewide control uses verified caucuses, not independent ballot labels',()=>{
 const js=read('assets/js/congressional-map.js');
 const start=js.indexOf('function senateStateParty('),end=js.indexOf('function countyElectionResult',start);
 const helperStart=js.indexOf('const SENATE_CAUCUS_EVIDENCE=');
 assert.ok(helperStart>=0,'verified caucus evidence exists');
 let races=[];
 const ctx={senateSeatDefinitions:()=>[{class:'I'},{class:'II'}],senateSeatRace:(_,klass)=>races[klass==='I'?0:1],
  legendParty:r=>r?.mapParty||'unknown'};
 const classify=vm.runInNewContext(js.slice(helperStart,end)+'\nsenateStateParty',ctx);
 const d={mapParty:'democratic',winner:'Democratic senator'};
 const r={mapParty:'republican',winner:'Republican senator'};
 races=[{mapParty:'other',winner:'BERNIE SANDERS'},d];
 assert.equal(classify('VT'),'democratic');
 races=[{mapParty:'other',winner:'ANGUS S. KING JR.'},d];
 assert.equal(classify('ME'),'democratic');
 races=[r,d];
 assert.equal(classify('TX'),'split');
 races=[{mapParty:'other',winner:'ANGUS S. KING JR.'},r];
 assert.equal(classify('ME'),'split');
 races=[{mapParty:'other',winner:'Unverified independent'},d];
 assert.equal(classify('ME'),'unknown');
 races=[{mapParty:'pending'},r];
 assert.equal(classify('ME'),'pending');
 races=[r,r];
 assert.equal(classify('ME'),'republican');
});

test('State House renders the vacant-seat election transition and unspecified mixed districts yellow without falsifying election status',()=>{
 const js=read('assets/js/congressional-map.js'),css=read('assets/css/congressional-map.css');
 const start=js.indexOf('const PARTY_EVIDENCE='),end=js.indexOf('function updateAtlasInstruction',start);
 const classify=vm.runInNewContext(js.slice(start,end)+'\nlegislativeMapParty',{});
 const race={year:2026,status:'unofficial',mapParty:'republican',leader:'Dom Belza'};
 assert.equal(classify(race,'stateHouse','CA',{status:'vacant'}),'transition');
 assert.equal(classify(race,'stateHouse','CA',null),'republican');
 assert.equal(classify(null,'stateHouse','CA',{status:'vacant'}),'vacant');
 assert.equal(classify({mapParty:'split'},'stateHouse','ND',null),'mixedUnspecified');
 assert.match(css,/body\[data-atlas-map="stateHouse"\] #districtMap \.atlasFeature\[data-party="mixedUnspecified"\],\s*body\[data-atlas-map="stateHouse"\] #districtMap \.atlasFeature\[data-party="transition"\]\{fill:#d7ae37/);
});
