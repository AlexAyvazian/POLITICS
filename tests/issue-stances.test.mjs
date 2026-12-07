import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {filterCandidates,normalizeIssueSheet,safeImageUrl,normalizeDirectory,attachIssueProfiles} from '../assets/js/issue-stances-model.js';
import {handle} from '../workers/politics-gateway.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Issue Stances remains in the eight-section shared navigation',()=>{
 const pages=['index.html','congressional.html','records.html','federal-spending.html','lobbying-influence.html','foreign-influence.html','foreign-agents.html','issues.html'];
 for(const p of pages) {
  const html=read(p),nav=html.match(/<nav class="unifiedTabs"[\s\S]*?<\/nav>/)?.[0]||'';
  assert.match(nav,/href="issues\.html"/,p);
  assert.equal((nav.match(/<a /g)||[]).length,8,p);
  assert.equal((nav.match(/aria-current="page"/g)||[]).length,1,p);
 }
 assert.match(read('issues.html'),/href="issues\.html" aria-current="page"/);
});

test('Issue Stances uses the requested two hallway scopes and door labels',()=>{
 const html=read('issues.html'),js=read('assets/js/issue-stances.js'),updater=read('scripts/update_issue_hallways.py');
 assert.match(html,/>Current<br>Congresspeople<br>and Governors<\/span>/);
 assert.match(html,/All U\.S\. House &amp; Senate members from the 119th and 120th Congresses · All 50 governors/);
 assert.match(html,/>Future<br>Election<br>Candidates<\/span>/);
 assert.match(html,/2027 onward · President · U\.S\. House · U\.S\. Senate · Governor/);
 for(const office of ['Candidate for President','Candidate for U.S. House','Candidate for U.S. Senate','Candidate for Governor']){
  assert.ok(js.includes("'"+office+"'"),office);
 }
 assert.match(js,/person\.year>=2027/);
 assert.match(updater,/CONGRESSES\s*=\s*\{119:[^\n]+120:/);
 assert.match(updater,/FEC_OFFICES\s*=\s*\{[^\n]*"P": "President"/);
 assert.doesNotMatch(js,/Candidate for State (?:House|Senate)/);
});

test('Issue Stances daily refresh does not query the unseated 120th Congress API before January 3 2027',()=>{
 const updater=read('scripts/update_issue_hallways.py');
 assert.match(updater,/directory_congresses\s*=\s*\[119\]\s*if\s+today\s*<\s*date\(2027,\s*1,\s*3\)\s*else\s*\[119,\s*120\]/);
 assert.match(updater,/for number in directory_congresses:/);
});

test('Issue Stances lobby uses the requested American Eagle patriotic wallpaper and circular portal selectors',()=>{
 const css=read('assets/css/issue-stances.css');
 const lobbyImage='wallpaper/American-Eagle-Flag-Patriotic-4th-png-Graphics-113400236-1.jpeg';
 assert.ok(existsSync(new URL('../'+lobbyImage,import.meta.url)),'Lobby wallpaper asset must exist');
 assert.match(css,/American-Eagle-Flag-Patriotic-4th-png-Graphics-113400236-1\.jpeg/);
 assert.doesNotMatch(css,/23 - Capitol and Windswept American Flag\.png/);
 assert.match(css,/\.issueDoor\{[\s\S]*aspect-ratio:1[\s\S]*border-radius:50%/);
 assert.match(css,/@keyframes portalShimmer/);
 assert.match(css,/@keyframes portalGlow/);
 assert.match(css,/\.issueDoor span,\.issueDoor small\{[\s\S]*background:none!important/);
 assert.doesNotMatch(css,/border:\s*8px\s+ridge/);
 assert.doesNotMatch(css,/Capitol Hill\.jpeg/);
 assert.doesNotMatch(css,/linear-gradient\(#142030cf,#101722ec\)/);
});

test('Issue Stances uses the supplied portal artwork below the wings with wing-only starlight',()=>{
 const css=read('assets/css/issue-stances.css');
 assert.match(css,/\.issueDoor:first-child\{[^}]*background-image:url\("\.\.\/\.\.\/wallpaper\/issue-portal-1\.webp"\)/s);
 assert.match(css,/\.issueDoor:nth-child\(2\)\{[^}]*background-image:url\("\.\.\/\.\.\/wallpaper\/issue-portal-2\.webp"\)/s);
 assert.match(css,/\.issueDoor:first-child\{[^}]*left:clamp\(34px,6\.5vw,125px\);[^}]*bottom:/s);
 assert.match(css,/\.issueDoor:nth-child\(2\)\{[^}]*right:clamp\(34px,6\.5vw,125px\);[^}]*bottom:/s);
 assert.match(css,/\.issueDoor span\{[^}]*font:700 clamp\(14px,\.95vw,16px\)/s);
 assert.match(css,/\.issueDoor span\{[^}]*max-width:74%/s);
 assert.match(css,/\.issueLobby::before,\.issueLobby::after\{/);
 assert.match(css,/@keyframes wingSparkleA/);
 assert.match(css,/@keyframes wingSparkleB/);
 assert.match(css,/brightness\(2\.35\)/);
 assert.match(css,/brightness\(2\.45\)/);
 assert.match(css,/wingSparkleA 1\.55s/);
 assert.match(css,/wingSparkleB 1\.95s/);
 const portalStart=css.indexOf('.issueDoor{');
 const portalEnd=css.indexOf('.issueReturn',portalStart);
 assert.ok(portalStart>=0&&portalEnd>portalStart);
 assert.doesNotMatch(css.slice(portalStart,portalEnd),/conic-gradient/);
});

test('Issue Stances end window is a hard boundary with a detailed full solar system and no hallway light leak',()=>{
 const gallery=read('galiyaara/js/gallery.js');
 assert.match(gallery,/const END_BUFFER = 23;/);
 assert.doesNotMatch(gallery,/\+ 32;/);
 assert.match(gallery,/const wallpaperSpan = 6 - endZ;/);
 assert.match(gallery,/const panelWidth = Math\.min\(wallPanelWidth, nearEdge - endZ\);/);
 assert.match(gallery,/if \(panelWidth <= 0\) continue;/);
 assert.match(gallery,/function buildEndWindowSolarSystem\(/);
 for(const planet of ['Mercury','Venus','Earth','Mars','Jupiter','Saturn','Uranus','Neptune']){
  assert.ok(gallery.includes("name:'"+planet+"'"),planet);
 }
 assert.match(gallery,/function planetSurfaceTex\(/);
 assert.match(gallery,/Saturn ring/);
 assert.match(gallery,/planet\.rotation\.y/);
 assert.match(gallery,/pivot\.rotation\.y/);
 assert.doesNotMatch(gallery,/new THREE\.PointLight/,'solar view must not cast light onto the hallway floor');
 assert.match(gallery,/solarSystem\.group\.position\.set\(0, 3\.55, endZ - 16\)/);
});

test('Issue Stances contains only portrait identity and sourced issue-sheet content',()=>{
 const html=read('issues.html'),js=read('assets/js/issue-stances.js'),css=read('assets/css/issue-stances.css');
 assert.match(html,/class="unifiedTopNav"/);
 assert.match(html,/<canvas[^>]+id="stage"/);
 assert.doesNotMatch(html,/id="issueGallery"/);
 assert.match(html,/id="issueSheet"/);
 assert.match(html,/id="issueSearch"/);
 assert.match(html,/id="issueState"/);
 assert.match(js,/WALLPAPER_IMAGES/,'actual 3D corridor receives user wallpapers');
 assert.match(css,/#stage/);
 for(const forbidden of [/Quick Record/i,/Top donor sectors/i,/Fundraising summary/i,/Political score/i,/Leadership PAC/i]){
  assert.doesNotMatch(html,forbidden);
  assert.doesNotMatch(js,forbidden);
 }
});

test('real Voterist directory is normalized without assuming fields or fabricating portraits',()=>{
 const out=normalizeDirectory({total:2,candidates:[
  {slug:'example-one',name:'Example One',office:'State Senate',party:'Independent',state:'NY',photoUrl:'https://example.com/a.jpg'},
  {slug:'example-two',fullName:'Example Two',office:'Governor',party:'Democratic',state:'CA'}
 ]});
 assert.equal(out.length,2);
 assert.equal(out[0].name,'Example One');
 assert.equal(out[0].portrait,'https://example.com/a.jpg');
 assert.equal(out[1].name,'Example Two');
 assert.equal(out[1].portrait,null);
});

test('candidate slug explicitly supplies the state code when the directory omits it',()=>{
 const items=normalizeDirectory({candidates:[
  {slug:'hakeem-jeffries-ny-2026-us-house',name:'Hakeem Jeffries'},
  {slug:'someone-xx-2026-state-house',name:'Unspecified'},
  {slug:'xavier-becerra',name:'Xavier Becerra',jurisdictionId:'us.ca',electionId:'ca.2026.general'}
 ]});
 assert.equal(items[0].state,'NY');
 assert.equal(items[1].state,'');
 assert.equal(items[2].state,'CA');
});

test('published positions match their own sourceId to their evidence URL',()=>{
 const sheet=normalizeIssueSheet({
  record:{workspace:{candidateName:'Example Candidate',positions:[
   {issue:'Healthcare',statement:'Supports a public option.',sourceId:'s1'}],
   evidence:[{id:'s1',url:'https://example.org/policy',label:'Policy statement',status:'Accepted'}]}},
  preview:{positions:[{issue:'Taxation',statement:'Preview description',sourceId:'s2'}]}
 },{name:'Directory Name'});
 assert.equal(sheet.name,'Example Candidate');
 assert.equal(sheet.published,true);
 assert.deepEqual(sheet.positions[0],{
  issue:'Healthcare',statement:'Supports a public option.',
  sourceUrl:'https://example.org/policy',sourceLabel:'Policy statement',sourceStatus:'Accepted'
 });
 assert.equal(sheet.positions.length,1);
});

test('unpublished candidate preview is used and missing issues are not guessed',()=>{
 const sheet=normalizeIssueSheet({record:null,published:false,preview:{candidateName:'Preview Candidate',positions:[],evidence:[]}});
 assert.equal(sheet.published,false);
 assert.equal(sheet.name,'Preview Candidate');
 assert.deepEqual(sheet.positions,[]);
});

test('invalid links and unexpected data structures cannot create links or issue claims',()=>{
 const sheet=normalizeIssueSheet({record:null,preview:{positions:[
  {issue:'Housing',statement:'Supports new housing supply.',sourceId:'x'},
  {issue:'Taxation',statement:'',sourceId:'y'}],
  evidence:[{id:'x',url:'javascript:alert(1)',label:'Untrusted'}]}});
 assert.equal(sheet.positions.length,1);
 assert.equal(sheet.positions[0].sourceUrl,null);
 assert.equal(safeImageUrl('javascript:alert(1)'),null);
 assert.equal(safeImageUrl('https://example.org/photo.jpg'),'https://example.org/photo.jpg');
});

test('directory search and filters do not infer politician issue positions from party',()=>{
 const entries=[{slug:'a',name:'Example A',party:'Democratic',office:'U.S. Senate',state:'CA'},
  {slug:'b',name:'Example B',party:'Republican',office:'Governor',state:'TX'}];
 assert.deepEqual(filterCandidates(entries,{query:'senate',party:'',state:''}).map(x=>x.slug),['a']);
 assert.deepEqual(filterCandidates(entries,{query:'',party:'Republican',state:'TX'}).map(x=>x.slug),['b']);
 assert.deepEqual(filterCandidates(entries,{query:'housing',party:'',state:''}),[]);
});

test('Worker proxies only allowlisted read-only Voterist public paths, with no API key',async()=>{
 const called=[];
 const upstream=async (url,opts)=>{
  called.push({url,opts});
  return new Response(JSON.stringify({candidates:[]}),{status:200});
 };
 const response=await handle(new Request('https://example.workers.dev/api/voterist?type=candidates'),{}, {},upstream);
 assert.equal(response.status,200);
 assert.equal(new URL(called[0].url).hostname,'www.voterist.com');
 assert.equal(new URL(called[0].url).pathname,'/api/public/candidates');
 assert.equal(JSON.stringify(called[0].opts).includes('API_KEY'),false);
 const blocked=await handle(new Request('https://example.workers.dev/api/voterist?type=candidate&slug=..%2Fusers'),{}, {},upstream);
 assert.equal(blocked.status,400);
 assert.equal(called.length,1);
});

test('Issue Stances wallpaper manifest uses the current numbered assets and no retired filenames',()=>{
 const manifest=read('assets/js/issue-stances-wallpapers.js');
 const current=[
  'wallpaper/1 - Capitol Hill.jpeg',
  'wallpaper/2 - Mount Rushmore Garden Monument.png',
  'wallpaper/23 - Capitol and Windswept American Flag.png',
  'wallpaper/26 - Statue of Liberty Over Manhattan Waters-12.png',
  'wallpaper/32- mountain-beautiful-landscape-background-design-illustration-free-vector.jpeg'
 ];
 for(const image of current){
  assert.ok(existsSync(new URL('../'+image,import.meta.url)),'Image must exist: '+image);
  assert.ok(manifest.includes(image),'Image must appear in manifest: '+image);
 }
 for(const retired of [
  'American-Eagle-Flag-Patriotic-4th-png-Graphics-113400236-1.jpeg',
  'Lincoln-Memorial-Painting-by-Borbay-1024x675.jpeg',
  'White House.jpeg',
  'Statue of Liberty.jpeg',
  'Capitol Hill.jpeg'
 ]){
  assert.equal(manifest.includes('wallpaper/'+retired),false,'Retired wallpaper must not remain in manifest: '+retired);
 }
});


test('current officeholders are matched to Voterist issue profiles across middle initials and office aliases',()=>{
 const voterist=normalizeDirectory({candidates:[
  {slug:'hakeem-jeffries-ny-2026-us-house',name:'Hakeem Jeffries',office:'U.S. Representative',state:'NY',published:true},
  {slug:'other-person-ca-2026-us-house',name:'Other Person',office:'U.S. House',state:'CA'}
 ]});
 const [matched,explicit,wrongState]=attachIssueProfiles([
  {slug:'j000294',name:'Hakeem S. Jeffries',office:'Representative',state:'NY'},
  {slug:'x',name:'Already Matched',office:'Governor',state:'CA',issueSlug:'already-matched'},
  {slug:'y',name:'Hakeem S. Jeffries',office:'Representative',state:'CA'}
 ],voterist);
 assert.equal(matched.issueSlug,'hakeem-jeffries-ny-2026-us-house');
 assert.equal(explicit.issueSlug,'already-matched');
 assert.equal(wrongState.issueSlug,undefined);
});

test('Issue Stances resolves missing issue slugs from the live Voterist directory before loading a stance sheet',()=>{
 const js=read('assets/js/issue-stances.js');
 assert.match(js,/voterist\('candidates'\)/);
 assert.match(js,/attachIssueProfiles/);
 assert.match(js,/resolveIssuePerson/);
 const updater=read('scripts/update_issue_hallways.py');
 assert.match(updater,/clean_name\(v\["name"\]\)\s*==\s*clean_name\(r\["name"\]\)/);
 assert.match(updater,/canonical_issue_office/);
});


test('candidate intake and portrait enrichment run automatically for new candidacies',()=>{
 const updater=read('scripts/update_issue_hallways.py');
 const hallwayWorkflow=read('.github/workflows/refresh-issue-hallways.yml');
 const portraitWorkflow=read('.github/workflows/refresh-issue-stances-portraits.yml');
 assert.match(updater,/VOTERIST/);
 assert.match(updater,/federal_candidates\(today\)/);
 assert.match(updater,/declarations\(today\)/);
 assert.match(updater,/PORTRAIT_BROKER/);
 assert.match(updater,/broker_portraits\(/);
 assert.match(updater,/fecId/);
 assert.match(updater,/issueSlug/);
 assert.match(hallwayWorkflow,/cron:\s*["']\d+ \*\/6 \* \* \*["']/);
 assert.match(portraitWorkflow,/cron:\s*["']\d+ \*\/6 \* \* \*["']/);
 assert.doesNotMatch(hallwayWorkflow,/KEENABLE_API_KEY|TINYFISH_API_KEY|DIFFBOT_API_KEY/);
 assert.doesNotMatch(portraitWorkflow,/KEENABLE_API_KEY|TINYFISH_API_KEY|DIFFBOT_API_KEY/);
});
