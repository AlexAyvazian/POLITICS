import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
function load(){
 const w={};
 vm.runInNewContext(read('assets/js/congressional-political-model.js'),{window:w});
 vm.runInNewContext(read('assets/js/verified-vacancies.js'),{window:w});
 return {model:w.CONGRESSIONAL_POLITICAL_MODEL,vacancies:w.POLITICS_VERIFIED_VACANCIES};
}
test('current official vacancy records are distinct from unknown seats',()=>{
 const {model,vacancies}=load();
 assert.ok(vacancies.asOf&&vacancies.reviewBy&&Array.isArray(vacancies.records));
 for(const record of vacancies.records){
  const evidence=model.verifiedVacancy(vacancies,record,vacancies.asOf);
  assert.equal(evidence.status,'vacant');
  assert.ok(evidence.sourceUrl.startsWith('https://'));
  assert.equal(model.districtPartyWithVacancies('unknown',evidence),'vacant');
 }
 assert.equal(model.verifiedVacancy(vacancies,{layer:'stateHouse',state:'CA',district:'999'},vacancies.asOf),null);
 assert.equal(model.districtPartyWithVacancies('unknown',null),'unknown');
});
test('vacancy records never override a verified incumbent or apply outside their evidence window',()=>{
 const {model}=load();
 const selection={layer:'house',state:'TX',district:'23'};
 const vacancies={asOf:'2026-12-29',reviewBy:'2027-01-05',records:[{...selection,status:'vacant',sourceUrl:'https://clerk.house.gov/Members/ViewVacancies'}]};
 const evidence=model.verifiedVacancy(vacancies,selection,'2026-12-30');
 assert.equal(evidence.status,'vacant');
 assert.equal(model.districtPartyWithVacancies('republican',evidence),'republican');
 assert.equal(model.verifiedVacancy(vacancies,selection,'2026-12-28'),null);
 assert.equal(model.verifiedVacancy(vacancies,selection,'2027-01-06'),null);
});
test('confirmed vacancies are rendered in icy white and displayed as vacant',()=>{
 const css=read('assets/css/congressional-map.css');
 const html=read('congressional-state-house.html');
 const js=read('assets/js/congressional-political.js');
 assert.match(css,/#districtMap \.atlasFeature\[data-party="vacant"\]\{fill:#e9faff/);
 assert.match(html,/Vacant <\/span>|Vacant<\/span>/);
 assert.match(html,/assets\/js\/verified-vacancies\.js/);
 assert.match(js,/verifiedVacancy\(/);
 assert.match(js,/Verified vacancy|Vacant — no current officeholder/);
});
