import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Federal Spending is a split-screen map and agency workspace',()=>{
 const html=read('federal-spending.html');
 assert.match(html,/data-view="federal-spending"/);
 assert.match(html,/class="federalSpendingSplit"/);
 assert.match(html,/id="federalMapSvg"/);
 assert.match(html,/id="agencyDirectory"/);
 assert.match(html,/id="agencySearch"/);
 assert.match(html,/id="agencyModal"/);
 assert.match(html,/assets\/vendor\/us-atlas-counties-albers-10m\.js/);
 assert.match(html,/assets\/js\/states\.js/);
});

test('Federal Spending is hard-bounded to FY2024 and later',()=>{
 const js=read('assets/js/federal-spending.js');
 const gateway=read('workers/politics-gateway.mjs');
 assert.match(js,/MIN_FISCAL_YEAR\s*=\s*2024/);
 assert.match(gateway,/startDate='2023-10-01'/);
 assert.match(gateway,/USAspending fiscal year must be 2024–2027 or all/);
 assert.doesNotMatch(gateway,/startDate=['"]20(?:0\d|1\d|2[0-2])-/);
});

test('agency directory uses USAspending data and GSA federal logos',()=>{
 const js=read('assets/js/federal-spending.js');
 assert.match(js,/api\.usaspending\.gov/);
 assert.match(js,/spending_by_category\/awarding_agency/);
 assert.match(js,/spending_by_category\/awarding_subagency/);
 assert.match(js,/raw\.githubusercontent\.com\/GSA\/logo\/master/);
 assert.match(js,/logoCandidates/);
});

test('map supports national to state to county drill-down and spending filters',()=>{
 const js=read('assets/js/federal-spending.js');
 for(const token of ['renderUS','renderState','selectState','selectCounty','awardType','fiscalYear']){
  assert.ok(js.includes(token),'missing '+token);
 }
 const css=read('assets/css/federal-spending.css');
 assert.match(css,/grid-template-columns:\s*minmax\(0,\s*1\.6fr\)\s+minmax\(320px,\s*1fr\)/);
 assert.match(css,/\.agencyDirectoryPane[^}]*overflow:\s*hidden/s);
 assert.match(css,/\.agencyDirectoryList[^}]*overflow-y:\s*auto/s);
});

test('state palette is independent from County Atlas palette',()=>{
 const js=read('assets/js/federal-spending.js');
 assert.match(js,/FEDERAL_STATE_PALETTE/);
 assert.doesNotMatch(js,/window\.GEO_COLORS/);
 assert.match(js,/HI:\s*'blue1'/);
 assert.match(js,/CA:\s*'blue6'/);
 assert.match(js,/UT:\s*'nude3'/);
});


test('Federal Spending browser calls the official USAspending API directly',()=>{
 const js=read('assets/js/federal-spending.js');
 assert.match(js,/fetch\(endpoint,/);
 assert.match(js,/USA_SPENDING_GEOGRAPHY_ENDPOINT/);
 assert.doesNotMatch(js,/crimson-mud-d254\.alxayvazian\.workers\.dev/);
});
