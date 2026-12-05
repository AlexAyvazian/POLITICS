import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
function setup(){const ctx={window:{}};vm.runInNewContext(read('assets/js/congressional-model.js'),ctx);return ctx.window.CONGRESSIONAL_MODEL;}
test('separate congressional atlas has selectable federal and both state legislative boundaries',()=>{
 const c=setup();assert.equal(c.LAYERS.house.id,0);assert.equal(c.LAYERS.stateSenate.id,9);assert.equal(c.LAYERS.stateHouse.id,10);
 for(const name of ['house','stateSenate','stateHouse']) {
  const url=new URL(c.censusUrl(name,'06'));
  assert.equal(url.hostname,'tigerweb.geo.census.gov');
  assert.equal(url.searchParams.get('where'),"STATE='06'");
  assert.equal(url.searchParams.get('returnGeometry'),'true');
  assert.equal(url.searchParams.get('f'),'geojson');
 }
 assert.equal(c.censusUrl('stateHouse','00'),null);
});
test('congressional district IDs and at-large state identifiers preserve leading zeros',()=>{
 const c=setup();
 assert.equal(c.districtCode({GEOID:'0605'},'house'),'05');
 assert.equal(c.districtCode({GEOID:'1000',CD119:'00'},'house'),'00');
 assert.equal(c.districtCode({GEOID:'06017'},'stateSenate'),'017');
 assert.equal(c.districtCode({GEOID:'06005'},'stateHouse'),'005');
 assert.equal(c.districtCode({GEOID:'bogus'},'house'),null);
});
test('district mapping only uses matching current term, no county-to-district inference',()=>{
 const c=setup();
 const person={name:{official_full:'Example Member'},id:{bioguide:'X000001'},terms:[
  {type:'rep',state:'CA',district:5,start:'2025-01-03',end:'2027-01-03',party:'Democrat'},
  {type:'rep',state:'CA',district:7,start:'2027-01-03',end:'2029-01-03',party:'Republican'}
 ]};
 assert.equal(c.federalMembers([person],'CA','house','05','2026-11-01')[0].party,'Democrat');
 assert.equal(c.federalMembers([person],'CA','house','07','2026-11-01').length,0);
 assert.equal(c.federalMembers([person],'NY','house','05','2026-11-01').length,0);
});

test('Census GeoJSON rings are normalized to D3 spherical winding without changing boundary coordinates',()=>{
 const c=setup();
 // The real Washington Census 119th district source has a CCW exterior.
 const ccw=[[-124,46],[-123,46],[-123,47],[-124,47],[-124,46]];
 const holeCW=[[-123.8,46.2],[-123.8,46.8],[-123.2,46.8],[-123.2,46.2],[-123.8,46.2]];
 const area=ring=>ring.reduce((sum,p,i)=>{const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1];},0);
 const geometry={type:'Polygon',coordinates:[ccw,holeCW]};
 const source={type:'FeatureCollection',features:[{type:'Feature',properties:{GEOID:'5303',STATE:'53'},geometry}]};
 const normalized=c.rewindForD3(source);
 assert.ok(area(normalized.features[0].geometry.coordinates[0])<0,'D3 must receive clockwise exterior');
 assert.ok(area(normalized.features[0].geometry.coordinates[1])>0,'D3 must receive counterclockwise holes');
 assert.equal(normalized.features[0].properties.GEOID,'5303');
 assert.deepEqual(source.features[0].geometry.coordinates[0],ccw,'source coordinates remain untouched');
 assert.deepEqual(c.rewindForD3(normalized).features[0].geometry.coordinates,normalized.features[0].geometry.coordinates,'rewinding is idempotent');
});
test('multipolygon congressional islands rewind each exterior and hole independently',()=>{
 const c=setup();
 const ccw1=[[0,0],[1,0],[1,1],[0,1],[0,0]],ccw2=[[2,2],[3,2],[3,3],[2,3],[2,2]];
 const source={type:'FeatureCollection',features:[{type:'Feature',properties:{GEOID:'5303',STATE:'53'},geometry:{type:'MultiPolygon',coordinates:[[ccw1],[ccw2]]}}]};
 const result=c.rewindForD3(source);
 for(const polygon of result.features[0].geometry.coordinates){
  const ring=polygon[0];let a=0;
  for(let i=0;i<ring.length;i++){const p=ring[i],q=ring[(i+1)%ring.length];a+=p[0]*q[1]-q[0]*p[1];}
  assert.ok(a<0);
 }
});

test('state legislative district codes preserve compact Census alphanumeric identifiers',()=>{
 const c=setup();
 assert.equal(c.districtCode({GEOID:'0200A',BASENAME:'A'},'stateSenate'),'A');
 assert.equal(c.districtCode({GEOID:'50ADD',BASENAME:'Addison'},'stateSenate'),'ADD');
 assert.equal(c.districtCode({GEOID:'50A-1',BASENAME:'Addison-1'},'stateHouse'),'A-1');
 assert.equal(c.districtCode({GEOID:'2401A',BASENAME:'1A'},'stateHouse'),'1A');
 assert.equal(c.districtCode({GEOID:'09ZZZ',BASENAME:'State Senate Districts not defined'},'stateSenate'),null);
 assert.deepEqual(Array.from(c.districtAliases({GEOID:'50ADD',BASENAME:'Addison'},'stateSenate')),['ADD','Addison','ADDISON']);
 assert.ok(c.districtAliases({GEOID:'33001',BASENAME:'Belknap 01'},'stateHouse').includes('BELKNAP_1'));
 assert.ok(c.districtAliases({GEOID:'0200A',BASENAME:'A'},'stateSenate').includes('A'));
});

test('D.C. delegate district remains distinct from state at-large district code',()=>{
 const c=setup();
 assert.equal(c.districtCode({GEOID:'1198'},'house'),'98');
 assert.equal(c.districtDisplayName('house','98'),'At-large delegate');
 assert.equal(c.districtDisplayName('house','00'),'At-large');
});
test('nonexistent State House or Senate chambers display an accurate empty-state message',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/data\.features\.length===0&&state/);
 assert.doesNotMatch(js,/!Array\.isArray\(data\.features\)\|\|!data\.features\.length/);
});

test('single at-large House district is shown in a restrained centered viewport',()=>{
 const c=setup();
 const one=c.districtViewport(1300,600,1);
 const many=c.districtViewport(1300,600,10);
 assert.ok(one[0][0]>many[0][0],'single district has more horizontal margin than many districts');
 assert.ok(one[0][1]>many[0][1],'single district has more vertical margin than many districts');
 assert.ok(one[1][0]<many[1][0]&&one[1][1]<many[1][1]);
 assert.deepEqual(Array.from(c.districtViewport(1300,600,1)[0]),Array.from(one[0]));
 assert.equal(c.districtDisplayName('house','00'),'At-large');
 assert.equal(c.districtDisplayName('house','05'),'District 5');
 assert.equal(c.districtDisplayName('stateSenate','005'),'District 5');
});
test('at-large states auto-select their sole district with an explicit geographic explanation',()=>{
 const script=read('assets/js/congressional-map.js');
 assert.match(script,/districtViewport\(/);
 assert.match(script,/features\.length===1/);
 assert.match(script,/The entire state is one congressional district/);
 assert.match(script,/selectFeature\(features\[0\]\)/);
 assert.match(script,/atlasDistrictLabel/);
});
test('congressional atlas is a distinct interactive map-only page',()=>{
 const html=read('congressional.html'),home=read('index.html'),js=read('assets/js/congressional-map.js');
 assert.match(html,/assets\/js\/congressional-map\.js/);
 assert.match(html,/assets\/css\/congressional-map\.css/);
 for(const id of ['districtMap','congressState','districtSelection','districtSearch','districtFind','congressBack','districtMapLabel'])
  assert.match(html,new RegExp('id="'+id+'"'));
 for(const name of ['house','stateSenate','stateHouse','senate','governor','president'])
  assert.match(html,new RegExp('data-atlas-layer="'+name+'"'));
 assert.match(home,/href="congressional\.html"/);
 assert.match(js,/POLITICS_CONGRESSIONAL_ATLAS/);
 assert.match(js,/congressional-atlas:selection/);
 assert.match(js,/model\.rewindForD3\(/,'map must normalize Census geometry before rendering');
 assert.match(js,/geoAlbersUsa/);
 assert.match(js,/zoom\(/);
 assert.doesNotMatch(html,/assets\/js\/map\.js|assets\/js\/congressional\.js/);
 assert.doesNotMatch(js,/POLITICS_NCSL|GOVERNORS_2026/);
});
test('county atlas source, colors and effects remain independent',()=>{
 const html=read('index.html'),css=read('assets/css/politics.css');
 assert.match(html,/assets\/js\/map\.js/);
 assert.match(html,/assets\/js\/geo-colors\.js/);
 assert.match(css,/statePerimeterOrbit 7\.4s/);
 assert.match(css,/countyInteriorPulse 3\.2s/);
});

test('state executive roster has all fifty verified NGA governor names with clear date',()=>{
 const ctx={window:{}};vm.runInNewContext(read('assets/js/governors.js'),ctx);
 const d=ctx.window.GOVERNORS_2026;
 assert.equal(Object.keys(d.states).length,50);
 assert.equal(d.states.CA,'Gavin Newsom');
 assert.equal(d.states.VA,'Abigail Spanberger');
 assert.equal(d.states.NJ,'Mikie Sherrill');
 assert.equal(d.asOf,'2026-11-01');
 assert.match(read('congressional.html'),/assets\/js\/governors\.js/);
 assert.match(read('assets/js/congressional.js'),/GOVERNORS_2026/);
});


test('state legislative district fills use latest actual election result before current-incumbent fallback',()=>{
 const html=read('congressional.html'),js=read('assets/js/congressional-map.js');
 assert.match(html,/assets\/js\/state-legislative-results\.js/);
 assert.ok(html.indexOf('assets/js/state-legislative-results.js')<html.indexOf('assets/js/congressional-map.js'));
 assert.match(js,/POLITICS_STATE_LEGISLATIVE_RESULTS/);
 assert.match(js,/stateLegResults\.resolve/);
 assert.match(js,/await stateLegResults\.loadState/);
 assert.match(js,/stateLegElectionResult/);
});

test('U.S. Senate state drilldown exposes both seat classes and routes counties through the selected seat',()=>{
 const html=read('congressional.html'),js=read('assets/js/congressional-map.js');
 assert.match(html,/id="senateSeatTabs"/);
 assert.match(js,/function senateSeatRace/);
 assert.match(js,/function senateStateParty/);
 assert.match(js,/function chooseSenateSeat/);
 assert.match(js,/senateSeatClass/);
 assert.match(js,/schedule\?\.senateSeats/);
 assert.match(js,/layer==='senate'\?selectedSenateRace/);
});

test('statewide elected offices drill into county election results instead of painting one whole state',()=>{
 const js=read('assets/js/congressional-map.js');
 const html=read('congressional.html');
 assert.match(js,/senate:\{title:'U\.S\. Senate',type:'countyElection'/);
 assert.match(js,/governor:\{title:'Governors',type:'countyElection'/);
 assert.match(js,/president:\{title:'President',type:'countyElection'/);
 assert.match(js,/US_ATLAS\.objects\.counties/);
 assert.match(js,/function countyElectionMap/);
 assert.match(js,/countyElectionResult/);
 assert.match(js,/scope:'county'/);
 assert.match(html,/assets\/data\/elections\/us-election-history\.js/);
 assert.match(html,/assets\/data\/elections\/ca-statewide\.js/);
});

test('statewide county maps use election winners while current officeholders remain separate context',()=>{
 const js=read('assets/js/congressional-map.js');
 const political=read('assets/js/congressional-political.js');
 assert.match(js,/data-election-party/);
 assert.match(js,/county winner/i);
 assert.match(js,/US_ELECTION_2026/);
 assert.match(political,/Election result/);
 assert.match(political,/Current U\.S\. senators — 119th Congress/);
});

test('California statewide election cache distinguishes certified historical results from live 2026 canvass',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('assets/data/elections/ca-statewide.js'),ctx);
 vm.runInNewContext(read('assets/data/elections/ca-governor-2026.js'),ctx);
 const ca=ctx.window.STATEWIDE_ELECTION_RESULTS.states.CA;
 const governor=ctx.window.CA_GOVERNOR_2026_RESULTS;
 assert.equal(ca.president.electionDate,'2024-11-05');
 assert.equal(ca.president.status,'certified');
 assert.equal(ca.senate.electionDate,'2024-11-05');
 assert.equal(ca.senate.status,'certified');
 assert.equal(governor.electionDate,'2026-11-03');
 assert.ok(['pending','unofficial','certified'].includes(governor.status));
 assert.equal(Object.keys(ca.president.counties).length,58);
 assert.equal(Object.keys(ca.senate.counties).length,58);
 assert.ok([0,58].includes(Object.keys(governor.counties).length));
 assert.equal(ca.president.counties['06019'].party,'republican');
 assert.equal(ca.senate.counties['06019'].party,'republican');
});

test('statewide election map labels the election and county-result source instead of state geography',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/County results/);
 assert.match(js,/electionDate/);
 assert.match(js,/certified/i);
 assert.match(js,/unofficial/i);
 assert.match(js,/sourceUrl/);
});


test('statewide county-result layers use an election-result legend instead of a vacancy legend',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/Democratic county winner/);
 assert.match(js,/Republican county winner/);
 assert.doesNotMatch(js,/state==='AK'\?'House district':'county'/);
 assert.match(js,/county election winner color key/);
 assert.match(js,/Result unavailable/);
 assert.match(js,/function updateLegend/);
});


test('Alaska State Senate preserves letter districts A through T',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('assets/js/congressional-model.js'),ctx);
 vm.runInNewContext(read('assets/js/congressional-political-model.js'),ctx);
 const geo=JSON.parse(read('assets/data/congressional/stateSenate/02.geojson'));
 const model=ctx.window.CONGRESSIONAL_MODEL;
 const political=ctx.window.CONGRESSIONAL_POLITICAL_MODEL;
 const codes=new Set(geo.features.map(f=>model.districtCode(f.properties,'stateSenate')));
 assert.equal(codes.size,20);
 assert.ok(codes.has('A')&&codes.has('T'));
 assert.equal(model.districtDisplayName('stateSenate','A'),'District A');
 assert.equal(political.districtMarker('stateSenate','A'),'A');
});

test('Alaska letter districts join to current senator roster instead of coercing to zero',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('assets/js/congressional-political-model.js'),ctx);
 const model=ctx.window.CONGRESSIONAL_POLITICAL_MODEL;
 const snapshot={people:[
  {name:'Bert Stedman',party:'Republican',role:'Senator',district:'A'},
  {name:'Jesse Kiehl',party:'Democratic',role:'Senator',district:'B'}
 ]};
 assert.equal(model.stateMembers(snapshot,'stateSenate','A')[0].name,'Bert Stedman');
 assert.equal(model.stateDistrictParty(snapshot,'stateSenate','A'),'republican');
 assert.equal(model.stateDistrictParty(snapshot,'stateSenate','B'),'democratic');
});

test('Alaska legislative districts use an Alaska-centered projection instead of generic Mercator',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/function alaskaProjection/);
 assert.match(js,/state==='AK'\?alaskaProjection/);
 assert.match(js,/geoConicEqualArea/);
});

test('Alaska statewide election layers never substitute State House districts for county-equivalent results',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.doesNotMatch(js,/function alaskaStatewideElectionMap/);
 assert.doesNotMatch(js,/stateHouse\/02\.geojson[^\n]*election/);
 assert.match(js,/Alaska borough\/census-area results are not available/i);
 assert.match(js,/house district/i);
 assert.match(js,/unit\?\.kind/);
});


test('Alaska election-result joins normalize zero-padded House district IDs',()=>{
 const c=setup();
 assert.equal(c.electionDistrictKey('001'),'1');
 assert.equal(c.electionDistrictKey('010'),'10');
 assert.equal(c.electionDistrictKey('040'),'40');
 assert.equal(c.electionDistrictKey('A'),'A');
});


test('national statewide maps use schedule-aware election fallback instead of current officeholder control',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/function nationalStateParty/);
 assert.match(js,/US_PRESIDENT_2024_STATE_WINNERS/);
 assert.match(js,/POLITICS_ELECTION_SCHEDULE/);
 assert.match(js,/scheduledResultYears/);
 assert.match(js,/electionFor\(which,stateCode\)/);
 assert.doesNotMatch(js,/partyResolver\(\{layer:which,state:stateCode,scope:'state'/);
});

test('national statewide legends describe most recent outcomes and keep local winner legend',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/Democratic 2024 state winner/);
 assert.match(js,/Republican 2024 state winner/);
 assert.match(js,/Most recent .* election result color key/);
 assert.match(js,/Democratic winner/);
 assert.match(js,/Republican winner/);
 assert.match(js,/Pending \/ uncalled/);
 assert.doesNotMatch(js,/No 2026 race \/ unavailable/);
 assert.match(js,/Result unavailable/);
 assert.match(js,/Democratic county winner/);
});

test('historical election cache provides nationwide county fallbacks for president governor and senate',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('assets/data/elections/us-election-history.js'),ctx);
 const d=ctx.window.POLITICS_ELECTION_RESULTS;
 assert.equal(Object.keys(d.president[2024]).length,51);
 assert.equal(Object.keys(d.governor[2023]).length,3);
 assert.equal(Object.keys(d.governor[2025]).length,2);
 assert.ok(Object.keys(d.governor[2024]).length>=9);
 assert.ok(Object.keys(d.senate[2022]).length>=30);
 assert.ok(Object.keys(d.senate[2024]).length>=30);
 assert.equal(Object.keys(d.president[2024].CA.units).length,58);
 assert.equal(Object.keys(d.governor[2023].LA.units).length,64);
 assert.equal(d.president[2024].AK.units&&Object.keys(d.president[2024].AK.units).length,0);
});

test('certified 2024 presidential state winner cache covers fifty states and DC',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('assets/data/elections/us-president-2024.js'),ctx);
 const data=ctx.window.US_PRESIDENT_2024_STATE_WINNERS;
 assert.equal(Object.keys(data.states).length,51);
 assert.equal(data.states.CA,'democratic');
 assert.equal(data.states.TX,'republican');
 assert.equal(data.states.ME,'democratic');
 assert.equal(data.states.NE,'republican');
 assert.equal(data.states.DC,'democratic');
 assert.equal(data.status,'certified');
 assert.equal(data.electionDate,'2024-11-05');
});

test('national map labels distinguish incoming 120th Congress results from current-term records',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/Incoming 120th Congress/);
 assert.match(js,/U\.S\. Senate seats · latest completed election for each seat class/);
 assert.match(js,/Most recent governor election by state/);
 assert.match(js,/2024 presidential statewide winner/);
 assert.doesNotMatch(js,/Select a state to drill into election results/);
});


test('national House map clips congressional water geometry to the U.S. land outline using the same Albers projection as us-atlas',()=>{
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/objects\.nation/,'national land outline must come from the bundled us-atlas topology');
 assert.match(js,/scale\(1300\)\.translate\(\[487\.5,305\]\)/,'district geometry must use the same projection as counties-albers-10m');
 assert.match(js,/atlasNationalLandClip/,'national House districts must be clipped to the U.S. land outline');
 assert.match(js,/attr\('clip-path','url\(#'\+clipId\+'\)'\)/,'district group must reference the national land clip');
 assert.match(js,/atlasNationalLandOutline/,'a clean national shoreline must be drawn over district fills');
});

test('Congressional Atlas election legend is a vertical side column and does not cover Alaska',()=>{
 const css=read('assets/css/congressional-map.css');
 const block=css.match(/(?:^|\n)\.atlasPartyLegend\{[^}]*\}/s);
 assert.ok(block,'atlas party legend style must exist');
 assert.match(block[0],/right:\s*14px/);
 assert.match(block[0],/top:\s*18px/);
 assert.match(block[0],/flex-direction:\s*column/);
 assert.match(block[0],/align-items:\s*flex-start/);
 assert.doesNotMatch(block[0],/left:\s*14px/,'legend should no longer sit over Alaska on the lower left');
 assert.doesNotMatch(block[0],/bottom:\s*41px/,'legend should no longer be a bottom horizontal strip');
});


test('Congressional Atlas removes the bottom interaction hint from every map view',()=>{
 const html=read('congressional.html');
 const js=read('assets/js/congressional-map.js');
 assert.doesNotMatch(html,/id="atlasHint"/);
 assert.doesNotMatch(js,/atlasHint/);
 assert.doesNotMatch(html,/Select a state · Scroll to zoom · Drag to move/);
 assert.doesNotMatch(js,/Scroll to zoom · Drag to move/);
});

test('national State Senate and State House instructions live in a reserved strip above the map, not the map overlay status',()=>{
 const html=read('congressional.html');
 const js=read('assets/js/congressional-map.js');
 const css=read('assets/css/congressional-map.css');
 assert.match(html,/id="atlasInstruction"[^>]*hidden/);
 assert.match(js,/function updateAtlasInstruction\(\)/);
 assert.match(js,/Choose a state to view its state senate districts\./);
 assert.match(js,/Choose a state to view its state house \/ assembly districts\./);
 assert.doesNotMatch(js,/status\('Choose a state to view its '/);
 assert.match(css,/\.atlasViewport\.hasInstruction #districtMap\s*\{[^}]*margin-top:\s*48px[^}]*height:\s*calc\(100% - 48px\)/s);
 assert.match(css,/\.atlasInstruction\s*\{[^}]*top:\s*0[^}]*height:\s*48px/s);
});

test('national State Senate and State House load individual district geometries and election records',async()=>{
 const js=read('assets/js/congressional-map.js');
 assert.doesNotMatch(js,/if\(!state&&layer!=='house'\)/);
 assert.match(js,/nationalLegislativeBoundaries\(layer,/);
 assert.match(js,/if\(isState\)return 'unknown';/);
 const source=js.slice(js.indexOf('async function nationalLegislativeBoundaries('),js.indexOf('async function refresh()'));
 const states=[{abbr:'CA',fips:'06'},{abbr:'TX',fips:'48'},{abbr:'NE',fips:'31'},{abbr:'DC',fips:'11'}];
 const loaded=[];
 const ctx={states,model:setup(),boundaryAsset:(fips,layer)=>layer+'/'+fips,
  geojson:async url=>{
   const fips=url.split('/')[1];
   if(fips==='48')throw Error('missing');
   return {features:[{properties:{STATE:fips,GEOID:fips+'001'},geometry:{coordinates:[1]}}]};
  },loadStateLegislativeElection:async code=>{loaded.push(code);}};
 const run=vm.runInNewContext(source+'\nnationalLegislativeBoundaries',ctx);
 const progress=[];
 const lower=await run('stateHouse',(partial,finished,total)=>progress.push({count:partial.features.length,finished,total}));
 assert.equal(progress.length,2);
 assert.equal(progress[0].finished,1);
 assert.equal(progress.at(-1).finished,2);
 assert.deepEqual(Array.from(lower.features,f=>f.properties.GEOID),['06001']);
 assert.deepEqual(Array.from(lower.missingStates),['TX']);
 assert.deepEqual(loaded.sort(),['CA','TX']);
 loaded.length=0;
 const upper=await run('stateSenate');
 assert.deepEqual(Array.from(upper.features,f=>f.properties.GEOID).sort(),['06001','31001']);
 assert.deepEqual(Array.from(upper.missingStates),['TX']);
 assert.deepEqual(loaded.sort(),['CA','NE','TX']);
});

test('each of the six Atlas maps is a separate page with an immutable map type and its own SVG',()=>{
 const pages={house:'congressional.html',stateSenate:'congressional-state-senate.html',stateHouse:'congressional-state-house.html',senate:'congressional-us-senate.html',governor:'congressional-governors.html',president:'congressional-president.html'};
 for(const [layer,path] of Object.entries(pages)){
  const html=read(path);
  assert.ok(html.includes('data-atlas-map="'+layer+'"'),path);
  assert.equal([...html.matchAll(/<svg id="districtMap"/g)].length,1,path);
  assert.ok(html.includes('data-atlas-layer="'+layer+'" aria-pressed="true"'),path);
 }
 const js=read('assets/js/congressional-map.js');
 assert.match(js,/const layer=Object.hasOwn\(MAP_PAGES/);
 assert.match(js,/location.assign\(MAP_PAGES\[value\]\)/);
 assert.doesNotMatch(js,/layer=value/);
});
