/* Election schedule router for Congressional Atlas.
 * Regular cycles come from official/authoritative election-cycle sources.
 * Special elections are explicit overrides because they can occur outside the regular cycle.
 */
(function(root){
'use strict';
const AS_OF='2026-12-04';
const SOURCES=Object.freeze({
 house:'https://uscode.house.gov/us/usc/119-142/t2/s7/',
 senate:'https://www.senate.gov/about/origins-foundations/senate-and-constitution/senate-classes.htm',
 senateClassI:'https://www.senate.gov/senators/Class_I.htm',
 senateClassII:'https://www.senate.gov/senators/Class_II.htm',
 senateClassIII:'https://www.senate.gov/senators/Class_III.htm',
 governors:'https://www.nga.org/governors/elections/',
 governorTerms:'https://www.nga.org/governors/powers-and-authority/',
 stateLegislatures2026:'https://www.ncsl.org/elections-and-campaigns/2026-legislative-races-by-state-and-chamber',
 stateLegislatures2024:'https://www.ncsl.org/elections-and-campaigns/2024-legislative-races-by-state-and-chamber',
 stateElections2025:'https://www.ncsl.org/elections-and-campaigns/ncsl-state-elections-2025',
 calendar:'https://www.electionwrld.com/data'
});
const publishedCalendar=Array.isArray(root.POLITICS_PUBLISHED_ELECTION_CALENDAR?.rows)?root.POLITICS_PUBLISHED_ELECTION_CALENDAR.rows:[];
const publishedOffice=Object.freeze({president:'President',house:'US House',senate:'US Senate',governor:'Governor',stateSenate:'State Senate',stateHouse:'State House'});
const uniqSorted=values=>[...new Set(values.filter(Number.isFinite))].sort((a,b)=>a-b);
const cycleYears=(anchor,step,from=2000,to=2036)=>{
 const out=[];
 for(let y=anchor;y>=from;y-=step)out.push(y);
 for(let y=anchor+step;y<=to;y+=step)out.push(y);
 return uniqSorted(out);
};
const classStates=Object.freeze({
 I:Object.freeze('MD WI DE WA AZ NY NM HI VA NJ MN CT NV CA MI MA RI IN WY TN ND TX UT NE MO WV PA OH FL MT MS ME VT'.split(' ')),
 II:Object.freeze('NJ DE IL CO NM MA OR GA MI RI NH MN VA WV LA ME TX AR MT IA SC TN OK MS WY KS KY NE ID SD AK NC AL'.split(' ')),
 III:Object.freeze('CO CT NV IL PA NH AZ WA CA HI NY MD GA VT OR AR AL NC ID IA ND OH WI LA OK UT FL KS AK KY MO SC SD IN'.split(' '))
});
const senateClassByState={};
for(const [klass,list] of Object.entries(classStates))for(const code of list)(senateClassByState[code]??=[]).push(klass);
for(const code of Object.keys(senateClassByState))senateClassByState[code].sort();
const senateClassAnchor=Object.freeze({I:2024,II:2026,III:2022});
const senateSpecials=Object.freeze({2026:Object.freeze(['FL','OH'])});
const govGroups=Object.freeze({
 2026:Object.freeze('AL AK AZ AR CA CO CT FL GA HI ID IL IA KS ME MD MA MI MN NE NV NH NM NY OH OK OR PA RI SC SD TN TX VT WI WY'.split(' ')),
 2025:Object.freeze(['NJ','VA']),
 2024:Object.freeze('DE IN MO MT NC ND UT WA WV'.split(' ')),
 2023:Object.freeze(['KY','LA','MS'])
});
const governors={};
for(const [year,codes] of Object.entries(govGroups))for(const code of codes){
 const y=Number(year),term=(code==='NH'||code==='VT')?2:4;
 governors[code]=Object.freeze({latestRegularElection:y,termYears:term,nextRegularElection:y+term});
}
const legislativeTable=`
AL|4|35|35|4|105|105
AK|4|20|10|2|40|40
AZ|2|30|30|2|60|60
AR|4|35|17|2|100|100
CA|4|40|20|2|80|80
CO|4|35|17|2|65|65
CT|2|36|36|2|151|151
DE|4|21|11|2|41|41
FL|4|40|20|2|120|120
GA|2|56|56|2|180|180
HI|4|25|13|2|51|51
ID|2|35|35|2|70|70
IL|4|59|39|2|118|118
IN|4|50|25|2|100|100
IA|4|50|25|2|100|100
KS|4|40|0|2|125|125
KY|4|38|19|2|100|100
LA|4|39|0|4|105|0
ME|2|35|35|2|151|151
MD|4|47|47|4|141|141
MA|2|40|40|2|160|160
MI|4|38|38|2|110|110
MN|4|67|67|2|134|134
MS|4|52|0|4|122|0
MO|4|34|17|2|163|163
MT|4|50|25|2|100|100
NE|4|49|24|0|0|0
NV|4|21|11|2|42|42
NH|2|24|24|2|400|400
NJ|4|40|0|2|80|0
NM|4|42|0|2|70|70
NY|2|63|63|2|150|150
NC|2|50|50|2|120|120
ND|4|47|24|4|94|48
OH|4|33|17|2|99|99
OK|4|48|24|2|101|101
OR|4|30|15|2|60|60
PA|4|50|25|2|203|203
RI|2|38|38|2|75|75
SC|4|46|0|2|124|124
SD|2|35|35|2|70|70
TN|4|33|17|2|99|99
TX|4|31|16|2|150|150
UT|4|29|15|2|75|75
VT|2|30|30|2|150|150
VA|4|40|0|2|100|0
WA|4|49|24|2|98|98
WV|4|34|17|2|100|100
WI|4|33|17|2|99|99
WY|4|31|16|2|62|62`.trim();
const legislatures={};
for(const line of legislativeTable.split('\n')){
 const [code,st,ss,su,ht,hs,hu]=line.split('|').map((v,i)=>i?Number(v):v);
 legislatures[code]=Object.freeze({
  stateSenate:Object.freeze({termYears:st,seats:ss,seatsUp2026:su}),
  stateHouse:ht?Object.freeze({termYears:ht,seats:hs,seatsUp2026:hu}):null
 });
}
const oddYearLegislatures=Object.freeze({
 LA:Object.freeze({stateSenate:{anchor:2023,step:4},stateHouse:{anchor:2023,step:4}}),
 MS:Object.freeze({stateSenate:{anchor:2023,step:4},stateHouse:{anchor:2023,step:4}}),
 NJ:Object.freeze({stateSenate:{anchor:2023,step:4},stateHouse:{anchor:2025,step:2}}),
 VA:Object.freeze({stateSenate:{anchor:2023,step:4},stateHouse:{anchor:2025,step:2}})
});
const no2026FourYearSenates=Object.freeze({KS:2024,NM:2024,SC:2024});
function newJerseySenateCycle(from=2000,to=2036){
 const years=[];
 for(let decade=Math.floor(from/10)*10;decade<=to;decade+=10){
  for(const suffix of [1,3,7]){
   const year=decade+suffix;
   if(year>=from&&year<=to)years.push(year);
  }
 }
 return uniqSorted(years);
}
function legislativeCycle(stateCode,layer,from=2000,to=2036){
 const row=legislatures[stateCode]?.[layer];
 if(!row)return [];
 if(stateCode==='NJ'&&layer==='stateSenate')return newJerseySenateCycle(from,to);
 const odd=oddYearLegislatures[stateCode]?.[layer];
 if(odd)return cycleYears(odd.anchor,odd.step,from,to);
 if(row.termYears===2)return cycleYears(2026,2,from,to);
 if(row.termYears===4){
  if(no2026FourYearSenates[stateCode]&&layer==='stateSenate')return cycleYears(no2026FourYearSenates[stateCode],4,from,to);
  if(row.seatsUp2026===row.seats)return cycleYears(2026,4,from,to);
  if(row.seatsUp2026>0&&row.seatsUp2026<row.seats)return cycleYears(2026,2,from,to);
 }
 return [];
}
function senateCycle(stateCode,from=2000,to=2036){
 const years=[];
 for(const klass of senateClassByState[stateCode]||[])years.push(...cycleYears(senateClassAnchor[klass],6,from,to));
 for(const [year,codes] of Object.entries(senateSpecials))if(codes.includes(stateCode))years.push(Number(year));
 return uniqSorted(years);
}
const senateClassNumber=Object.freeze({I:1,II:2,III:3});
function senateSeatYears(stateCode,klass,through=2026){
 if(!senateClassAnchor[klass]||!(senateClassByState[stateCode]||[]).includes(klass))return [];
 const regular=cycleYears(senateClassAnchor[klass],6,2000,through).filter(year=>year<=through);
 const special=publishedEvents('senate',stateCode,{from:2026,to:Math.min(through,2032)})
  .filter(row=>row?.kind==='special'&&Number(row?.seatClass)===senateClassNumber[klass])
  .map(row=>Number(String(row.date||'').slice(0,4)))
  .filter(Number.isFinite);
 return uniqSorted([...regular,...special]).filter(year=>year<=through).sort((a,b)=>b-a);
}
function senateSeats(stateCode,through=2026){
 return (senateClassByState[stateCode]||[]).map(klass=>{
  const resultYears=senateSeatYears(stateCode,klass,through);
  const latestResultYear=resultYears[0]||null;
  const latestWasSpecial=Boolean(latestResultYear&&publishedEvents('senate',stateCode,{from:latestResultYear,to:latestResultYear})
   .some(row=>row?.kind==='special'&&Number(row?.seatClass)===senateClassNumber[klass]));
  return Object.freeze({class:klass,classNumber:senateClassNumber[klass],latestResultYear,latestWasSpecial,resultYears:Object.freeze(resultYears)});
 });
}
function governorCycle(stateCode,from=2000,to=2036){
 const row=governors[stateCode];
 return row?cycleYears(row.latestRegularElection,row.termYears,from,to):[];
}
function publishedEvents(layer,stateCode,{district=null,from=2026,to=2032}={}){
 const office=publishedOffice[layer],state=String(stateCode||'').toUpperCase();
 if(!office||!state)return [];
 const wantedDistrict=district===null||district===undefined?null:String(Number(district)||district).replace(/^0+/,'')||'0';
 return publishedCalendar.filter(row=>{
  if(row?.office!==office||String(row?.state||'').toUpperCase()!==state)return false;
  const year=Number(String(row?.date||'').slice(0,4));
  if(!Number.isFinite(year)||year<from||year>to)return false;
  if(wantedDistrict===null)return true;
  if(row?.district===null||row?.district===undefined||row?.district==='')return true;
  const rowDistrict=String(Number(row.district)||row.district).replace(/^0+/,'')||'0';
  return rowDistrict===wantedDistrict;
 }).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
}
function cycleOnlyYears(layer,stateCode,from,to){
 if(layer==='president')return cycleYears(2024,4,from,to);
 if(layer==='house')return cycleYears(2026,2,from,to);
 if(layer==='senate')return senateCycle(stateCode,from,to);
 if(layer==='governor')return governorCycle(stateCode,from,to);
 if(layer==='stateSenate'||layer==='stateHouse')return legislativeCycle(stateCode,layer,from,to);
 return [];
}
function yearsFor(layer,stateCode,{from=2000,to=2036}={}){
 if((layer==='stateSenate'||layer==='stateHouse')&&!legislatures[stateCode]?.[layer])return [];
 const base=cycleOnlyYears(layer,stateCode,from,to);
 const published=publishedEvents(layer,stateCode,{from:Math.max(2026,from),to:Math.min(2032,to)}).map(row=>Number(String(row.date).slice(0,4)));
 return uniqSorted([...base,...published]);
}
function resultYears(layer,stateCode,through=2026){
 return yearsFor(layer,stateCode,{from:2000,to:through}).filter(y=>y<=through).sort((a,b)=>b-a);
}
function nextYear(layer,stateCode,after=2026){
 const published=publishedEvents(layer,stateCode,{from:after+1,to:Math.min(2032,after+12)}).find(row=>Number(String(row.date).slice(0,4))>after);
 if(published)return Number(String(published.date).slice(0,4));
 return cycleOnlyYears(layer,stateCode,after+1,after+12).find(y=>y>after)||null;
}
function latestRegularYear(layer,stateCode,through=2026){return resultYears(layer,stateCode,through)[0]||null;}
function scheduleFor(layer,stateCode,through=2026){
 const years=resultYears(layer,stateCode,through),next=nextYear(layer,stateCode,through);
 const chamber=legislatures[stateCode]?.[layer]||null;
 return Object.freeze({layer,state:stateCode||null,latestRegularYear:years[0]||null,resultYears:Object.freeze(years),nextRegularYear:next,
  termYears:layer==='governor'?governors[stateCode]?.termYears||null:chamber?.termYears||null,
  seats:chamber?.seats||null,seatsUp2026:chamber?.seatsUp2026??null,
  staggered:Boolean(chamber&&chamber.termYears===4&&chamber.seatsUp2026>0&&chamber.seatsUp2026<chamber.seats),
  source:layer==='senate'?SOURCES.senate:layer==='governor'?SOURCES.governors:(layer==='stateSenate'||layer==='stateHouse')?SOURCES.stateLegislatures2026:layer==='house'?SOURCES.house:null});
}
root.POLITICS_ELECTION_SCHEDULE=Object.freeze({AS_OF,SOURCES,classStates:Object.freeze(classStates),senateClassByState:Object.freeze(senateClassByState),senateSpecials,senateSeatYears,senateSeats,governors:Object.freeze(governors),legislatures:Object.freeze(legislatures),publishedEvents,yearsFor,resultYears,nextYear,latestRegularYear,scheduleFor});
})(typeof window!=='undefined'?window:globalThis);
