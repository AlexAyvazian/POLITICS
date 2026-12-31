/* Stable, testable political joins. No party colors or map geometry here. */
(function(root){
 'use strict';
 const byState=(snapshot,code)=>snapshot?.states?.[code]||{};
 function house(snapshot,state,code){
  if(code==null||!/^\d{1,2}$/.test(String(code)))return [];
  const normalized=Number(code)===98&&state==='DC'?0:Number(code);
  if(!Number.isInteger(normalized))return [];
  return (byState(snapshot,state).house||[]).filter(p=>/^\d{1,2}$/.test(String(p?.district))&&Number(p.district)===normalized);
 }
 function senators(snapshot,state){return (byState(snapshot,state).senators||[]).filter(p=>p?.name);}
 // Census district codes are routing IDs. For named seats, match the
 // actual Census BASENAME and the roster label, not a numeric suffix.
 function districtKey(value){
  return String(value??'').trim().normalize('NFKD').replace(/\p{M}/gu,'').toUpperCase()
   .replace(/\bAND\b/g,' ').replace(/[^A-Z0-9]+/g,' ').trim().replace(/\b0+(?=\d)/g,'')
   .replace(/^CHITTENDEN SOUTH EAST$/,'CHITTENDEN SOUTHEAST');
 }
 function stateMembers(snapshot,layer,code,districtName=''){
  if(!['stateSenate','stateHouse'].includes(layer)||!Array.isArray(snapshot?.people))return [];
  const state=snapshot.state;
  const named=state==='MA'||state==='VT'||(state==='NH'&&layer==='stateHouse');
  const raw=String(code??'').trim().toUpperCase();
  if(!raw||raw==='ZZZ'||/not defined/i.test(districtName))return [];
  const wanted=districtKey(named&&districtName?districtName:raw.replace(/^0+(?=[A-Z0-9])/,''));
  if(!wanted)return [];
  const chamber=layer==='stateSenate'?/senator|senate/:/assembly|representative|delegate|house/;
  return snapshot.people.filter(p=>{
   const title=String(p.role||p.current_role?.title||'').toLowerCase();
   if(!chamber.test(title))return false;
   const district=districtKey(p.district??p.current_role?.district);
   // Idaho's A and B seats are elected from the same House polygon.
   // Do not collapse lettered subdistricts elsewhere (e.g. MN or MD).
   if(state==='ID'&&layer==='stateHouse'&&/^\d+$/.test(wanted))
    return district===wanted+'A'||district===wanted+'B'||district===wanted;
   return district===wanted;
  });
 }
 function stateCompleteness(snapshot){
  if(!snapshot||!Array.isArray(snapshot.people))return 'pending';
  return snapshot.totalPeople===null||snapshot.people.length<Number(snapshot.totalPeople)?'partial':'complete';
 }
 
/* Labels are printed on a zoomable SVG group; the SVG controller rescales them.
 * Compact numbers avoid covering adjacent districts at ordinary zoom. */
function districtMarker(layer,code){
 if(layer==='house'&&String(code)==='00')return 'AL';
 if(layer==='house'&&String(code)==='98')return 'DC';
 const raw=String(code??'').trim();
 if(/^(?=.*[A-Za-z])[A-Za-z0-9-]{1,3}$/.test(raw))return raw.toUpperCase();
 const n=Number(raw);
 return Number.isInteger(n)&&n>=0?String(n):'?';
}
function partyClass(raw){
 const p=String(raw||'').trim().toLowerCase();
 if(p==='d'||p==='democrat'||p==='democratic'||p==='democratic-farmer-labor'||p==='dfl')return 'democratic';
 if(p==='r'||p==='republican')return 'republican';
 if(p==='independent'||p==='nonpartisan'||p==='libertarian'||p==='green'||p==='other')return 'other';
 return 'unknown';
}
function combinedParty(people,expected=1){
 if(!Array.isArray(people)||people.length!==expected)return 'unknown';
 const parties=people.map(p=>partyClass(p?.party));
 if(parties.includes('unknown'))return 'unknown';
 return new Set(parties).size===1?parties[0]:'split';
}
function houseParty(snapshot,state,code){return combinedParty(house(snapshot,state,code));}
function stateDistrictParty(snapshot,layer,code,districtName){
 const members=stateMembers(snapshot,layer,code,districtName);
 if(!members.length)return 'unknown';
 const parties=members.map(p=>partyClass(p?.party));
 if(parties.includes('unknown'))return 'unknown';
 return new Set(parties).size===1?parties[0]:'split';
}
function senateParty(snapshot,state){return combinedParty(senators(snapshot,state),2);}
/* A state outline represents the chamber's reported numerical seat majority,
 * NOT the party of any individual state legislative district. */
function chamberMajority(ns,layer){
 const seats=layer==='stateSenate'?ns?.senate:layer==='stateHouse'?ns?.house:null;
 if(!seats)return 'unknown';
 const d=Number(seats.dem),r=Number(seats.rep),other=Number(seats.other),vacant=Number(seats.vacant);
 if(![d,r,other,vacant].every(Number.isFinite))return 'unknown';
 if(other>d&&other>r)return 'other';
 if(d>r&&d>other)return 'democratic';
 if(r>d&&r>other)return 'republican';
 return 'split';
}


/* Only specifically source-confirmed vacancies are marked vacant. Expire
 * this evidence so an old note never survives a new appointment/election. */
function verifiedVacancy(vacancies,selection,now=new Date().toISOString().slice(0,10)){
 if(!vacancies?.records||!selection?.state||!selection?.district)return null;
 const date=String(now).slice(0,10);
 if(date<String(vacancies.asOf||'9999-99-99')||date>String(vacancies.reviewBy||'0000-00-00'))return null;
 const wanted=Number(selection.district);
 if(!Number.isInteger(wanted))return null;
 return vacancies.records.find(v=>v.layer===selection.layer&&v.state===selection.state&&
   v.status==='vacant'&&Number(v.district)===wanted)||null;
}
function districtPartyWithVacancies(incumbentParty,evidence){
 const current=['democratic','republican','other','split'].includes(incumbentParty)?incumbentParty:'unknown';
 return current!=='unknown'?current:(evidence?.status==='vacant'?'vacant':'unknown');
}

root.CONGRESSIONAL_POLITICAL_MODEL=Object.freeze({house,senators,districtKey,stateMembers,stateCompleteness,districtMarker,partyClass,houseParty,stateDistrictParty,senateParty,chamberMajority,verifiedVacancy,districtPartyWithVacancies});
})(typeof window!=='undefined'?window:globalThis);
