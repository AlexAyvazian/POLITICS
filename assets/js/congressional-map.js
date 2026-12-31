/* Standalone Congressional Atlas: geographic boundaries and election-result interactions. */
(function(){
'use strict';
const $=id=>document.getElementById(id),d3=window.d3,states=window.GEO_STATES,model=window.CONGRESSIONAL_MODEL,partyModel=window.CONGRESSIONAL_POLITICAL_MODEL,schedule=window.POLITICS_ELECTION_SCHEDULE,stateLegResults=window.POLITICS_STATE_LEGISLATIVE_RESULTS;
const byFips=Object.fromEntries(states.map(s=>[s.fips,s])),byCode=Object.fromEntries(states.map(s=>[s.abbr,s]));
const layers={
 house:{title:'U.S. House districts',type:'district',id:0,vintage:'120th Congress · January 2026 Census boundaries'},
 stateSenate:{title:'State Senate districts',type:'district',id:9,vintage:'2024 Census legislative boundaries'},
 stateHouse:{title:'State House / Assembly districts',type:'district',id:10,vintage:'2024 Census legislative boundaries'},
 senate:{title:'U.S. Senate',type:'countyElection',vintage:'County election results'},
 governor:{title:'Governors',type:'countyElection',vintage:'County election results'},
 president:{title:'President',type:'countyElection',vintage:'County election results'}
};
const MAP_PAGES=Object.freeze({
 house:'congressional.html',stateSenate:'congressional-state-senate.html',
 stateHouse:'congressional-state-house.html',senate:'congressional-us-senate.html',
 governor:'congressional-governors.html',president:'congressional-president.html'
});
const layer=Object.hasOwn(MAP_PAGES,document.body.dataset.atlasMap)?document.body.dataset.atlasMap:'house';
const route=location.hash.replace(/^#/,'').split('/');
if(Object.hasOwn(MAP_PAGES,route[1])&&route[1]!==layer){
 location.replace(MAP_PAGES[route[1]]+location.hash);
 return;
}
const BOUNDARY_ASSETS='assets/data/congressional';
const svg=d3.select('#districtMap'),tip=$('congressTooltip'),cache=new Map();
const us=window.topojson.feature(window.US_ATLAS,window.US_ATLAS.objects.states).features.filter(f=>byFips[String(f.id).padStart(2,'0')]);
const nation=window.topojson.feature(window.US_ATLAS,window.US_ATLAS.objects.nation);
const countyFeatures=window.topojson.feature(window.US_ATLAS,window.US_ATLAS.objects.counties).features;
const legacyCountyFeatures=window.US_ATLAS.objects.legacyCounties?window.topojson.feature(window.US_ATLAS,window.US_ATLAS.objects.legacyCounties).features:[];
const countyGeo=window.GEO_UTIL;
const outlines=new Map(us.map(f=>[String(f.id).padStart(2,'0'),f]));
let state=null,district=null,selectedCounty=null,pendingCode=null,pendingGeoid=null,senateSeatClass=null,seq=0,root,zoom,home=d3.zoomIdentity,chosen=null,partyResolver=null;
const stateLegElectionData=new Map();
const stateName=()=>byCode[state]?.name||'United States';
const digits=()=>layer==='house'?2:3;
const currentCode=f=>model.districtCode(f.properties,layer);
function districtLabel(code,name){
 if(layer!=='house'&&name&&/[a-z]/i.test(name)&&String(name)!==String(code))return String(name);
 if(layer!=='house'&&/[a-z]/i.test(code||''))return 'District '+code;
 return model.districtDisplayName(layer,code);
}
function routeCode(value){
 const raw=String(value??'').trim().toUpperCase();
 if(/^\d{1,3}$/.test(raw)&&Number(raw)<10**digits())return String(Number(raw)).padStart(digits(),'0');
 if(layer!=='house'&&/^(?=.*[A-Z])[A-Z0-9-]{1,3}$/.test(raw)&&raw!=='ZZZ')return raw.replace(/^0+(?=[A-Z0-9])/,'');
 return null;
}
const houseRaceId=(stateCode,districtCode)=>{
 const district=String(districtCode??'');
 return stateCode+'-'+((district==='00'||district==='98')?'AL':String(Number(district)).padStart(2,'0'));
};
function houseElectionResult(stateCode,districtCode){
 if(!stateCode||districtCode===null||districtCode===undefined)return null;
 const id=houseRaceId(stateCode,districtCode);
 const cached=window.US_ELECTION_2026?.house?.[id];
 if(cached)return cached;
 // Non-voting delegate omitted from the 435 voting-seat source.
 if(id==='DC-AL')return {raceId:'DC-AL',state:'DC',electionDate:'2026-11-03',status:'called',title:'District of Columbia non-voting House delegate',winner:'Robert White',winnerParty:'democratic',mapParty:'democratic',source:'Ballotpedia / DC Board of Elections',sourceUrl:"https://ballotpedia.org/United_States_House_of_Representatives_election_in_the_District_of_Columbia%2C_2026",candidates:[{name:'Robert White',party:'democratic',partyCode:'D',outcome:'won',votes:157979,sharePct:87.8},{name:'Denise Rosado',party:'republican',partyCode:'R',votes:11583,sharePct:6.4},{name:'Kymone Freeman',party:'green',partyCode:'G',votes:10275,sharePct:5.7}],totalVotes:179837};
 return null;
}
function stateLegElectionResult(which,stateCode,districtCode,feature=null){
 if(!stateCode||districtCode===null||districtCode===undefined||!stateLegResults)return null;
 const aliases=feature?model.districtAliases(feature.properties,which):[districtCode];
 return stateLegResults.resolveAliases(stateLegElectionData.get(stateCode),which,aliases)||null;
}
const meta=(feature,fips)=>{
 const p=feature?.properties||{},code=feature?currentCode(feature):null;
 const id=fips||p.STATE||byCode[state]?.fips||null;
 const stateCode=byFips[id]?.abbr||null;
 const districtResult=layer==='house'&&code!==null?houseElectionResult(stateCode,code):null;
 const legislativeResult=['stateSenate','stateHouse'].includes(layer)&&code!==null?stateLegElectionResult(layer,stateCode,code,feature):null;
 const statewideResult=code===null&&['senate','governor','president'].includes(layer)?(layer==='senate'?selectedSenateRace(stateCode):electionFor(layer,stateCode)):null;
 const electionResult=districtResult||legislativeResult||statewideResult||null;
 return {scope:code===null?'state':'district',layer,state:stateCode,stateFips:id,
  district:code,districtName:code===null?null:p.BASENAME,geoid:code===null?id:String(p.GEOID),vintage:layers[layer].vintage,
  electionDate:electionResult?.electionDate||null,electionStatus:electionResult?.status||null,
  sourceUrl:electionResult?.pageUrl||electionResult?.sourceUrl||null,
  electionTitle:electionResult?.title||null,senateClass:layer==='senate'?electionResult?.senateClass||null:null,electionResult};
};
function scheduledResultYears(which,stateCode){
 const years=schedule?.resultYears?.(which,stateCode,2026);
 return Array.isArray(years)&&years.length?years:[2026,2025,2024,2023,2022,2020];
}
function raceYear(race){return Number(String(race?.electionDate||'').slice(0,4))||null;}
function electionByYear(which,stateCode,year){
 if(year===2026&&['senate','governor'].includes(which)){
  const race=window.US_ELECTION_2026?.[which]?.[stateCode]||null;
  if(race)return race;
 }
 const historical=window.POLITICS_ELECTION_RESULTS?.[which]?.[year]?.[stateCode]||
  window.US_ELECTION_HISTORY?.[which]?.[year]?.[stateCode]||null;
 if(historical)return historical;
 // Narrow legacy California fallback only. Alaska House-district election
 // geography is intentionally not used for county-equivalent drilldowns.
 if(stateCode==='CA'){
  if(which==='governor'){
   const race=window.CA_GOVERNOR_2026_RESULTS||null;
   if(race&&raceYear(race)===year)return race;
  }
  const race=window.STATEWIDE_ELECTION_RESULTS?.states?.CA?.[which]||null;
  if(race&&raceYear(race)===year)return race;
 }
 return null;
}
function electionFor(which,stateCode){
 if(!stateCode)return null;
 for(const year of scheduledResultYears(which,stateCode)){
  const race=electionByYear(which,stateCode,year);
  if(race)return race;
 }
 return null;
}
function senateSeatDefinitions(stateCode){
 const seats=schedule?.senateSeats?.(stateCode,2026);
 return Array.isArray(seats)?seats:[];
}
function senateSeatRace(stateCode,klass){
 const seat=senateSeatDefinitions(stateCode).find(row=>row.class===klass);
 if(!seat)return null;
 for(const year of seat.resultYears||[]){
  const raw=electionByYear('senate',stateCode,year);
  if(!raw)continue;
  let race=raw;
  if(Array.isArray(raw.races)&&raw.races.length){
   const wantsSpecial=Boolean(seat.latestWasSpecial&&year===seat.latestResultYear);
   race=raw.races.find(row=>Boolean(row?.special)===wantsSpecial)||raw.races[0];
  }
  return {...race,
   senateClass:seat.class,senateClassNumber:seat.classNumber,
   senateSpecial:Boolean(seat.latestWasSpecial&&year===seat.latestResultYear),
   electionYear:year,title:(race.title||'U.S. Senate')+' · Class '+seat.class};
 }
 return null;
}
function defaultSenateSeatClass(stateCode){
 const seats=senateSeatDefinitions(stateCode).slice().sort((a,b)=>
  (Number(b.latestResultYear)||0)-(Number(a.latestResultYear)||0)||
  Number(Boolean(b.latestWasSpecial))-Number(Boolean(a.latestWasSpecial))||
  a.classNumber-b.classNumber);
 return seats[0]?.class||null;
}
function selectedSenateRace(stateCode){
 const valid=senateSeatDefinitions(stateCode).some(row=>row.class===senateSeatClass);
 const klass=valid?senateSeatClass:defaultSenateSeatClass(stateCode);
 return senateSeatRace(stateCode,klass);
}
// U.S. Senate organizational caucus, not the party printed on the ballot.
// Official Senate Daily Press: https://www.dailypress.senate.gov/on-the-floor/senate-facts/
const SENATE_CAUCUS_EVIDENCE=Object.freeze([
 {state:'VT',names:['BERNIE SANDERS','BERNARD SANDERS'],caucus:'democratic'},
 {state:'ME',names:['ANGUS KING','ANGUS S KING','ANGUS S KING JR','ANGUS KING JR'],caucus:'democratic'}
]);
function senateCaucusParty(race,stateCode){
 const party=legendParty(race,'senate',stateCode);
 if(['democratic','republican','pending'].includes(party))return party;
 if(party!=='other'&&party!=='independent')return 'unknown';
 const explicit=String(race.caucus||race.winnerCaucus||'').toLowerCase();
 if(['democratic','republican'].includes(explicit))return explicit;
 const name=String(race.winner||'').toUpperCase().replace(/[^A-Z0-9 ]/g,'').replace(/\s+/g,' ').trim();
 return SENATE_CAUCUS_EVIDENCE.find(row=>row.state===stateCode&&row.names.includes(name))?.caucus||'unknown';
}
function senateStateParty(stateCode){
 const seats=senateSeatDefinitions(stateCode);
 if(seats.length!==2)return 'unknown';
 const races=seats.map(seat=>senateSeatRace(stateCode,seat.class));
 const parties=races.map(race=>senateCaucusParty(race,stateCode));
 if(parties.includes('pending'))return 'pending';
 if(parties.some(party=>!['democratic','republican'].includes(party)))return 'unknown';
 return parties[0]===parties[1]?parties[0]:'split';
}
function countyElectionResult(which,stateCode,countyFips){
 const race=which==='senate'?selectedSenateRace(stateCode):electionFor(which,stateCode);
 const unit=race?.units?.[countyFips]||race?.counties?.[countyFips]||null;
 return /^house district$/i.test(String(unit?.kind||''))?null:unit;
}
function nationalStateParty(which,stateCode){
 if(which==='president')return window.US_PRESIDENT_2024_STATE_WINNERS?.states?.[stateCode]||'unknown';
 if(which==='senate')return senateStateParty(stateCode);
 return legendParty(electionFor(which,stateCode),which,stateCode);
}
function status(text){$('congressLoading').hidden=!text;$('congressLoading').textContent=text||'';}
function tipOff(){tip.hidden=true;}
function tipOn(e,text){tip.textContent=text;tip.hidden=false;tip.style.left=Math.max(6,Math.min(innerWidth-300,e.clientX+12))+'px';tip.style.top=Math.max(6,Math.min(innerHeight-75,e.clientY+12))+'px';}
function announce(data){chosen=data;window.dispatchEvent(new CustomEvent('congressional-atlas:selection',{detail:data}));}
function deselect(emit=false){
 district=null;selectedCounty=null;chosen=null;$('districtSelection').hidden=true;
 if(root)root.selectAll('.atlasFeature').attr('data-active',null);
 if(emit)announce(null);
}
function selectFeature(feature){
 district=feature;selectedCounty=null;
 root.selectAll('.atlasFeature').attr('data-active',f=>f.properties?.GEOID===feature.properties.GEOID?'true':null);
 display(meta(feature));hash();
}
function countyMeta(feature,result,race){
 const countyFips=String(feature.id).padStart(5,'0');
 return {
  scope:'county',layer,state,stateFips:byCode[state]?.fips||null,countyFips,
  countyName:countyGeo.countyName(feature),geoid:countyFips,
  electionDate:race?.electionDate||null,electionStatus:race?.status||'unavailable',
  sourceUrl:race?.sourceUrl||null,electionTitle:race?.title||layers[layer].title,
  electionResult:result||null,vintage:layers[layer].vintage
 };
}
function selectCounty(feature,result,race){
 selectedCounty=feature;district=null;
 const id=String(feature.id).padStart(5,'0');
 root.selectAll('.atlasFeature').attr('data-active',f=>String(f.id).padStart(5,'0')===id?'true':null);
 display(countyMeta(feature,result,race));hash();
}
function display(data){
 $('districtSelection').hidden=false;
 const delegate=data.scope==='district'&&layer==='house'&&data.state==='DC'&&data.district==='98';
 const atLarge=data.scope==='district'&&layer==='house'&&(data.district==='00'||delegate);
 const county=data.scope==='county';
 $('selectionType').textContent=county?
  ('COUNTY RESULT · '+String(data.electionTitle||layers[layer].title).toUpperCase()):
  delegate?'AT-LARGE D.C. DELEGATE DISTRICT':
  atLarge?'AT-LARGE U.S. HOUSE DISTRICT':
  data.scope==='district'?layers[layer].title.toUpperCase():'STATEWIDE GEOGRAPHY';
 $('selectionName').textContent=county?
  (byCode[data.state]?.name+' · '+data.countyName):
  byCode[data.state]?.name+(data.scope==='district'?' · '+districtLabel(data.district,data.districtName):'');
 const result=data.electionResult;
 const electionYear=String(data.electionDate||'').slice(0,4);
 const districtElection=data.scope==='district'&&['house','stateSenate','stateHouse'].includes(layer)?
  (result?.winner?' · '+(electionYear||'Election')+' winner: '+result.winner:
   result?.leader?' · '+(electionYear||'Election')+': '+result.leader:
   ' · election result unavailable'):'';
 const senateState=data.scope==='state'&&layer==='senate'&&data.senateClass;
 $('selectionGeoid').textContent=county?
  ('County FIPS: '+data.countyFips+(result?.winner?' · '+result.winner+' won this county':' · County result unavailable')):
  senateState?
  ('State FIPS: '+data.geoid+' · Class '+data.senateClass+
   (result?.winner?' · '+String(data.electionDate||'').slice(0,4)+' winner: '+result.winner:
    result?.leader?' · '+String(data.electionDate||'').slice(0,4)+' leader: '+result.leader:' · Result unavailable')):
  'GEOID: '+data.geoid+districtElection+(delegate?' · D.C. elects a non-voting delegate.':atLarge?' · The entire state is one congressional district.':'');
 announce(data);
}
function hash(){
 const detail=layer==='senate'&&state?senateSeatClass:(district?currentCode(district):null);
 try{history.replaceState(null,'','#'+[state||'US',layer,detail].filter(Boolean).join('/'));}catch{}
}
const LEGEND_ITEMS=Object.freeze({
 house:[['dem','Democratic'],['rep','Republican'],['independent','Independent'],['pending','Uncalled']],
 stateSenate:[['dem','Democratic'],['rep','Republican'],['independent','Independent'],['nonpartisan','Non Partisan'],['vacant','Vacant'],['pending','Uncalled']],
 stateHouse:[['dem','Democratic'],['rep','Republican'],['independent','Independent'],['vacant','Vacant'],['pending','Uncalled / mixed / transition'],['unicameral','Unicameral']],
 senate:[['dem','Democratic'],['rep','Republican'],['split','Split Control'],['pending','Uncalled']],
 governor:[['dem','Democratic'],['rep','Republican'],['independent','Independent'],['pending','Uncalled']],
 president:[['dem','Democratic'],['rep','Republican'],['pending','Uncalled']]
});
function updateLegend(){
 const legend=$('atlasPartyLegend');
 if(!legend)return;
 legend.setAttribute('aria-label',layers[layer].title+' color key');
 legend.innerHTML=LEGEND_ITEMS[layer].map(([key,label])=>
  '<span class="atlasLegendPair"><i class="atlasPartySwatch '+key+'" aria-hidden="true"></i> '+label+'</span>').join('');
}
// Do not equate missing data, third-party results or multi-member splits with Independents.
// Party evidence restores labels discarded by condensed source caches. Match exact contest date and person; never apply to a new winner.
const PARTY_EVIDENCE=[
 [
  "AL",
  "stateSenate",
  "Jesse Battles",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/Alabama_State_Senate_District_10"
 ],
 [
  "AK",
  "stateSenate",
  "Bryce Edgmon",
  "2026-11-03",
  "independent",
  "https://alaskabeacon.com/voter-guides/contests/senate-district-s-2026-state-senate/"
 ],
 [
  "AK",
  "stateHouse",
  "Rebecca Himschoot",
  "2026-11-03",
  "independent",
  "https://ballot-access.org/2026/11/19/eight-independents-elected-to-alaska-legislature/"
 ],
 [
  "AK",
  "stateHouse",
  "Kathy C. Simpler",
  "2026-11-03",
  "independent",
  "https://ballot-access.org/2026/11/19/eight-independents-elected-to-alaska-legislature/"
 ],
 [
  "AK",
  "stateHouse",
  "Brent Johnson",
  "2026-11-03",
  "independent",
  "https://ballot-access.org/2026/11/19/eight-independents-elected-to-alaska-legislature/"
 ],
 [
  "AK",
  "stateHouse",
  "Ky Holland",
  "2026-11-03",
  "independent",
  "https://ballot-access.org/2026/11/19/eight-independents-elected-to-alaska-legislature/"
 ],
 [
  "AK",
  "stateHouse",
  "Calvin R. Schrage",
  "2026-11-03",
  "independent",
  "https://ballot-access.org/2026/11/19/eight-independents-elected-to-alaska-legislature/"
 ],
 [
  "AK",
  "stateHouse",
  "Alyse S. Galvin",
  "2026-11-03",
  "independent",
  "https://ballot-access.org/2026/11/19/eight-independents-elected-to-alaska-legislature/"
 ],
 [
  "AK",
  "stateHouse",
  "Joy Cottle",
  "2026-11-03",
  "independent",
  "https://ballot-access.org/2026/11/19/eight-independents-elected-to-alaska-legislature/"
 ],
 [
  "HI",
  "stateHouse",
  "Pa'ele Kiakona",
  "2026-11-03",
  "green",
  "https://ballotpedia.org/Hawaii_House_of_Representatives_District_14"
 ],
 [
  "MA",
  "stateHouse",
  "Susannah M. Whipps",
  "2026-11-03",
  "independent",
  "https://www.sec.state.ma.us/divisions/elections/research-and-statistics/2026-state-election-candidates.htm"
 ],
 [
  "ME",
  "stateHouse",
  "Shawn Saindon",
  "2026-11-03",
  "independent",
  "https://speaker.maine.gov/house/HouseActivities/HouseCalendarDetails/699"
 ],
 [
  "ME",
  "stateHouse",
  "Clinton E. Collamore",
  "2026-11-03",
  "independent",
  "https://speaker.maine.gov/house/HouseActivities/HouseCalendarDetails/699"
 ],
 [
  "ME",
  "stateHouse",
  "Sharon C. Frost",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/Maine_House_of_Representatives_District_58"
 ],
 [
  "MS",
  "stateSenate",
  "Lane Taylor",
  "2025-04-15",
  "republican",
  "https://ballotpedia.org/Mississippi_State_Legislature"
 ],
 [
  "MS",
  "stateSenate",
  "Justin Pope",
  "2025-12-02",
  "democratic",
  "https://ballotpedia.org/Justin_Pope"
 ],
 [
  "MS",
  "stateSenate",
  "Kamesha Mumford",
  "2025-12-02",
  "democratic",
  "https://ballotpedia.org/Kamesha_Mumford"
 ],
 [
  "MS",
  "stateHouse",
  "Perry Van Bailey",
  "2025-04-22",
  "republican",
  "https://ballotpedia.org/Mississippi_House_of_Representatives"
 ],
 [
  "MS",
  "stateHouse",
  "Otha Williams III",
  "2025-11-04",
  "democratic",
  "https://ballotpedia.org/Mississippi_House_of_Representatives"
 ],
 [
  "MS",
  "stateHouse",
  "Shanda Yates",
  "2023-11-07",
  "independent",
  "https://ballotpedia.org/Shanda_Yates"
 ],
 [
  "MS",
  "stateHouse",
  "Melissa Sullivan",
  "2026-12-01",
  "independent",
  "https://www.sos.ms.gov/content/CandidateQualifying/default.aspx"
 ],
 [
  "MS",
  "stateHouse",
  "Gregory Elliott",
  "2025-04-22",
  "democratic",
  "https://ballotpedia.org/Gregory_Elliott"
 ],
 [
  "MS",
  "stateHouse",
  "Angela Cockerham",
  "2023-11-07",
  "independent",
  "https://ballotpedia.org/Angela_Cockerham"
 ],
 [
  "NC",
  "stateHouse",
  "April Montgomery",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/North_Carolina_state_legislative_election_results%2C_2026"
 ],
 [
  "OR",
  "stateSenate",
  "Wlnsvey Campos",
  "2024-11-05",
  "democratic",
  "https://ballotpedia.org/Wlnsvey_Campos"
 ],
 [
  "RI",
  "stateHouse",
  "Allan W. Fung",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/Allan_Fung"
 ],
 [
  "TN",
  "stateHouse",
  "John Bradley",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/Tennessee_House_of_Representatives_District_93"
 ],
 [
  "UT",
  "stateHouse",
  "PATRICK BELMONT",
  "2026-11-03",
  "independent",
  "https://vote.utah.gov/2026-candidate-filings/"
 ],
 [
  "UT",
  "stateHouse",
  "SERGIO SOTELO",
  "2026-11-03",
  "independent",
  "https://vote.utah.gov/2026-candidate-filings/"
 ],
 [
  "VT",
  "stateHouse",
  "JED LIPSKY",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/Vermont_election_results%2C_2026"
 ],
 [
  "VT",
  "stateHouse",
  "LAURA SIBILIA",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/Vermont_election_results%2C_2026"
 ],
 [
  "VT",
  "stateHouse",
  "ADAM HOWARD",
  "2026-11-03",
  "independent",
  "https://ballotpedia.org/Vermont_election_results%2C_2026"
 ]
];
function verifiedPartyEvidence(result,which,stateCode){
 const name=result?.winner||result?.leader;
 return PARTY_EVIDENCE.find(([st,l,n,d])=>st===stateCode&&l===which&&n===name&&d===result?.electionDate)||null;
}
function legendParty(result,which,stateCode){
 if(!result)return 'unknown';
 const raw=String(result.mapParty||result.party||'').toLowerCase();
 if(raw==='pending'||['pending','uncalled','counting'].includes(result.status))return 'pending';
 // Certification metadata is not a race-call indicator. Only explicit pending flags are yellow.
 if(which==='stateSenate'&&stateCode==='NE')return 'nonpartisan';
 if(['democratic','republican'].includes(raw))return raw;
 if(raw==='other'){
  const evidence=verifiedPartyEvidence(result,which,stateCode);
  if(evidence)return evidence[4];
 }
 if(raw==='split'){
  if(which==='senate')return 'split';
  const selected=(result.candidates||[]).filter(c=>c.winner===true||c.outcome==='won'||result.winners?.includes(c.name)||result.leaders?.includes(c.name));
  const parties=new Set(selected.map(c=>String(c.party||'').toLowerCase()));
  return parties.size===2&&parties.has('democratic')&&parties.has('republican')?'mixed':'mixedUnspecified';
 }
 const name=result.winner||result.leader;
 const winner=result.candidates?.find(c=>c.name===name||c.winner===true||c.outcome==='won');
 const code=String(winner?.partyCode||winner?.party||result.winnerPartyCode||result.leaderPartyCode||result.winnerParty||result.leaderParty||raw).trim().toLowerCase();
 if(['i','ind','independent'].includes(code)||raw==='independent')return ['house','stateSenate','stateHouse','governor'].includes(which)?'independent':'other';
 if(['np','npa','nonpartisan','non-partisan','non partisan'].includes(code)||raw==='nonpartisan')return which==='stateSenate'?'nonpartisan':'other';
 return raw==='other'?'other':'unknown';
}
// Election status and current officeholder status are independent. The election
// map shows yellow for a still-uncalled race, even if the office is currently
// vacant. White requires a current, source-confirmed vacancy.
function legislativeMapParty(result,which,stateCode,vacancy){
 const party=legendParty(result,which,stateCode);
 if(party==='pending')return 'pending';
 // State House uses yellow for unresolved party composition and vacant-seat transitions.
 // Keep the election and officeholder records intact; these are display categories only.
 if(which==='stateHouse'&&party==='mixedUnspecified')return 'mixedUnspecified';
 if(which==='stateHouse'&&vacancy?.status==='vacant'&&Number(result?.year)===2026&&['democratic','republican','independent'].includes(party))return 'transition';
 if(vacancy?.status==='vacant')return 'vacant';
 if(which==='stateSenate'&&stateCode==='NE'&&!result)return 'nonpartisan';
 return party;
}
function updateAtlasInstruction(){
 const instruction=$('atlasInstruction'),viewport=$('atlasViewport');
 let text='';
 if(!state&&layer==='stateSenate')text='Choose a state to view its state senate districts. Or select a district directly.';
 else if(!state&&layer==='stateHouse')text='Choose a state to view its state house / assembly districts. Or select a district directly.';
 instruction.textContent=text;
 instruction.hidden=!text;
 viewport.classList.toggle('hasInstruction',Boolean(text));
}
function updateSenateSeatTabs(){
 const box=$('senateSeatTabs');
 if(!box)return;
 if(layer!=='senate'||!state){
  box.hidden=true;box.innerHTML='';return;
 }
 const seats=senateSeatDefinitions(state);
 if(!seats.length){box.hidden=true;box.innerHTML='';return;}
 if(!seats.some(seat=>seat.class===senateSeatClass))senateSeatClass=defaultSenateSeatClass(state);
 box.hidden=false;
 box.innerHTML=seats.map(seat=>
  '<button type="button" data-senate-class="'+seat.class+'" aria-pressed="'+String(seat.class===senateSeatClass)+'">'+
  'Class '+seat.class+' · '+(seat.latestResultYear||'result unavailable')+(seat.latestWasSpecial?' special':'')+
  '</button>').join('');
 box.querySelectorAll('[data-senate-class]').forEach(button=>
  button.addEventListener('click',()=>chooseSenateSeat(button.dataset.senateClass)));
}
function ui(){
 updateLegend();
 updateAtlasInstruction();
 updateSenateSeatTabs();
 $('congressState').value=state||'';
 $('congressBack').hidden=!state;
 $('districtMapLabel').textContent=stateName()+' · '+layers[layer].title;
 if(!state&&layer==='house')$('districtVintage').textContent=
  (window.POLITICS_TERMS.past119()?'120th Congress':'Incoming 120th Congress')+' · 2026 House election results';
 else if(!state&&layer==='senate')$('districtVintage').textContent='U.S. Senate seats · latest completed election for each seat class';
 else if(!state&&layer==='governor')$('districtVintage').textContent='Most recent governor election by state · 2026 / 2025 / 2024 / 2023 cycles';
 else if(!state&&layer==='president')$('districtVintage').textContent='2024 presidential statewide winner';
 else if(!state&&['stateSenate','stateHouse'].includes(layer))$('districtVintage').textContent='Most recent election by district · '+layers[layer].vintage;
 else if(state&&(layer==='stateSenate'||layer==='stateHouse')){
  const info=schedule?.scheduleFor?.(layer,state,2026);
  if(info?.latestRegularYear){
   const cycle=info.staggered?info.latestRegularYear+' + prior district cycle':String(info.latestRegularYear);
   $('districtVintage').textContent='Regular election schedule: '+cycle+(info.nextRegularYear?' · next '+info.nextRegularYear:'');
  }else $('districtVintage').textContent=layers[layer].vintage;
 }else $('districtVintage').textContent=layers[layer].vintage;
 document.querySelectorAll('[data-atlas-layer]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.atlasLayer===layer)));
}
function syncDistrictLabels(k){
 if(!root)return;
 const inv=1/Math.max(.001,k);
 root.selectAll('.atlasDistrictLabel')
  .attr('transform',function(){return 'translate('+this.getAttribute('data-x')+','+this.getAttribute('data-y')+') scale('+inv+')';});
}
function partyForFeature(feature){
 const props=feature?.properties||{};
 const isState=feature?.id!==undefined&&!props.GEOID;
 const fips=isState?String(feature.id).padStart(2,'0'):String(props.STATE||'').padStart(2,'0');
 const code=byFips[fips]?.abbr;
 if(!code)return 'unknown';
 if(layer==='house'&&!isState){
  return legendParty(houseElectionResult(code,currentCode(feature)),layer,code);
 }
 if(['stateSenate','stateHouse'].includes(layer)){
  if(isState)return layer==='stateHouse'&&code==='NE'?'unicameral':'unknown';
  const vacancy=partyModel.verifiedVacancy(window.POLITICS_VERIFIED_VACANCIES,{layer,state:code,district:currentCode(feature)});
  const result=stateLegElectionResult(layer,code,currentCode(feature),feature);
  return legislativeMapParty(result,layer,code,vacancy);
 }
 if(layers[layer].type==='countyElection'&&isState)return nationalStateParty(layer,code);
 if(typeof partyResolver!=='function')return 'unknown';
 const result=partyResolver({layer,state:code,scope:isState?'state':'district',district:isState?null:currentCode(feature)});
 return ['democratic','republican','other','split','vacant','pending'].includes(result)?result:'unknown';
}
function paintPartyColors(){
 if(!root)return;
 root.selectAll('.atlasFeature:not(.atlasCounty):not(.atlasElectionDistrict)').attr('data-party',partyForFeature);
}
function canvas(){
 const mapElement=svg.node();
 const w=Math.max(1,mapElement.clientWidth),h=Math.max(1,mapElement.clientHeight);
 svg.attr('viewBox','0 0 '+w+' '+h).selectAll('*').remove();
 const mixed=svg.append('defs').append('pattern').attr('id','atlasMixedParty').attr('patternUnits','userSpaceOnUse').attr('width',8).attr('height',8).attr('patternTransform','rotate(45)');
 mixed.append('rect').attr('width',8).attr('height',8).attr('fill','#2466d3');
 mixed.append('rect').attr('width',4).attr('height',8).attr('fill','#c43c49');
 const unspecified=svg.append('defs').append('pattern').attr('id','atlasMixedUnspecified').attr('patternUnits','userSpaceOnUse').attr('width',8).attr('height',8).attr('patternTransform','rotate(45)');
 unspecified.append('rect').attr('width',8).attr('height',8).attr('fill','#8970c3');
 unspecified.append('rect').attr('width',4).attr('height',8).attr('fill','#c8cdd3');
 root=svg.append('g');
 zoom=d3.zoom().scaleExtent([1,12]).on('zoom',e=>{root.attr('transform',e.transform);syncDistrictLabels(e.transform.k);});
 svg.call(zoom).on('dblclick.zoom',null);
 home=d3.zoomIdentity;svg.call(zoom.transform,home);
 return {w,h};
}
function name(f,isState){
 const s=byFips[String(isState?f.id:f.properties?.STATE).padStart(2,'0')];
 if(isState)return s?.name||'State';
 const base=(s?.name||stateName())+' · '+layers[layer].title+' · '+districtLabel(currentCode(f),f.properties.BASENAME);
 if(layer==='house'){
  const result=houseElectionResult(s?.abbr,currentCode(f));
  return base+(result?.winner?' · '+result.winner+' won':result?.leader?' · uncalled · '+result.leader+' leads':' · result unavailable');
 }
 if(['stateSenate','stateHouse'].includes(layer)){
  const result=stateLegElectionResult(layer,s?.abbr,currentCode(f),f);
  const year=String(result?.electionDate||'').slice(0,4);
  return base+(result?.winner?' · '+(year?year+' ':'')+result.winner+' won':result?.leader?' · '+(year?year+' ':'')+result.leader:' · election result unavailable');
 }
 return base;
}
function plot(features,path,isState,group=root){
 group.selectAll('path').data(features,f=>f.properties?.GEOID||f.id).join('path')
  .attr('d',path).attr('class','atlasFeature'+(isState?' atlasState':''))
  .attr('data-party',partyForFeature)
  .attr('role','button').attr('tabindex',0)
  .attr('aria-label',f=>name(f,isState))
  .on('mousemove',(e,f)=>tipOn(e,name(f,isState))).on('mouseleave',tipOff)
  .on('click',(e,f)=>pick(f,isState))
  .on('keydown',(e,f)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(f,isState);}});
}
function pick(f,isState){
 if(isState){
  const s=byFips[String(f.id).padStart(2,'0')];if(!s)return;
  if(state===s.abbr){display(meta(null,s.fips));return;}
  chooseState(s.abbr);return;
 }
 const s=byFips[String(f.properties?.STATE).padStart(2,'0')];if(!s)return;
 if(!state){chooseState(s.abbr,{geoid:f.properties.GEOID});return;}
 selectFeature(f);
}
function fitNationalRoot(w,h){
 const path=d3.geoPath(),box=path.bounds(nation);
 const scale=Math.min((w-48)/(box[1][0]-box[0][0]),(h-48)/(box[1][1]-box[0][1]));
 const tx=w/2-scale*(box[0][0]+box[1][0])/2,ty=h/2-scale*(box[0][1]+box[1][1])/2;
 home=d3.zoomIdentity.translate(tx,ty).scale(scale);
 zoom.scaleExtent([scale,Math.max(scale*12,12)]);svg.call(zoom.transform,home);
 return path;
}
function nationalStates(){
 const {w,h}=canvas(),path=fitNationalRoot(w,h);
 plot(us,path,true);
}
function stateOutline(){
 const f=outlines.get(byCode[state]?.fips);if(!f){nationalStates();return;}
 const {w,h}=canvas();
 const projection=d3.geoIdentity().fitExtent([[33,33],[w-33,h-33]],f);
 plot([f],d3.geoPath(projection),true);
}
function countyElectionMap(){
 const stateRecord=byCode[state],outline=outlines.get(stateRecord?.fips);
 if(!stateRecord||!outline){nationalStates();return;}
 const race=layer==='senate'?selectedSenateRace(state):electionFor(layer,state);
 const features=countyGeo.countiesForElection(countyFeatures,legacyCountyFeatures,stateRecord.fips,race?.units||race?.counties||{});
 const {w,h}=canvas();
 const projection=d3.geoIdentity().fitExtent([[33,33],[w-33,h-33]],outline);
 const path=d3.geoPath(projection);
 root.selectAll('path.atlasCounty').data(features,f=>String(f.id).padStart(5,'0')).join('path')
  .attr('d',path)
  .attr('class','atlasFeature atlasCounty')
  .attr('data-party',f=>layer==='senate'?senateCaucusParty(countyElectionResult(layer,state,String(f.id).padStart(5,'0')),state):legendParty(countyElectionResult(layer,state,String(f.id).padStart(5,'0')),layer,state))
  .attr('data-election-party',f=>countyElectionResult(layer,state,String(f.id).padStart(5,'0'))?.mapParty||countyElectionResult(layer,state,String(f.id).padStart(5,'0'))?.party||'unknown')
  .attr('role','button').attr('tabindex',0)
  .attr('aria-label',f=>{
   const result=countyElectionResult(layer,state,String(f.id).padStart(5,'0'));
   return countyGeo.countyName(f)+(result?.winner?' · county winner '+result.winner:' · result unavailable');
  })
  .on('mousemove',(e,f)=>{
   const result=countyElectionResult(layer,state,String(f.id).padStart(5,'0'));
   tipOn(e,countyGeo.countyName(f)+(result?.winner?' · '+result.winner+' won':' · result unavailable'));
  })
  .on('mouseleave',tipOff)
  .on('click',(e,f)=>selectCounty(f,countyElectionResult(layer,state,String(f.id).padStart(5,'0')),race))
  .on('keydown',(e,f)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectCounty(f,countyElectionResult(layer,state,String(f.id).padStart(5,'0')),race);}});
 if(race){
  const date=race.electionDate||'date unavailable';
  const statusLabel=['pending','counting','uncalled'].includes(race.status)||race.mapParty==='pending'?'Uncalled · ':'';
  const unitCount=features.filter(f=>countyElectionResult(layer,state,String(f.id).padStart(5,'0'))).length;
  if(state==='AK'&&!unitCount){
   $('districtMapLabel').textContent='Alaska · '+race.title+' · Borough/census-area results unavailable';
   $('districtVintage').textContent=date+' · '+statusLabel+'Statewide result';
   status('Alaska borough/census-area results are not available from the loaded election source. State House districts are not substituted for county-equivalent geography.');
  }else{
   $('districtMapLabel').textContent=stateName()+' · '+race.title+' · County results';
   $('districtVintage').textContent=date+' · '+statusLabel+'County results';
   if(race.status==='pending'||!unitCount)status('County election results have not been published to this map yet.');
   else status('');
  }
 }else{
  const expected=schedule?.latestRegularYear?.(layer,state,2026)||null;
  $('districtMapLabel').textContent=stateName()+' · '+layers[layer].title+' · County results unavailable';
  $('districtVintage').textContent=expected?'Most recent scheduled election: '+expected+' · county results not yet imported':'County boundaries shown · Election results unavailable for this state';
  status('County election results are not yet available for '+stateName()+(expected?' for its '+expected+' '+layers[layer].title+' election.':'.'));
 }
 display(meta(null,stateRecord.fips));
}
function alaskaProjection(w,h,fc,count){
 return d3.geoConicEqualArea()
  .parallels([55,65])
  .rotate([154,0])
  .center([0,58.5])
  .fitExtent(model.districtViewport(w,h,count),fc);
}
function polygons(data,national){
 const {w,h}=canvas();
 const features=data.features.filter(f=>f.geometry?.coordinates?.length&&byFips[String(f.properties?.STATE)]&&currentCode(f)!==null);
 if(!features.length){status('No districts exist for this legislative chamber in the selected state.');return;}
 const fc={type:'FeatureCollection',features};
 let path,labelFeatures=features;
 if(state==='HI'&&!national){
  const {main,northwest}=model.splitHawaiiIslands(fc);
  if(main.features.length&&northwest.features.length){
   const mainProjection=d3.geoMercator().fitExtent(
    [[Math.max(50,w*.085),Math.max(72,h*.13)],[w-Math.max(50,w*.085),h-Math.max(57,h*.11)]],main);
   path=d3.geoPath(mainProjection);
   const mainGroup=root.append('g').attr('class','atlasHawaiiMain');
   plot(main.features,path,false,mainGroup);labelFeatures=main.features;
   const insetWidth=Math.min(285,Math.max(92,w*.27));
   const ix=w-insetWidth-23,iy=64,ih=Math.min(125,Math.max(74,h*.22));
   const insetGroup=root.append('g').attr('class','atlasHawaiiInset');
   insetGroup.append('rect').attr('class','atlasHawaiiInsetFrame')
    .attr('x',ix-9).attr('y',iy-25).attr('width',insetWidth+18).attr('height',ih+35).attr('rx',12);
   insetGroup.append('text').attr('class','atlasHawaiiInsetLabel').attr('x',ix).attr('y',iy-9).text('NORTHWESTERN ISLANDS');
   const remoteProjection=d3.geoMercator().fitExtent([[ix+9,iy+9],[ix+insetWidth-9,iy+ih-9]],northwest);
   plot(northwest.features,d3.geoPath(remoteProjection),false,insetGroup);
  }
 }
 if(!path){
  if(national){
   const projection=d3.geoAlbersUsa().scale(1300).translate([487.5,305]);
   path=d3.geoPath(projection);
   const outlinePath=fitNationalRoot(w,h);
   if(['stateSenate','stateHouse'].includes(layer))plot(us,outlinePath,true);
   const clipId='atlasNationalLandClip';
   const defs=svg.append('defs');
   defs.append('clipPath').attr('id',clipId).attr('clipPathUnits','userSpaceOnUse')
    .append('path').datum(nation).attr('d',d3.geoPath());
   const districtGroup=root.append('g').attr('class','atlasNationalDistricts').attr('clip-path','url(#'+clipId+')');
   plot(features,path,false,districtGroup);
   root.append('path').datum(nation).attr('class','atlasNationalLandOutline').attr('d',d3.geoPath());
  }else{
   const projection=state==='AK'?alaskaProjection(w,h,fc,features.length):d3.geoMercator();
   if(state!=='AK')projection.fitExtent(model.districtViewport(w,h,features.length),fc);
   path=d3.geoPath(projection);plot(features,path,false);
  }
 }
 if(!national){
  root.selectAll('.atlasDistrictLabel').data(labelFeatures.filter(f=>path.area(f)>190)).join('text')
   .attr('class','atlasDistrictLabel').attr('data-x',f=>path.centroid(f)[0]).attr('data-y',f=>path.centroid(f)[1])
   .text(f=>partyModel.districtMarker(layer,currentCode(f)));
  syncDistrictLabels(d3.zoomTransform(svg.node()).k);
 }
 if(!national&&layer==='house'&&features.length===1){
  $('districtMapLabel').textContent=stateName()+(state==='DC'?' · 1 at-large delegate district':' · 1 at-large U.S. House district');
  selectFeature(features[0]);return;
 }
 if(!national&&(pendingCode||pendingGeoid)){
  const match=features.find(f=>currentCode(f)===pendingCode||String(f.properties.GEOID)===pendingGeoid);
  pendingCode=null;pendingGeoid=null;if(match){status('');selectFeature(match);return;}
  status('No matching district in this state. Check the district name or number.');
 }
 if(!national&&state&&['stateSenate','stateHouse'].includes(layer)){
  const years=[...new Set(features.map(f=>stateLegElectionResult(layer,state,currentCode(f),f)?.year).filter(Boolean))].sort((a,b)=>b-a);
  if(years.length)$('districtVintage').textContent='Most recent district election results · '+years.join(' / ')+' · specials override regular cycles';
 }
 if(!national&&state){
  if(district){
   const match=features.find(f=>f.properties?.GEOID===district.properties?.GEOID);
   if(match){selectFeature(match);return;}
  }
  display(meta(null,byCode[state].fips));
 }
}
function boundaryAsset(fips,which=layer){return fips?BOUNDARY_ASSETS+'/'+which+'/'+fips+'.geojson':BOUNDARY_ASSETS+'/US-'+which+'.geojson';}
async function geojson(url){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),30000);
 try{
  const r=await fetch(url,{credentials:'same-origin',cache:'default',headers:{Accept:'application/json'},signal:c.signal});
  if(!r.ok)throw Error('HTTP '+r.status);
  const data=await r.json();
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))throw Error('Bad geographic response');
  return data;
 }finally{clearTimeout(timer);}
}
async function loadStateLegislativeElection(stateCode){
 if(!stateLegResults||stateLegElectionData.has(stateCode))return;
 try{
  const electionData=await stateLegResults.loadState(stateCode);
  if(electionData)stateLegElectionData.set(stateCode,electionData);
 }catch(error){/* Districts remain unknown rather than using chamber control. */}
}
async function nationalLegislativeBoundaries(which,onProgress=()=>{},isCurrent=()=>true){
 const eligible=states.filter(s=>s.abbr!=='DC'&&!(which==='stateHouse'&&s.abbr==='NE'));
 const features=[],missingStates=[];
 // Prefer a compact national snapshot; state files are the transitional fallback.
 try{
  const data=await geojson(boundaryAsset(null,which));
  if(data.features.length<(which==='stateSenate'?1900:4700))throw Error('Incomplete national snapshot');
  await Promise.all(eligible.map(s=>loadStateLegislativeElection(s.abbr)));
  return {type:'FeatureCollection',features:data.features,missingStates:[]};
 }catch(error){/* Fall back to independently loaded state boundaries. */}
 let next=0,finished=0;
 async function worker(){
  while(next<eligible.length&&isCurrent()){
   const stateRecord=eligible[next++];
   let item;
   try{
    const [data]=await Promise.all([
     geojson(boundaryAsset(stateRecord.fips,which)),
     loadStateLegislativeElection(stateRecord.abbr)
    ]);
    const valid=data.features.filter(f=>f.geometry?.coordinates?.length&&
     String(f.properties?.STATE)===stateRecord.fips&&model.districtCode(f.properties,which)!==null);
    item={state:stateRecord.abbr,features:valid};
   }catch(error){item={state:stateRecord.abbr,features:[]};}
   if(!isCurrent())return;
   if(item.features.length)features.push(...item.features);
   else missingStates.push(item.state);
   onProgress({type:'FeatureCollection',features:[...features],missingStates:[...missingStates]},++finished,eligible.length);
  }
 }
 await Promise.all(Array.from({length:6},worker));
 return {type:'FeatureCollection',features,missingStates};
}
async function refresh(){
 const turn=++seq;ui();tipOff();deselect();
 if(layers[layer].type==='countyElection'){
  if(state){countyElectionMap();hash();return;}
  nationalStates();status('');hash();return;
 }
 if(state)stateOutline();else nationalStates();
 const legislative=['stateSenate','stateHouse'].includes(layer);
 if(state&&legislative){
  status('Loading election results for '+stateName()+'…');
  await loadStateLegislativeElection(state);
  if(turn!==seq)return;
 }
 const key=layer+'|'+(state||'US');
 if(cache.has(key)&&!cache.get(key).missingStates?.length){status('');polygons(cache.get(key),!state);hash();return;}
 status(state?'Loading official '+layers[layer].title+'…':'Loading national '+layers[layer].title+'…');
 try{
  const fips=state?byCode[state].fips:null;
  const data=!state&&legislative?await nationalLegislativeBoundaries(layer,(partial,finished,total)=>{
   if(turn!==seq)return;
   if(partial.features.length){
    const collection=model.rewindForD3({type:'FeatureCollection',features:partial.features});
    const group=root.select('.atlasNationalDistricts');
    if(group.empty())polygons(collection,true);
    else plot(collection.features,d3.geoPath(d3.geoAlbersUsa().scale(1300).translate([487.5,305])),false,group);
   }
   status('Loading '+layers[layer].title+' · '+finished+' / '+total+' states');
  },()=>turn===seq):await geojson(boundaryAsset(fips));
  if(turn!==seq)return;
  const valid=data.features.filter(f=>f.geometry?.coordinates?.length&&byFips[String(f.properties?.STATE)]);
  if(!valid.length){
   if(data.features.length===0&&state){status(layer==='stateHouse'&&state==='NE'?'Nebraska has a unicameral legislature. See the State Senate map.':'No '+layers[layer].title.toLowerCase()+' exist in '+stateName()+'.');return;}
   throw Error('Missing district GEOIDs');
  }
  const collection=model.rewindForD3({type:'FeatureCollection',features:valid});
  collection.missingStates=data.missingStates||[];
  cache.set(key,collection);
  status(collection.missingStates.length?'District boundaries unavailable: '+collection.missingStates.join(', '):'');
  polygons(collection,!state);
 }catch(error){if(turn===seq)status('Cached map boundaries are temporarily unavailable. Please try again after the next snapshot update.');}
 finally{if(turn===seq)hash();}
}
function chooseState(code,opts={}){
 if(code&&!byCode[code])return;
 state=code||null;pendingCode=opts.code||null;pendingGeoid=opts.geoid||null;
 senateSeatClass=layer==='senate'&&state?defaultSenateSeatClass(state):null;
 refresh();
}
function chooseSenateSeat(klass){
 if(layer!=='senate'||!state||!senateSeatDefinitions(state).some(seat=>seat.class===klass))return false;
 senateSeatClass=klass;refresh();return true;
}
function chooseLayer(value){
 if(!Object.hasOwn(MAP_PAGES,value)||value===layer)return;
 location.assign(MAP_PAGES[value]);
}
function find(){
 const text=$('districtSearch').value.trim();if(!text)return;
 const found=states.find(s=>s.abbr.toLowerCase()===text.toLowerCase()||s.name.toLowerCase()===text.toLowerCase());
 if(found){chooseState(found.abbr);return;}
 if(layers[layer].type==='district'){
  const prefix=text.match(/^([a-z]{2})[ -](.+)$/i)||text.match(/^([a-z]{2})(\d{1,3})$/i);
  const abbreviation=prefix&&byCode[prefix[1].toUpperCase()]?prefix[1].toUpperCase():state;
  const candidate=prefix&&byCode[prefix[1].toUpperCase()]?prefix[2]:text;
  const code=routeCode(candidate);
  if(abbreviation&&byCode[abbreviation]&&code){
   if(abbreviation===state&&cache.has(layer+'|'+state)){pendingCode=code;polygons(cache.get(layer+'|'+state),false);}
   else chooseState(abbreviation,{code});
   return;
  }
  if(state&&layer!=='house'&&cache.has(layer+'|'+state)){
   const wanted=partyModel.districtKey(text);
   const matches=cache.get(layer+'|'+state).features.filter(f=>currentCode(f)&&partyModel.districtKey(f.properties.BASENAME)===wanted);
   if(wanted&&matches.length===1){selectFeature(matches[0]);return;}
  }
 }
 status('No matching geography. Try California, CA-05, or a district number.');
}
if(byCode[route[0]])state=route[0];
if(layer==='senate'&&/^(I|II|III)$/.test(route[2]||''))senateSeatClass=route[2];
else if(state&&layers[layer].type==='district')pendingCode=routeCode(route[2]);
if(layer==='senate'&&state&&!senateSeatClass)senateSeatClass=defaultSenateSeatClass(state);
$('congressState').innerHTML='<option value="">All states</option>'+states.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(s=>'<option value="'+s.abbr+'">'+s.name+'</option>').join('');
document.querySelectorAll('[data-atlas-layer]').forEach(b=>b.addEventListener('click',()=>chooseLayer(b.dataset.atlasLayer)));
$('congressState').addEventListener('change',e=>chooseState(e.target.value));
$('congressBack').addEventListener('click',()=>chooseState(null));
$('districtFind').addEventListener('click',find);
$('districtSearch').addEventListener('keydown',e=>{if(e.key==='Enter')find();});
$('selectionClose').addEventListener('click',()=>{deselect(true);hash();});
window.addEventListener('resize',()=>{
 if(state&&layers[layer].type==='countyElection'){countyElectionMap();return;}
 const item=cache.get(layer+'|'+(state||'US'));
 if(item&&layers[layer].type==='district')polygons(item,!state);
 else if(state)stateOutline();else nationalStates();
});
window.POLITICS_CONGRESSIONAL_ATLAS=Object.freeze({
 selectState:chooseState,selectLayer:chooseLayer,selectSenateSeat:chooseSenateSeat,
 setPartyResolver(fn){partyResolver=typeof fn==='function'?fn:null;paintPartyColors();},
 selectDistrict(code){if(!state||layers[layer].type!=='district')return false;
  pendingCode=routeCode(code);if(!pendingCode)return false;
  if(cache.has(layer+'|'+state))polygons(cache.get(layer+'|'+state),false);return true;
 },
 getSelection:()=>chosen?{...chosen}:null,getLayer:()=>layer,getState:()=>state,getSenateSeat:()=>senateSeatClass,
 countyElectionResult,senateSeatRace,senateStateParty
});
refresh();
})();