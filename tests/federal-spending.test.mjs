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


test('live Federal Spending page uses the tested data script',()=>{
 const html=read('federal-spending.html');
 assert.match(html,/assets\/js\/federal-spending\.js/);
 assert.doesNotMatch(html,/federal-spending-muted\.js/);
});

test('agency detail modal loads real recipients, award counts, awards, and geography',()=>{
 const js=read('assets/js/federal-spending.js');
 for(const endpoint of [
  'spending_by_category/recipient/',
  'spending_by_award_count/',
  'spending_by_award/',
  'spending_by_geography/'
 ]) assert.ok(js.includes(endpoint),'missing '+endpoint);
 for(const token of ['loadAgencyDetails','renderAgencyDetails','topRecipients','largestAwards','topStates','awardCounts']){
  assert.ok(js.includes(token),'missing '+token);
 }
});

test('county selection loads real county agencies, recipients, award counts, and awards',()=>{
 const js=read('assets/js/federal-spending.js');
 for(const token of ['openLocationModal','loadLocationDetails','topAgencies','topRecipients','largestAwards','awardCounts']){
  assert.ok(js.includes(token),'missing '+token);
 }
 assert.match(js,/place_of_performance_locations/);
 assert.match(js,/county:\s*fips\.slice\(2\)/);
});

test('mixed award search queries are split by award-type group before merging',()=>{
 const js=read('assets/js/federal-spending.js');
 assert.match(js,/AWARD_SEARCH_GROUPS/);
 assert.match(js,/Promise\.all\(groups\.map/);
 assert.match(js,/Loan Value/);
 assert.match(js,/Award Amount/);
});


test('FY2024+ filters include USAspending modern F001-F010 award codes',()=>{
 const js=read('assets/js/federal-spending.js');
 for(const code of ['F001','F002','F003','F004','F005','F006','F007','F008','F009','F010']){
  assert.ok(js.includes('"'+code+'"')||js.includes("'"+code+"'"),'missing '+code);
 }
});


test('private companies and contractors are a first-class Federal Spending directory',()=>{
 const html=read('federal-spending.html');
 const js=read('assets/js/federal-spending.js');
 assert.match(html,/Private Companies & Contractors/);
 for(const token of ['contractorRows','loadPrivateContractors','renderContractorDirectory','openContractorModal']){
  assert.ok(js.includes(token),'missing '+token);
 }
 assert.match(js,/recipient_type_names:\s*\["category_business","sole_proprietorship"\]/);
 assert.match(js,/privateBusinessFilters/);
 assert.match(js,/PRIVATE_CONTRACT_AWARD_CODES/);
});

test('agency and county detail panels include dedicated private contractor data',()=>{
 const js=read('assets/js/federal-spending.js');
 for(const token of ['topPrivateContractors','loadTopPrivateContractors','Private companies & contractors']){
  assert.ok(js.includes(token),'missing '+token);
 }
 assert.match(js,/privateBusinessFilters\(extraFilters\)/);
});

test('contractor directory exposes company recipient identity and contract awards',()=>{
 const js=read('assets/js/federal-spending.js');
 assert.match(js,/recipient_id/);
 assert.match(js,/uei/);
 assert.match(js,/loadContractorAwards/);
 assert.match(js,/Largest contract awards/);
});


test('Federal Spending intelligence adds the six requested expansion areas',()=>{
 const html=read('federal-spending.html');
 const js=read('assets/js/federal-spending-intelligence.js');
 for(const label of ['National Overview','What Government Buys','Procurement & Competition','Recipient Directory','SAM.gov Opportunities']){
  assert.ok(html.includes(label),'missing '+label);
 }
 for(const token of ['TREASURY_MTS_URL','spending_over_time','spending_by_category/naics/','spending_by_category/psc/','extent_competed_type_codes','RECIPIENT_TYPES','sam-opportunities']){
  assert.ok(js.includes(token),'missing '+token);
 }
});

test('Treasury outlays remain distinct from USAspending award obligations and outlays',()=>{
 const html=read('federal-spending.html');
 assert.match(html,/id="nationalTreasuryOutlays"/);
 assert.match(html,/id="nationalAwardObligations"/);
 assert.match(html,/id="nationalAwardOutlays"/);
 assert.match(html,/id="nationalAwardCount"/);
 const js=read('assets/js/federal-spending-intelligence.js');
 assert.match(js,/current_month_gross_outly_amt/);
 assert.match(js,/classification_desc==='Year-to-Date'/);
});

test('recipient directory supports named recipient classes and server-side search',()=>{
 const js=read('assets/js/federal-spending-intelligence.js');
 for(const value of ['business','nonprofit','higher_education','regional_and_state_government','local_government','indian_native_american_tribal_government','authorities_and_commissions','hospital','individuals']){
  assert.ok(js.includes(value),'missing recipient type '+value);
 }
 assert.match(js,/recipient_search_text/);
 assert.match(js,/loadRecipientDirectory/);
});

test('procurement intelligence includes competition groupings and SAM opportunity context',()=>{
 const js=read('assets/js/federal-spending-intelligence.js');
 for(const label of ['Competitive','Noncompetitive','Not available for competition']){
  assert.ok(js.includes(label),'missing competition group '+label);
 }
 assert.match(js,/PRIVATE_CONTRACT_AWARD_CODES/);
 assert.match(js,/loadSamOpportunities/);
});

test('gateway exposes a sanitized SAM opportunities endpoint',()=>{
 const worker=read('workers/politics-gateway.mjs');
 assert.match(worker,/\/api\/sam-opportunities/);
 assert.match(worker,/index:'opp'/);
 assert.match(worker,/application\/hal\+json/);
 assert.match(worker,/noticeId/);
});


test('missing USAspending award outlays are not presented as zero',()=>{
 const js=read('assets/js/federal-spending-intelligence.js');
 assert.match(js,/outlayValues/);
 assert.match(js,/outlayValues\.length\?money\(outlays\):'Unavailable'/);
});

test('private contractor cards and modal request cached company logos instead of initials only',()=>{
 const html=read('federal-spending.html');
 const js=read('assets/js/federal-spending.js');
 assert.match(html,/assets\/js\/company-logo\.js/);
 assert.match(html,/assets\/css\/company-logo\.css/);
 assert.match(js,/CompanyLogos\.attach/);
 assert.match(js,/contractorLogoImg/);
});


test('shared company-logo loader keeps pending images observable until lazy resolution starts',()=>{
 const js=read('assets/js/company-logo.js');
 const css=read('assets/css/company-logo.css');
 assert.match(js,/img\.hidden=false/,'attach must unhide the image before IntersectionObserver observes it');
 assert.match(js,/companyLogoPending/,'pending state must use visibility rather than display:none');
 assert.match(css,/\.companyLogoPending\s*\{[^}]*visibility:\s*hidden/s);
 assert.match(css,/\.agencyLogoWrap\s*>\s*\.companyLogoImg[^}]*grid-area:\s*1\s*\/\s*1/s,'contractor fallback and logo must overlap in the same logo slot');
});
