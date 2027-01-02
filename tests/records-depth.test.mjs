import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function models(){
 const ctx={window:{}};
 for(const file of ['states','records-model','records-address-model'])
  vm.runInNewContext(read('assets/js/'+file+'.js'),ctx);
 return {model:ctx.window.POLITICS_RECORDS_MODEL,address:ctx.window.POLITICS_ADDRESS_MODEL,ctx};
}
function geography(state,fips,district,extra={}){
 return {result:{addressMatches:[{geographies:{States:[{STUSAB:state,STATE:fips,GEOID:fips}],
  '119th Congressional Districts':[{CDSESSN:'119',STATE:fips,GEOID:fips+district,...extra}]}}]}};
}
test('Census ACS2025 geocoder GEOIDs with no CD119 work for regular, at-large and delegate districts',()=>{
 const {address}=models();
 for(const [state,fips,code,n] of [['CA','06','21',21],['NY','36','12',12],['TX','48','37',37],['VT','50','00',0],['DC','11','98',0]])
  assert.equal(address.district(geography(state,fips,code),state),n);
});
test('conflicting, ambiguous and incorrect-vintage Census responses cannot select a lawmaker',()=>{
 const {address}=models();
 for(const extra of [{GEOID:'1121'},{STATE:'11'},{CD119:'20'},{CDSESSN:'120'},{GEOID:'621'},{GEOID:'0600'},{GEOID:'0698'}]){
  assert.equal(address.district(geography('CA','06','21',extra),'CA'),null);
 }
 const g=geography('CA','06','21');g.result.addressMatches.push(g.result.addressMatches[0]);
 assert.equal(address.district(g,'CA'),null);
});
test('roll-call searches include subjects, official text, and exact measure identifiers',()=>{
 const {model}=models();
 const rows=[{measure:'HR1',subject:'A bicameral measure'},{measure:'HR1047',subject:'Child care access'},{measure:'S1'}];
 assert.deepEqual(model.filterVotes(rows,'child care'),[rows[1]]);
 assert.deepEqual(model.filterVotes(rows,'H.R. 1'),[rows[0]]);
 assert.deepEqual(model.filterVotes(rows,'fisheries',{S1:{summary:'Funding for fisheries'}}),[rows[2]]);
});
test('export safely quotes text and includes the full filtered list, not just the active page',()=>{
 const {model}=models();
 const csv=model.voteCsv(Array.from({length:201},(_,i)=>({subject:i===200?'=ABC("X")':'Budget, 2026',cast:'Yea',roll:i+1})),{name:'Doe, Jane',bioguide:'D000001',chamber:'House'});
 assert.equal(csv.trim().split('\r\n').length,202);
 assert.ok(csv.includes('"Doe, Jane"'));assert.ok(csv.includes('"\'=ABC(""X"")"'));
});
test('bill links are public, validated and limited to supported Congress.gov types',()=>{
 const {model}=models();
 assert.equal(model.publicBillUrl({type:'HR',number:'11477',congress:119}),'https://www.congress.gov/bill/119th-congress/house-bill/11477');
 assert.match(model.publicBillUrl({type:'SCONRES',number:2,congress:119}),/senate-concurrent-resolution\/2$/);
 assert.equal(model.publicBillUrl({type:'HR',number:'1/2',congress:119}),null);
 assert.equal(model.publicBillUrl({type:'HR',number:1,congress:118}),null);
});
test('bill overlap checks whole identifiers instead of returning unrelated substring matches',()=>{
 const {model}=models();
 for(const s of ['H.R. 1, funding','(HR1)','h. r. 1;','discussed H.R.1.'])assert.ok(model.billMentioned(s,'H.R. 1'),s);
 for(const s of ['H.R. 1047','H.R. 11','S. 1','H. Res. 1','NotHR1','H.R.1a'])assert.ok(!model.billMentioned(s,'H.R. 1'),s);
 assert.equal(model.billMentioned('H.Res. 1','S. 1'),false);
 assert.ok(model.billMentioned('S.J.Res. 5','SJRES5'));
});
test('committee directory finds names, connected organizations, sectors, acronyms and FEC IDs',()=>{
 const {model}=models();
 const row={name:'American Israel Public Affairs Committee Political Action Committee',committeeId:'C00797670',connectedOrganization:'Example Research',sector:'Other / Unclassified'};
 for(const q of ['AIPAC','israel','research','c00797670','unclassified'])assert.deepEqual(model.committeeMatches([row],q),[row]);
 const unrelated={name:'AdvanSix Inc. Political Action Committee',committeeId:'C00123456'};
 assert.deepEqual(model.committeeMatches([row,unrelated,{name:'SHIELD AI POLITICAL ACTION COMMITTEE (SAIPAC)'}],'AIPAC'),[row]);
 assert.deepEqual(model.committeeMatches([row],'No such group'),[]);
});
test('roster fallback covers every state plus DC with unique identities and matching vote files',()=>{
 const {model}=models();const data=JSON.parse(read('assets/data/records/roster-119.json'));
 assert.equal(data.congress,119);assert.equal(Object.keys(data.states).length,51);
 const members=model.members(data);assert.equal(new Set(members.map(m=>m.bioguide)).size,data.count);
 for(const m of members){
  const file=JSON.parse(read('assets/data/records/members/'+m.bioguide+'.json'));
  assert.equal(file.bioguide,m.bioguide);assert.equal(file.chamber,m.chamber);assert.equal(file.congress,119);
 }
});

function element(){
 const obj={children:[],attributes:{},style:{setProperty(){}},dataset:{},listeners:{},value:'',hidden:false,
  addEventListener(k,fn){this.listeners[k]=fn;},setAttribute(k,v){this.attributes[k]=v;},
  replaceChildren(...rows){this.children=rows;},append(...items){this.children.push(...items);},
  click(){if(!this.disabled)this.listeners.click?.({preventDefault(){}});},scrollIntoView(){},focus(){},
  get firstElementChild(){return this.children[0];},
  set textContent(v){this.text=String(v);this.children=[];},get textContent(){return (this.text||'')+this.children.map(x=>x.textContent||'').join(' ');}
 };
 return obj;
}
function view({offline=false,failLda=false,holdFinance=false,now='2026-12-30T19:30:00Z',remote,route}={}){
 const {ctx}=models();
 const el=Object.fromEntries([...read('records.html').matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],element()]));
 const calls=[];
 const member='C001059';
 const roster=JSON.parse(read('assets/data/records/roster-119.json'));
 const bills=Array.from({length:30},(_,i)=>({type:'HR',congress:119,title:'Bill '+(i+1),number:String(i+1)}));
 let release;
 const gate=new Promise(r=>{release=r;});
 const fetch=async url=>{
  calls.push(url);
  if(url.includes('congress-snapshot')&&offline)throw Error('offline');
  if(url.includes('finance/'+member)&&holdFinance)await gate;
  if(url.includes('api/lda')&&failLda)return {ok:false,status:503};
  const id=url.match(/\/([A-Z]\d{6})\.json$/)?.[1]||member;
  if(url.endsWith('lobbying-influence/2027.json')){
   const categories=Object.fromEntries(['corporations','foreign-governments','state-local-governments','special-interest-groups'].map(k=>[k,{clients:[],clientCount:0,filingCount:0}]));
   return {ok:true,json:async()=>({year:2027,retrievedAt:'2027-01-02T01:00Z',totalFilings:0,totalClients:0,detailParts:0,categories})};
  }
  const data=url.includes('congress-snapshot')?(remote||roster):url.includes('roster-119')?roster:
   url.includes('members/')?JSON.parse(read('assets/data/records/members/'+id+'.json')):
   url.includes('pac-funding/')?{bioguide:id,cycle:2026,topContributors:[],sectors:[{sector:'Example',total:100,committeeCount:1,items:[{name:'Example PAC',committeeId:'C00123456',total:100}]}]}:
   url.includes('member-legislation')?{bioguide:member,congress:119,sponsored:bills,cosponsored:bills}:
   url.includes('/travel/')?{bioguide:id,filings:Array.from({length:21},(_,i)=>({reportedYear:2026,destination:'Place '+i}))}:
   url.includes('/finance/')?{bioguide:id,cycle:2026,raised:id===member?1000:9000}:
   url.includes('api/lda')?{data:{count:2,results:['H.R. 1','H.R. 1047'].map((description,i)=>({filing_year:2026,client:{name:i?'Unrelated':'Exact'},lobbying_activities:[{description}]}))}}:{};
  return {ok:true,json:async()=>data};
 };
 const location={hash:route||'#state=CA&member='+member+'&tab=votes',pathname:'/records.html',search:''};
 const scripts=[];
 Object.assign(ctx,{console,URLSearchParams,fetch,location,setTimeout,clearTimeout,AbortController,AbortSignal,
  Date:class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return Date.parse(now);}},history:{replaceState(a,b,v){location.hash=v;}},document:{head:{append(s){scripts.push(new URL(s.src));}},getElementById:id=>el[id],createElement:element}});
 vm.runInNewContext(read('assets/js/congress-terms.js'),ctx);
 vm.runInNewContext(read('assets/js/lobbying-year.js'),ctx);
 vm.runInNewContext(read('assets/js/records.js'),ctx);
 const respond=(payload,index=scripts.length-1)=>ctx.window[scripts[index].searchParams.get('callback')](payload);
 return {el,calls,location,release,scripts,respond};
}
test('real profile: deep link survives refresh, last page beyond 160 loads, filters reset to page one',async()=>{
 const {el,location}=view({offline:true});await tick();
 assert.match(el.rosterNotice.textContent,/archive/);assert.match(location.hash,/tab=votes/);
 assert.equal(el.profileName.textContent,'Jim Costa');
 assert.equal(el.memberVotes.children.length,25);
 const jump=el.votePageTop.children[0].children[1];
 assert.ok(jump.children.length>7);jump.value=String(jump.children.length-1);jump.listeners.change();
 const votes=JSON.parse(read('assets/data/records/members/C001059.json')).votes;
 assert.equal(el.memberVotes.children.at(-1).children[2].href,votes.at(-1).url);
 el.votesYear.value='2025';el.votesYear.listeners.change();
 assert.equal(el.votePageTop.children[0].children[1].value,'0');
 assert.ok(el.memberVotes.children.every(row=>row.textContent.includes('2025')));
 el.voteFilterPresent.click();assert.equal(el.voteFilterPresent.attributes['aria-pressed'],'true');
 el.votesQuery.value='nonexistent phrase 987654';el.votesQuery.listeners.input();
 assert.equal(el.downloadVotes.disabled,true);assert.equal(el.votePageTop.children.length,0);
});
test('sponsored bills and travel rows beyond the first page are reachable',async()=>{
 const {el}=view();await tick();
 const sponsor=el.sponsorVisualization.children[1].children[0];
 const nav=sponsor.children[2].children[0];
 nav.children[1].value='3';nav.children[1].listeners.change();
 assert.match(sponsor.textContent,/Bill 30/);
 assert.match(sponsor.children[1].children.at(-1).children.at(-1).href,/house-bill\/30$/);
 const travel=el.travelVisualization.children.at(-1);
 travel.children[1].children[0].children[2].click();
 assert.match(travel.textContent,/Place 20/);
});
test('lobbying tab checks once on demand and keeps only confirmed bill mentions',async()=>{
 const {el,calls}=view();await tick();assert.equal(calls.filter(u=>u.includes('api/lda')).length,0);
 el.profileTabLobbying.click();await tick();
 assert.match(el.lobbyVisualization.textContent,/Exact/);assert.doesNotMatch(el.lobbyVisualization.textContent,/Unrelated/);
 el.profileTabVotes.click();el.profileTabLobbying.click();await tick();
 assert.equal(calls.filter(u=>u.includes('api/lda')).length,5);
});
test('failed lobbying lookups show a retry instead of zero results',async()=>{
 const {el}=view({failLda:true});await tick();el.profileTabLobbying.click();await tick();
 assert.match(el.lobbyVisualization.textContent,/unavailable/);assert.match(el.lobbyVisualization.textContent,/Retry/);
 assert.doesNotMatch(el.lobbyVisualization.textContent,/0 client/);
});
test('late finance response cannot erase the next member’s records',async()=>{
 const {el,release}=view({holdFinance:true});await tick();
 el.backToDelegation.click();el.houseMembers.children[0].click();await tick();
 assert.match(el.financeVisualization.textContent,/9,000/);release();await tick();
 assert.match(el.financeVisualization.textContent,/9,000/);
});

test('measure chart opens an exact vote archive and resets previous filters',async()=>{
 const {el}=view();await tick();el.votesYear.value='2025';el.voteFilterAbsent.click();
 const button=el.legislationVisualization.children.map(row=>row.children[0].children[0]).find(Boolean);
 assert.ok(button);button.click();
 assert.equal(el.voteArchive.open,true);assert.equal(el.votesYear.value,'');assert.equal(el.votesQuery.value,button.textContent);
 assert.equal(el.voteFilterAll.attributes['aria-pressed'],'true');
 assert.ok(el.memberVotes.children.every(row=>row.textContent.includes(button.textContent)));
});
test('PAC drill-down uses the committee ID and can exit even if no filings are available',async()=>{
 const {el,calls}=view();await tick();
 const find=node=>node.className==='recordsExploreLink'?node:node.children.map(find).find(Boolean);
 const link=find(el.pacFundingVisualization);assert.ok(link);link.click();await tick();
 assert.match(calls.at(-1),/committee_id=C00123456/);
 const back=el.moneyNetworkVisualization.children[0];assert.match(back.textContent,/Back to contributor/);
 back.click();await tick();assert.match(calls.at(-1),/bioguide=C001059/);
});

function nextDistrict(state,fips,code,extra={}){
 const response=geography(state,fips,code);
 const geo=response.result.addressMatches[0].geographies;
 delete geo['119th Congressional Districts'];
 geo['120th Congressional Districts']=[{CDSESSN:'120',CD120:code,STATE:fips,GEOID:fips+code,...extra}];
 return response;
}
test('Census 120th layer validates regular, delegate and at-large seats and rejects conflicting codes',()=>{
 const {address}=models();
 for(const [st,fips,code,n] of [['CA','06','05',5],['DC','11','98',0],['VT','50','00',0]]){
  const payload=nextDistrict(st,fips,code);
  assert.equal(address.district(payload,st,120),n);
  assert.equal(address.district(payload,st),null);
  assert.equal(address.district(geography(st,fips,code),st,120),null);
  assert.equal(address.district(payload,st,121),null);
 }
 for(const extra of [{GEOID:'0620'},{CD119:'05'},{CDSESSN:'119'},{STATE:'11'},{CD120:'5'}])
  assert.equal(address.district(nextDistrict('CA','06','05',extra),'CA',120),null);
});
const handoff='2027-01-03T17:00:00.000Z';
const clovis='1033 5th St, Clovis, CA 93612';
function submit(v,address=clovis){
 v.el.addressInput.value=address;
 return v.el.districtLookupForm.listeners.submit({preventDefault(){}});
}
test('Clovis City Hall switches maps exactly at noon Eastern, not at midnight or on the election date',async()=>{
 const before=view({now:'2027-01-03T16:59:59.999Z',route:'#state=CA'});
 await tick();
 const first=submit(before);
 before.respond(geography('CA','06','20'));await first;
 assert.equal(before.scripts[0].searchParams.get('vintage'),'ACS2025_Current');
 assert.match(before.el.profileInfo.textContent,/Congressional District 20/);
 assert.match(before.location.hash,/member=/);
 const after=view({now:handoff,route:'#state=CA'});
 await tick();
 assert.match(after.el.rosterNotice.textContent,/archive/);
 const second=submit(after);
 after.respond(nextDistrict('CA','06','05'));await second;
 assert.equal(after.scripts[0].searchParams.get('vintage'),'Current_Current');
 assert.match(after.el.districtLookupStatus.textContent,/District 5.*120th/);
 assert.equal(after.location.hash,'#state=CA');
 assert.equal(after.el.districtLookupResult.children[0].href,'congressional.html#CA/house/05');
 assert.doesNotMatch(after.el.districtLookupResult.textContent,/View .*record|representative:/i);
});
test('new roster is never joined to old votes; archive and deep links survive the rollover',async()=>{
 const remote=JSON.parse(read('assets/data/records/roster-119.json'));
 remote.congress=120;remote.asOf='2027-01-04';remote.states.CA.house.length=0;
 const v=view({now:handoff,remote});await tick();
 assert.ok(v.calls.includes('assets/data/records/roster-119.json'));
 assert.match(v.location.hash,/tab=votes/);
 assert.equal(v.el.profileName.textContent,'Jim Costa');
 assert.equal(v.el.memberVotes.children.length,25);
 assert.match(v.el.rosterNotice.textContent,/archive/);
});
test('a district-only lookup never infers an officeholder even for unchanged districts or delayed data',async()=>{
 for(const [state,fips,code,map] of [['CA','06','21','21'],['VT','50','00','00'],['DC','11','98','98']]){
  const v=view({now:handoff,route:'#state='+state,offline:true});await tick();
  const job=submit(v,'Public test address');
  v.respond(nextDistrict(state,fips,code));await job;
  assert.equal(v.scripts[0].searchParams.get('vintage'),'Current_Current');
  assert.doesNotMatch(v.location.hash,/member=/);
  assert.equal(v.el.districtLookupResult.children[0].href,'congressional.html#'+state+'/house/'+map);
  const wrong=submit(v,'Public test address');
  v.respond(geography(state,fips,code));await wrong;
  assert.match(v.el.districtLookupStatus.textContent,/could not confirm/i);
  assert.equal(v.el.districtLookupResult.children.length,0);
 }
});
test('changing maps invalidates delayed JSONP; explicit 119th lookup still finds its archive record',async()=>{
 const v=view({now:handoff,route:'#state=CA'});await tick();
 const old=submit(v);
 v.el.districtTerm.value='119';v.el.districtTerm.listeners.change();
 assert.equal(v.scripts.length,1);
 v.respond(nextDistrict('CA','06','05'));await old;
 assert.equal(v.el.districtLookupResult.children.length,0);
 const job=submit(v);
 v.respond(geography('CA','06','20'));await job;
 assert.match(v.el.districtLookupStatus.textContent,/119th/);
 assert.match(v.el.districtLookupResult.textContent,/119th/);
 assert.doesNotMatch(v.location.hash,/member=/);
 v.el.districtLookupResult.children[0].click();
 assert.match(v.location.hash,/member=/);
});
test('both district layers accept every mapped House seat, but reject out-of-state ranges',()=>{
 const {address,ctx}=models();
 const counts=JSON.parse(read('assets/data/congressional/manifest.json')).counts.house;
 let tested=0;
 for(const {abbr:state,fips} of ctx.window.GEO_STATES){
  const seats=counts[fips];
  for(let i=1;i<=seats;i++){
   const district=seats===1?0:i;
   const code=state==='DC'?'98':String(district).padStart(2,'0');
   assert.equal(address.district(geography(state,fips,code),state,119),district);
   assert.equal(address.district(nextDistrict(state,fips,code),state,120),district);
   tested++;
  }
  const impossible=String(seats+1).padStart(2,'0');
  assert.equal(address.district(nextDistrict(state,fips,impossible),state,120),null);
 }
 assert.equal(tested,436);
});
test('mixed future terms and invalid roster dates cannot pass as the 119th Congress',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('assets/js/congress-terms.js'),ctx);
 const valid=ctx.window.POLITICS_TERMS.roster119;
 const data={asOf:'2026-12-30',states:{CA:{house:[{start:'2025-01-03',end:'2027-01-03'}]}}};
 assert.equal(valid(data),true);
 for(const asOf of ['2026-02-30','2026-12-4','2027-01-03','2027-01-04'])
  assert.equal(valid({...data,asOf}),false);
 data.states.CA.house.push({start:'2027-01-03',end:'2029-01-03'});
 assert.equal(valid(data),false);
});

test('manual 2027 LDA lookup shows a dated empty year, never a 2026 bill link or a fake zero',async()=>{
 const {el,calls}=view({now:'2027-01-02T17:00Z'});await tick();
 el.profileTabLobbying.click();await tick();
 assert.equal(el.ldaSearchYear.value,'2026');
 el.ldaSearchYear.value='2027';el.ldaSearchYear.listeners.change();
 el.ldaSearchQuery.value='Example';el.ldaSearchMode.value='client';el.ldaSearchSubmit.click();await tick();
 assert.match(el.ldaSearchStatus.textContent,/2027.*snapshot/);
 assert.match(el.ldaSearchResults.textContent,/No 2027 filings.*2026/);
 assert.ok(!calls.some(url=>url.includes('api/lda')&&url.includes('2027')));
 el.ldaSearchYear.value='2026';el.ldaSearchYear.listeners.change();el.ldaSearchSubmit.click();await tick();
 assert.match(el.ldaSearchStatus.textContent,/Results.*2026/);
});
