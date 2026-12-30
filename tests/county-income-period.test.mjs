import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const code=read('assets/js/map.js');
const context=vm.createContext({esc:String,metricGrid:v=>JSON.stringify(v)});
vm.runInContext(code.slice(code.indexOf('function renderBlsLaborMarket('),code.indexOf('function renderFredEconomicContext(')),context);
const run=(name,...args)=>context[name](...args);
test('BLS shows the selected county observation period, not the nationwide newest batch',()=>{
 const bls={latestPeriod:'2026-11',counties:{'06019':{period:'2026-10',unemploymentRatePct:7.3,employed:440342,laborForce:475058,unemployed:34716}}};
 const html=run('renderBlsLaborMarket',{bls},false,'06019');
 assert.match(html,/2026-10/);
 assert.doesNotMatch(html,/2026-11|latest month/);
});
test('BEA renders official county and direct state values, without averaging or assigning combined areas',()=>{
 const bea={year:2025,states:{'06':{perCapitaPersonalIncome:90957}},counties:{'06019':{perCapitaPersonalIncome:59623},'51999':{perCapitaPersonalIncome:12345}}};
 assert.match(run('renderBeaIncome',{bea},false,'06019'),/59623/);
 assert.match(run('renderBeaIncome',{bea},true,'06'),/90957/);
 const missing=run('renderBeaIncome',{bea},false,'51600');
 assert.doesNotMatch(missing,/12345|90957/);
 assert.match(missing,/No (?:stored|published)/);
});
test('bulk BEA dataset is genuinely published and loaded as the preferred keyless source',()=>{
 const snapshot=JSON.parse(read('assets/data/county/bea-personal-income.json'));
 assert.ok(snapshot.year>=2025);
 assert.equal(snapshot.stateCount,51);
 assert.equal(snapshot.count,Object.keys(snapshot.counties).length);
 assert.ok(snapshot.count>=3000);
 assert.ok(snapshot.counties['06019'].perCapitaPersonalIncome>0);
 assert.match(read('assets/js/county-cache.js'),/fetchLocal\('assets\/data\/county\/bea-personal-income\.json'\)/);
});
