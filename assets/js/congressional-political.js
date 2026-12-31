/* Congressional Atlas political data: read-only cached federal D1 and public
 * static nightly state rosters. State legislative fills mean verified current
 * incumbency. U.S. House, President, Governor and U.S. Senate election-result
 * fills are handled by congressional-map.js. Current officeholders stay visible
 * separately from incoming 2026 winners until the new terms begin.
 */
(function(){
'use strict';
const READER='https://politics-daily-snapshot.alxayvazian.workers.dev';
const panel=document.getElementById('politicalDetails');
const model=window.CONGRESSIONAL_POLITICAL_MODEL;
const terms=window.POLITICS_TERMS;
const archived=()=>federal?.archived||terms.past119();
const NCSL=window.POLITICS_NCSL,governors=window.GOVERNORS_2026,atlas=window.POLITICS_CONGRESSIONAL_ATLAS,vacancies=window.POLITICS_VERIFIED_VACANCIES;
if(!panel||!model)return;
const stateCache=new Map();
/* The community congress-legislators roster currently omits these 2025
 * appointees. Official U.S. Senate state pages verify both as serving in the
 * 119th Congress. Use only as a narrow fallback when the stored roster has
 * fewer than two senators for the matching state. */
const VERIFIED_CURRENT_SENATORS=Object.freeze({
 OH:Object.freeze({name:'Jon Husted',party:'Republican',url:'https://www.senate.gov/states/OH/intro.htm',verifiedAt:'2026-11-19'}),
 FL:Object.freeze({name:'Ashley Moody',party:'Republican',url:'https://www.senate.gov/states/FL/intro.htm',verifiedAt:'2026-11-19'})
});
function currentSenators(state){
 const people=model.senators(federal,state);
 const fallback=!archived()&&VERIFIED_CURRENT_SENATORS[state];
 if(!fallback||people.length>=2||people.some(person=>person.name===fallback.name))return people;
 return [...people,fallback].slice(0,2);
}
function currentSenateParty(state){
 const people=currentSenators(state);
 if(people.length!==2)return 'unknown';
 const parties=people.map(person=>model.partyClass(person.party));
 if(parties.includes('unknown'))return 'unknown';
 return new Set(parties).size===1?parties[0]:'split';
}
/* Party classes are categorical current incumbency, never vote predictions.
 * A missing or partial legislative roster leaves unmatched districts neutral. */
function resolveParty({layer,state,scope,district,districtName}){
 if(!state||((layer==='house'||layer==='senate')&&archived()))return 'unknown';
 const vacancy=scope==='district'?model.verifiedVacancy(vacancies,{layer,state,district}):null;
 let incumbentParty='unknown';
 if(layer==='house')incumbentParty=scope==='district'?model.houseParty(federal,state,district):'unknown';
 else if(layer==='stateSenate'||layer==='stateHouse')
  incumbentParty=scope==='district'?model.stateDistrictParty(stateData.get(state),layer,district,districtName):
   model.chamberMajority(NCSL?.states?.[state],layer);
 else if(layer==='governor'&&scope==='state')
  incumbentParty=model.partyClass(NCSL?.states?.[state]?.governor);
 else if(layer==='senate'&&scope==='state')
  incumbentParty=currentSenateParty(state);
 // State drill-downs are still colored by election winners in congressional-map.js.
 // These statewide values are only for the national U.S. overview.
 return model.districtPartyWithVacancies(incumbentParty,vacancy);
}
function repaint(){atlas?.setPartyResolver?.(resolveParty);}

let federal=null,federalStatus='loading',current=null,renderSeq=0;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const party=x=>({D:'Democratic',R:'Republican',S:'Divided',Nonpartisan:'Nonpartisan','N/A':'Not applicable'}[x]||x||'Not reported');
const link=(url,label)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
const note=x=>'<p class="atlasPoliticalNote">'+x+'</p>';
const heading=x=>'<h3 class="atlasPoliticalHeading">'+esc(x)+'</h3>';
const row=(label,value)=>'<div class="atlasPoliticalRow"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
const person=(p,kind)=>{
 const name=esc(p.name||'Unlisted'),partyLabel=esc(p.party||'Party not reported');
 const bioguide=String(p.bioguide||'');
 const explicitFederal=/^https:\/\/www\.senate\.gov\/states\/[A-Z]{2}\/intro\.htm$/.test(String(p.url||''))?p.url:null;
 const url=kind==='federal'&&/^[A-Z][0-9]{6}$/.test(bioguide)?
  'https://bioguide.congress.gov/search/bio/'+bioguide:
  kind==='federal'&&explicitFederal?explicitFederal:
  kind==='state'&&/^https:\/\/((www\.)?openstates\.org|open\.pluralpolicy\.com)\//.test(String(p.url||''))?p.url:null;
 const recordLink=kind==='federal'&&/^[A-Z][0-9]{6}$/.test(bioguide)?
   '<a class="atlasViewRecords" href="records.html#member='+encodeURIComponent(bioguide)+'">View voting record &amp; disclosures ↗</a>':'';
 return '<div class="atlasPoliticalPerson"><strong>'+(url?link(url,p.name):name)+'</strong><span>'+partyLabel+'</span>'+recordLink+'</div>';
};
function fetchStored(path){
 return fetch(READER+path,{headers:{Accept:'application/json'},credentials:'omit',signal:AbortSignal.timeout(30000)})
  .then(r=>{if(!r.ok)throw Error('Stored data HTTP '+r.status);return r.json();});
}
const federalTask=fetchStored('/api/congress-snapshot').then(data=>{
 if(!data?.count||!terms.roster119(data))throw Error('No dated 119th roster');
 return data;
}).catch(async()=>{
 // Keep the election layer separate from any new-term roster. A fresh
 // download date alone is not evidence of who has taken office.
 const r=await fetch('assets/data/records/roster-119.json',{credentials:'same-origin',signal:AbortSignal.timeout(9000)});
 if(!r.ok)throw Error('Roster archive unavailable');
 const snapshot=await r.json();
 if(snapshot?.congress!==119||snapshot.count<400||!terms.roster119(snapshot))throw Error('Invalid roster archive');
 return {...snapshot,archived:true};
}).then(data=>{
 federal=data;federalStatus='ready';repaint();
}).catch(()=>{federalStatus='unavailable';repaint();});
/* Read each current roster from our own nightly static cache.
 * This is a one-time same-origin file read per visitor/state, not a provider
 * API-key call. Older D1 samples remain a safe fallback only. */
function openStates(state){
 if(!stateCache.has(state)){
  const local='assets/data/legislators/'+state.toLowerCase()+'.json';
  const task=fetch(local,{credentials:'same-origin',cache:'default',headers:{Accept:'application/json'},
   signal:AbortSignal.timeout(15000)})
   .then(r=>{if(!r.ok)throw Error('Roster cache HTTP '+r.status);return r.json();})
   .then(data=>{
    if(data?.state!==state||!Array.isArray(data.people)||data.people.length<10)throw Error('Incomplete roster');
    return data;
   })
   .catch(()=>fetchStored('/api/openstates-snapshot?state='+encodeURIComponent(state))
    .then(data=>data?.state===state&&Array.isArray(data.people)?data:null).catch(()=>null));
  stateCache.set(state,task);
 }
 return stateCache.get(state);
}
function electionSummary(selection){
 const result=selection?.electionResult;
 if(!result)return [note('Election result is not available in the loaded election dataset for this race.')];
 const out=[];
 const unitParty=result.mapParty||result.party;
 const partyCode=unitParty==='democratic'?'D':unitParty==='republican'?'R':unitParty==='split'?'S':unitParty;
 if(result.winner)out.push(row('Winner',result.winner+' · '+party(partyCode)));
 else if(result.leader)out.push(row(['pending','counting','uncalled'].includes(selection.electionStatus)||result.mapParty==='pending'?'Leading candidate':'Election result',result.leader+(partyCode?' · '+party(partyCode):'')));
 if(Number.isFinite(result.winnerPct))out.push(row(result.winner||'Leading candidate',result.winnerPct.toFixed(1)+'%'));
 if(result.runner&&Number.isFinite(result.runnerPct))out.push(row(result.runner,result.runnerPct.toFixed(1)+'%'));
 if(result.demName)out.push(row(result.demName,Number.isFinite(result.demPct)?result.demPct.toFixed(1)+'%':'Democratic'));
 if(result.repName)out.push(row(result.repName,Number.isFinite(result.repPct)?result.repPct.toFixed(1)+'%':'Republican'));
 if(Number.isFinite(result.marginPts)&&!Number.isFinite(result.winnerPct))out.push(row('Winning margin',result.marginPts.toFixed(1)+' points'));
 const uncalled=['pending','counting','uncalled'].includes(selection.electionStatus)||result.mapParty==='pending';
 out.push(note((uncalled?'Uncalled · ':'')+esc(selection.electionDate||'date unavailable')+
  (selection.sourceUrl?' · '+link(selection.sourceUrl,'election source'):'')+'.'));
 return out;
}
function render(){
 const s=current;if(!s?.state){panel.innerHTML='';return;}
 const state=s.state,scope=s.scope,layer=s.layer;
 const vacancy=scope==='district'&&!(layer==='house'&&archived())?model.verifiedVacancy(vacancies,s):null;
 const verifiedVacancyNote=()=>note('<strong>Vacant — no current officeholder.</strong> '+esc(vacancy.detail)+' Verified vacancy · '+esc(vacancies.asOf)+' · '+link(vacancy.sourceUrl,vacancy.sourceName)+'.');
 const ns=NCSL?.states?.[state],gv=governors?.states?.[state];
 const chunks=[];
 if(scope==='county'){
  const unit='County';
  chunks.push(heading(unit+' result'));
  const result=s.electionResult;
  if(result){
   const unitParty=result.mapParty||result.party;
   chunks.push(row('Winner',(result.winner||'Unreported')+' · '+party(unitParty==='democratic'?'D':unitParty==='republican'?'R':unitParty)));
   if(Number.isFinite(result.winnerPct))chunks.push(row(result.winner,result.winnerPct.toFixed(1)+'%'));
   if(result.runner&&Number.isFinite(result.runnerPct))chunks.push(row(result.runner,result.runnerPct.toFixed(1)+'%'));
   if(result.demName)chunks.push(row(result.demName,Number.isFinite(result.demPct)?result.demPct.toFixed(1)+'%':'Democratic'));
   if(result.repName)chunks.push(row(result.repName,Number.isFinite(result.repPct)?result.repPct.toFixed(1)+'%':'Republican'));
   if(Number.isFinite(result.marginPts)&&!Number.isFinite(result.winnerPct))chunks.push(row('Winning margin',result.marginPts.toFixed(1)+' points'));
   const statusLabel=['pending','counting','uncalled'].includes(s.electionStatus)||result.mapParty==='pending'?'Uncalled · ':'';
   chunks.push(note(statusLabel+esc(s.electionDate||'date unavailable')+
    (s.sourceUrl?' · '+link(s.sourceUrl,'election source'):'')+'.'));
  }else{
   chunks.push(note(unit+' result is not available in the loaded election dataset for this state.'));
  }
 }
 // Countrywide presidential incumbents are independently verified on USAGov.
 if(layer==='president'){
  if(scope==='state'){
   const year=String(s.electionDate||'').slice(0,4)||'Most recent';
   chunks.push(heading(year+' Presidential election'));
   chunks.push(...electionSummary(s));
  }
  chunks.push(heading('Federal executive branch'));
  chunks.push(person({name:'Donald J. Trump',party:'Republican'}));
  chunks.push(row('Vice President','JD Vance · Republican'));
  chunks.push(note('As of 11/01/2026 · '+link('https://www.usa.gov/presidents','USAGov current officeholders')));
 }else{
  if(layer==='governor'&&scope==='state'){
   const year=String(s.electionDate||'').slice(0,4)||'Most recent';
   chunks.push(heading(year+' Governor Election result'));
   chunks.push(...electionSummary(s));
  }
  if(ns){
   chunks.push(heading('State political control'));
   chunks.push(row('Governor',party(ns.governor)));
   chunks.push(row('State legislature',party(ns.legislature)));
   chunks.push(row('Overall state control',party(ns.stateControl)));
   if(layer==='stateSenate'||scope==='state'||layer==='governor'||layer==='senate')
    chunks.push(row(state==='NE'?'Unicameral chamber':'State Senate',
     'D '+ns.senate.dem+' · R '+ns.senate.rep+(ns.senate.other?' · Other '+ns.senate.other:'')+(ns.senate.vacant?' · Vacant '+ns.senate.vacant:'')));
   if(state!=='NE'&&(layer==='stateHouse'||scope==='state'||layer==='governor'||layer==='senate'))
    chunks.push(row('State House','D '+ns.house.dem+' · R '+ns.house.rep+
     (ns.house.other?' · Other '+ns.house.other:'')+(ns.house.vacant?' · Vacant '+ns.house.vacant:'')));
   chunks.push(note('NCSL seat counts · 10/06/2026 · '+link(NCSL.sourceUrl,'source')+
    '. These are statewide totals, not individual-district results.'));
  }else if(state==='DC'){
   chunks.push(note('D.C. is not a state and has no governor or state legislature. Its elected council is not represented by these state legislative layers.'));
  }
  if(layer==='governor'||scope==='state'){
   if(gv){chunks.push(heading(layer==='governor'?'Current governor':'Governor'));chunks.push(person({name:gv,party:ns?party(ns.governor):'Party not reported'}));
    chunks.push(note('Current-term context · NGA roster · '+esc(governors.asOf)+' · '+link(governors.sourceUrl,'source')));}
  }
  if(layer==='house'){
   if(scope==='district'){
    chunks.push(heading('2026 House election'));
    chunks.push(...electionSummary(s));
    chunks.push(heading(archived()?'119th Congress · archived House record':
     state==='DC'?'Current U.S. delegate — 119th Congress':'Current U.S. representative — 119th Congress'));
    chunks.push(note('This map shows 120th Congress boundaries. The 119th record uses the same district number, which may cover a different area. '+
     link('https://www.house.gov/representatives/find-your-representative','Find your current representative ↗')));
    const people=model.house(federal,state,s.district);
    if(federalStatus==='loading')chunks.push(note('Loading the stored congressional roster…'));
    else if(federalStatus==='unavailable')chunks.push(note('The stored congressional roster is temporarily unavailable.'));
    else if(!people.length&&vacancy)chunks.push(verifiedVacancyNote());
    else if(!people.length)chunks.push(note('No matching member in the 119th roster; this does not establish a vacancy.'));
    else chunks.push(...people.map(p=>person(p,'federal')));
   }else chunks.push(note('Choose a U.S. House district to compare election results and 119th Congress records.'));
  }
  if(layer==='senate'&&scope==='state'){
   const year=String(s.electionDate||'').slice(0,4)||'Most recent';
   const seat=s.senateClass?' · Class '+s.senateClass+(s.electionResult?.senateSpecial?' special election':''):'';
   chunks.push(heading(year+' U.S. Senate election'+seat));
   chunks.push(...electionSummary(s));
  }
  if(layer==='senate'||scope==='state'){
   chunks.push(heading(archived()?'119th Congress · archived senators':'Current U.S. senators — 119th Congress'));
   if(state==='DC')chunks.push(note('Washington, D.C. has no voting U.S. senators.'));
   else if(federalStatus==='loading')chunks.push(note('Loading stored Senate records…'));
   else if(federalStatus==='unavailable')chunks.push(note('Stored Senate roster temporarily unavailable.'));
   else {
    const senators=currentSenators(state);
    chunks.push(...(senators.length?senators.map(p=>person(p,'federal')):[note('No matching senators in the stored roster; verify before assuming a vacancy.')]));
   }
  }
  if((layer==='stateHouse'||layer==='stateSenate')&&scope==='district'){
   const electionYear=String(s.electionDate||'').slice(0,4)||'Most recent';
   chunks.push(heading(electionYear+' '+(layer==='stateSenate'?'State Senate':'State House')+' Election result'));
   chunks.push(...electionSummary(s));
   const data=stateData.get(state);
   const people=data?model.stateMembers(data,layer,s.district,s.districtName):[];
   const position=layer==='stateSenate'?'Current state senator':'Current state representative';
   chunks.push(heading(position+(people.length>1?'s':'')));
   if(s.state==='NE'&&layer==='stateSenate')chunks.push(note('Nebraska legislators serve in a nonpartisan unicameral legislature.'));
   if(!data)chunks.push(note(statePending.has(state)?'Loading cached state legislative records…':'Individual state legislator records are not yet available for this state.'));
   else{
    for(const p of people){
     if(state==='ID'&&layer==='stateHouse')chunks.push(row('Seat',p.district));
     chunks.push(person(p,'state'));
    }
    if(!people.length&&vacancy)chunks.push(verifiedVacancyNote());
    else if(!people.length)chunks.push(note('No matching legislator in the available roster; this is not evidence that the seat is vacant.'));
    if(model.stateCompleteness(data)==='partial')chunks.push(note(
     'Partial roster: '+data.people.length+' of '+(Number.isInteger(data.totalPeople)?data.totalPeople:'unknown')+
     ' reported records. Some districts are not yet represented here.'));
    chunks.push(note(esc(data.source||'Open States / Plural')+' · '+esc(data.retrievedAt?.slice(0,10)||'date unavailable')+
     ' · '+link(data.sourceUrl||'https://open.pluralpolicy.com/data/legislator-csv/','source')+
     '. Source roster reflects current officeholder records, not an election prediction.'));
   }
  }
  if(federalStatus==='ready'&&(layer==='house'||layer==='senate'||scope==='state'))
   chunks.push(note('Federal member snapshot · '+esc(federal.asOf||federal.retrievedAt?.slice(0,10)||'date not reported')+
    ' · '+link('https://github.com/unitedstates/congress-legislators','source')+
    (archived()?'. Historical roster, not current officeholders.':'. This roster is separate from election results.')));
 }
 panel.innerHTML=chunks.join('');
}
const stateData=new Map(),statePending=new Set();
async function onSelection(selection){
 current=selection;const seq=++renderSeq;
 if(!selection?.state){render();return;}
 render();
 if(federalStatus==='loading'){
  federalTask.then(()=>{if(seq===renderSeq)render();});
 }
 if(['stateSenate','stateHouse'].includes(selection.layer)&&
    !stateData.has(selection.state)&&!statePending.has(selection.state)){
  const key=selection.state;statePending.add(key);render();
  const result=await openStates(key);
  statePending.delete(key);
  if(result)stateData.set(key,result);
  repaint();
  // A second district can be selected while its state file is in flight.
  // Refresh the latest district for that state, never the previous one.
  if(current?.state===key&&['stateSenate','stateHouse'].includes(current.layer))render();
 }
}
window.addEventListener('congressional-atlas:selection',e=>{onSelection(e.detail);});
repaint();
const initial=window.POLITICS_CONGRESSIONAL_ATLAS?.getSelection?.();
if(initial)onSelection(initial);
window.POLITICS_CONGRESSIONAL_POLITICAL=Object.freeze({getFederalStatus:()=>federalStatus});
})();
