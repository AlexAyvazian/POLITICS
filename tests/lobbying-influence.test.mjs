import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {matchesClientSearch} from '../assets/js/lobbying-search.js';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pages=[
 'index.html','congressional.html','records.html','federal-spending.html',
 'lobbying-influence.html','foreign-influence.html','foreign-agents.html','issues.html'
];

test('Lobbying Influence is a top-level POLITICS destination in the unified shell',()=>{
 assert.ok(existsSync(new URL('../lobbying-influence.html',import.meta.url)));
 for(const page of pages){
  const html=read(page);
  const nav=html.match(/<nav class="unifiedTabs"[\s\S]*?<\/nav>/)?.[0]||'';
  assert.match(nav,/href="lobbying-influence\.html"/,page+' should link Lobbying Influence');
 }
 const page=read('lobbying-influence.html');
 assert.match(page,/href="lobbying-influence\.html" aria-current="page">Lobbying Influence<\/a>/);
 assert.equal((page.match(/aria-current="page"/g)||[]).length,1);
});

test('Lobbying Influence landing page exposes exactly four requested entry categories',()=>{
 const html=read('lobbying-influence.html');
 assert.match(html,/<h1>Lobbying Influence<\/h1>/);
 const categories=[
  ['foreign-governments','Foreign Governments'],
  ['corporations','Corporations'],
  ['state-local-governments','U.S. State &amp; Local Governments'],
  ['special-interest-groups','Special Interest Groups']
 ];
 for(const [slug,label] of categories){
  assert.match(html,new RegExp('data-lobbying-category="'+slug+'"'));
  assert.ok(html.includes(label),label+' should appear on the landing page');
 }
 assert.equal((html.match(/data-lobbying-category=/g)||[]).length,4);
});

test('Lobbying Influence landing page uses the shared outer shell and a responsive four-option grid',()=>{
 const html=read('lobbying-influence.html');
 const css=read('assets/css/lobbying-influence.css');
 assert.match(html,/assets\/css\/unified-nav\.css/);
 assert.match(html,/class="unifiedTopNav"/);
 assert.match(html,/class="lobbyingLanding"/);
 assert.match(html,/class="lobbyingChoiceGrid"/);
 assert.match(css,/\.lobbyingChoiceGrid\s*\{[^}]*grid-template-columns:\s*repeat\(2,minmax\(0,1fr\)\)/s);
 assert.match(css,/@media\(max-width:760px\)[\s\S]*\.lobbyingChoiceGrid\s*\{[^}]*grid-template-columns:1fr/s);
});


test('Lobbying Influence category buttons show the uploaded artwork directly without covering it with card copy',()=>{
 const html=read('lobbying-influence.html');
 const css=read('assets/css/lobbying-influence.css');
 const expected=[
  ['foreign-governments','BUTTON/e6551bb4-354c-4267-bcc8-3a654f7d911a.png'],
  ['corporations','BUTTON/5ad3d8f9-d805-4fc2-8cb7-a8614edc9c0f copy.png'],
  ['state-local-governments','BUTTON/2af8b45c-7f6e-4598-a2bd-564566d4892f.png'],
  ['special-interest-groups','BUTTON/725370ea-8900-4051-a09b-baf05e5d806b.png']
 ];
 for(const [slug,path] of expected){
  assert.ok(existsSync(new URL('../'+path,import.meta.url)),path+' must exist');
  assert.ok(html.includes('data-lobbying-category="'+slug+'"'),slug+' tile must exist');
  assert.ok(html.includes('src="'+path+'"'),path+' must render as an img');
 }
 assert.equal((html.match(/class="lobbyingChoiceArt"/g)||[]).length,4);
 assert.doesNotMatch(html,/lobbyingChoiceArrow|lobbyingChoiceIndex/);
 assert.doesNotMatch(html,/Companies lobbying directly|Foreign government lobbying and representation|States, cities, counties|Trade associations, advocacy organizations/);
 assert.match(css,/\.lobbyingChoiceArt\s*\{[^}]*width:100%[^}]*height:auto/s);
 assert.doesNotMatch(css,/background-image:url\("\.\.\/\.\.\/BUTTON\//);
});


test('Lobbying Influence artwork buttons are slightly smaller and labels are centered underneath',()=>{
 const css=read('assets/css/lobbying-influence.css');
 assert.match(css,/\.lobbyingChoiceGrid\s*\{[^}]*width:min\(1040px,100%\)[^}]*margin-inline:auto/s);
 assert.match(css,/\.lobbyingChoiceLabel\s*\{[^}]*text-align:center/s);
 assert.match(css,/\.lobbyingChoiceLabel\s*\{[^}]*font-size:clamp\(19px,1\.65vw,25px\)/s,'label size should remain unchanged');
});


test('Lobbying Influence category clicks are wired to the generated 2026 LDA client index',()=>{
 const html=read('lobbying-influence.html');
 const js=read('assets/js/lobbying-influence.js');
 for(const id of ['lobbyingDataPanel','lobbyingDataTitle','lobbyingDataMeta','lobbyingClientSearch','lobbyingClientList','lobbyingBack']){
  assert.match(html,new RegExp('id="'+id+'"'));
 }
 assert.match(html,/assets\/js\/lobbying-influence\.js/);
 assert.match(js,/assets\/data\/lobbying-influence\/2026\.json/);
 for(const category of ['foreign-governments','corporations','state-local-governments','special-interest-groups']){
  assert.ok(js.includes("'"+category+"'"),category+' must map to a data view');
 }
});


test('Lobbying Influence search resolves AIPAC to the official LDA client name',()=>{
 const aipac={
  name:'AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE',
  description:'',
  state:'',
  country:'',
  issues:[],
  registrants:['American Israel Public Affairs Committee']
 };
 assert.equal(matchesClientSearch(aipac,'AIPAC'),true);
 assert.equal(matchesClientSearch(aipac,'American Israel Public Affairs'),true);
 const other={...aipac,name:'American Jewish Committee',registrants:[]};
 assert.equal(matchesClientSearch(other,'AIPAC'),false);
});


test('Lobbying Influence client result cards open and close an inline detail view',()=>{
 const js=read('assets/js/lobbying-influence.js');
 const css=read('assets/css/lobbying-influence.css');
 assert.match(js,/data-client-index=/,'rendered client cards need a stable click target');
 assert.match(js,/aria-expanded=/,'client cards must expose expanded state');
 assert.match(js,/lobbyingClientDetails/,'client cards must render a detail section');
 assert.match(js,/list\.addEventListener\(['"]click['"]/,'client list must handle card clicks');
 assert.match(js,/keydown/,'client cards must also work from the keyboard');
 assert.match(css,/\.lobbyingClient\[role="button"\]/,'interactive client cards need button affordance');
 assert.match(css,/\.lobbyingClientDetails/,'expanded detail view must be styled');
});


test('Lobbying Influence opens a modal rather than expanding client cards inline',()=>{
 const html=read('lobbying-influence.html');
 const js=read('assets/js/lobbying-influence.js');
 const css=read('assets/css/lobbying-influence.css');
 for(const id of ['lobbyingClientModal','lobbyingModalBackdrop','lobbyingModalPanel','lobbyingModalClose','lobbyingModalTitle','lobbyingModalBody'])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(js,/openClientModal/);
 assert.match(js,/closeClientModal/);
 assert.match(js,/\/api\/lda\?/,'modal must request official live LDA filing details');
 assert.doesNotMatch(js,/lobbyingClientDetails/,'client cards must not contain inline expanded details');
 assert.match(css,/\.lobbyingClientModal/);
 assert.match(css,/\.lobbyingModalPanel/);
});

test('Lobbying Influence rich filing formatter preserves issue text, agencies and named lobbyists',async()=>{
 const {normalizeLdaFilings}=await import('../assets/js/lobbying-detail.js');
 const payload={data:{count:1,results:[{
  filing_uuid:'abc',filing_type_display:'2nd Quarter Report',filing_period_display:'2nd Quarter',
  filing_document_url:'https://lda.gov/filings/public/filing/abc/print/',
  income:null,expenses:'810990.00',dt_posted:'2026-07-14T10:27:03-04:00',
  registrant:{name:'American Israel Public Affairs Committee'},
  client:{name:'AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE'},
  lobbying_activities:[{
   general_issue_code:'FOR',general_issue_code_display:'Foreign Relations',
   description:'Issues related to U.S.-Israel relations and H.R. 8800.',
   government_entities:[{name:'SENATE'},{name:'HOUSE OF REPRESENTATIVES'}],
   lobbyists:[{lobbyist:{first_name:'Marvin',last_name:'Feuer'},covered_position:null,new:false},
              {lobbyist:{first_name:'Lillian',last_name:'Adelstein'},covered_position:'Legislative Correspondent',new:true}]
  }]
 }]}}
 const filings=normalizeLdaFilings(payload);
 assert.equal(filings.length,1);
 assert.equal(filings[0].amount,810990);
 assert.equal(filings[0].amountType,'expenses');
 assert.equal(filings[0].activities[0].description,'Issues related to U.S.-Israel relations and H.R. 8800.');
 assert.deepEqual(filings[0].activities[0].governmentEntities,['SENATE','HOUSE OF REPRESENTATIVES']);
 assert.equal(filings[0].activities[0].lobbyists[0].name,'Marvin Feuer');
 assert.equal(filings[0].activities[0].lobbyists[1].coveredPosition,'Legislative Correspondent');
 assert.equal(filings[0].activities[0].lobbyists[1].isNew,true);
});
