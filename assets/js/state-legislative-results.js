/* State legislative election-result loader.
 * 2026: Call the Map open results (CC BY 4.0; official state/county counts).
 * Historical through 2025: Election Wrld state legislative results, with source
 * provenance retained by that dataset. No missing result is estimated.
 */
(function(root){
'use strict';
const CURRENT_ROOT='https://www.callthemap.com/results/data/2026/legislatures/';
const HISTORY_ROOT='https://www.electionwrld.com/api/v1/datasets/state-legislature-results/';
const cache=new Map();

function partyClass(value){
 const x=String(value||'').trim().toLowerCase();
 if(x==='d'||x==='dem'||x==='democratic'||x==='democrat'||x.includes('democratic'))return 'democratic';
 if(x==='r'||x==='rep'||x==='republican'||x==='gop'||x.includes('republican'))return 'republican';
 if(!x)return 'other';
 return 'other';
}
function mapPartyFrom(candidates){
 const parties=[...new Set((candidates||[]).map(x=>partyClass(x.party)).filter(Boolean))];
 if(!parties.length)return 'unknown';
 return parties.length===1?parties[0]:'split';
}
function normDistrict(value){
 const raw=String(value??'').trim();
 if(!raw)return '';
 if(/^0*\d+$/.test(raw))return String(Number(raw));
 return raw.toUpperCase().replace(/^DISTRICT\s+/i,'').trim();
}
function chamberKey(value){
 const x=String(value||'').toLowerCase();
 return x==='upper'||x==='senate'||x==='sldu'?'stateSenate':
  x==='lower'||x==='house'||x==='assembly'||x==='sldl'?'stateHouse':null;
}
function rowObjects(payload){
 const names=(payload?.columns||[]).map(c=>typeof c==='string'?c:c?.name);
 return (payload?.rows||[]).map(row=>Object.fromEntries(names.map((name,i)=>[name,row[i]])));
}
function normalizeCurrent(payload){
 const states={};
 const groups=new Map();
 for(const row of rowObjects(payload)){
  const state=String(row.state||'').toUpperCase(),layer=chamberKey(row.chamber),district=normDistrict(row.district);
  if(!state||!layer||!district)continue;
  const key=[state,layer,district].join('|');
  if(!groups.has(key))groups.set(key,{state,layer,district,rows:[]});
  groups.get(key).rows.push(row);
 }
 for(const group of groups.values()){
  const rows=group.rows.slice().sort((a,b)=>(Number(b.votes)||0)-(Number(a.votes)||0));
  const seats=Math.max(1,Number(rows[0]?.seats)||1);
  const leaders=rows.slice(0,seats).map(row=>({name:row.candidate,party:row.party,votes:Number(row.votes)||0,sharePct:Number(row.share_pct)}));
  const record={
   year:2026,electionDate:'2026-11-03',status:'unofficial',special:false,seats,
   title:rows[0]?.contest||((group.layer==='stateSenate'?'State Senate':'State House')+' District '+group.district),
   leader:leaders.length===1?leaders[0].name:leaders.map(x=>x.name).join(' / '),
   leaderParty:leaders.length===1?partyClass(leaders[0].party):mapPartyFrom(leaders),
   leaders:leaders.map(x=>x.name),mapParty:mapPartyFrom(leaders),party:mapPartyFrom(leaders),
   candidates:rows.map(row=>({name:row.candidate,party:partyClass(row.party),partyCode:row.party||null,votes:Number(row.votes)||0,sharePct:Number(row.share_pct)})),
   totalVotes:Number(rows[0]?.total_votes)||null,uncontested:rows[0]?.uncontested==='yes',
   countUpdatedUtc:rows[0]?.count_updated_utc||payload?.last_updated_utc||null,
   source:rows[0]?.source||payload?.publisher||'Call the Map',
   sourceUrl:rows[0]?.source_url||'https://www.callthemap.com/results/data',
   sourceReadUtc:rows[0]?.source_read_utc||payload?.source_read_utc||null
  };
  const state=states[group.state]??={stateSenate:{},stateHouse:{}};
  state[group.layer][group.district]=record;
 }
 return states;
}
function historicalRecord(race){
 const candidates=Array.isArray(race?.candidates)?race.candidates:[];
 const winners=candidates.filter(c=>c?.winner===true);
 const chosen=winners.length?winners:
  race?.outcome==='won'?candidates.slice().sort((a,b)=>(Number(b.votes)||0)-(Number(a.votes)||0)).slice(0,Math.max(1,Number(race?.seats)||1)):[];
 const mapParty=mapPartyFrom(chosen);
 return {
  year:Number(race?.year)||null,electionDate:race?.date||null,status:'certified',
  special:Boolean(race?.special),seats:Number(race?.seats)||1,stage:race?.stage||race?.etype||'general',
  outcome:race?.outcome||null,winner:chosen.length===1?chosen[0].name:chosen.length?chosen.map(x=>x.name).join(' / '):null,
  winnerParty:chosen.length===1?partyClass(chosen[0].party):mapParty,
  winners:chosen.map(x=>x.name),mapParty:chosen.length?mapParty:'unknown',party:chosen.length?mapParty:'unknown',
  candidates:candidates.map(c=>({name:c.name,party:partyClass(c.party),partyCode:c.party||null,votes:Number.isFinite(Number(c.votes))?Number(c.votes):null,sharePct:Number.isFinite(Number(c.pct))?Number(c.pct):null,winner:Boolean(c.winner)})),
  totalVotes:Number.isFinite(Number(race?.total))?Number(race.total):null,
  source:race?.source||'Election Wrld historical state legislative results',
  sourceUrl:race?.source_url||race?.sourceUrl||'https://www.electionwrld.com/data',
  mapEra:race?.map_era||null
 };
}
function normalizeHistory(stateCode,payload){
 const out={stateSenate:{},stateHouse:{}};
 for(const [ocd,races] of Object.entries(payload||{})){
  const match=String(ocd).match(/\/state:([a-z]{2})\/(sldu|sldl):(.+)$/i);
  if(!match||match[1].toUpperCase()!==String(stateCode).toUpperCase())continue;
  const layer=chamberKey(match[2]),district=normDistrict(decodeURIComponent(match[3]));
  if(!layer||!district||!Array.isArray(races))continue;
  out[layer][district]=races.map(historicalRecord).filter(x=>x.year).sort((a,b)=>{
   const da=Date.parse(a.electionDate||String(a.year)+'-01-01')||0,db=Date.parse(b.electionDate||String(b.year)+'-01-01')||0;
   return db-da||(b.year-a.year);
  });
 }
 return out;
}
function latest(records){
 return Array.isArray(records)&&records.length?records.slice().sort((a,b)=>{
  const da=Date.parse(a.electionDate||String(a.year)+'-01-01')||0,db=Date.parse(b.electionDate||String(b.year)+'-01-01')||0;
  return db-da||(Number(b.year)||0)-(Number(a.year)||0);
 })[0]:null;
}
function resolveLoaded(stateData,layer,districtCode){
 if(!stateData||!['stateSenate','stateHouse'].includes(layer))return null;
 const key=normDistrict(districtCode),records=[];
 const current=stateData.current?.[layer]?.[key]||null;
 if(current)records.push(current);
 records.push(...(stateData.history?.[layer]?.[key]||[]));
 records.push(...(stateData.specials?.[layer]?.[key]||[]));
 return latest(records);
}
async function getJson(url){
 const response=await fetch(url,{headers:{Accept:'application/json'},credentials:'omit',cache:'default',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Election results HTTP '+response.status);
 return response.json();
}
async function loadState(stateCode){
 const state=String(stateCode||'').toUpperCase();
 if(!/^[A-Z]{2}$/.test(state))return null;
 if(cache.has(state))return cache.get(state);
 const currentRegistry=root.POLITICS_STATE_LEGISLATIVE_2026?.states||null;
 const historyRegistry=root.POLITICS_STATE_LEGISLATIVE_HISTORY?.states||null;
 const localCurrent=currentRegistry?.[state]||{stateSenate:{},stateHouse:{}};
 const localHistory=historyRegistry?.[state]||{stateSenate:{},stateHouse:{}};
 const localSpecials=root.POLITICS_STATE_LEGISLATIVE_SPECIALS?.states?.[state]||{stateSenate:{},stateHouse:{}};
 const currentTask=currentRegistry?Promise.resolve(null):getJson(CURRENT_ROOT+state+'.json');
 const historyTask=historyRegistry?Promise.resolve(null):getJson(HISTORY_ROOT+state.toLowerCase());
 const task=Promise.allSettled([currentTask,historyTask]).then(results=>{
  const currentPayload=!currentRegistry&&results[0].status==='fulfilled'?results[0].value:null;
  const historyPayload=!historyRegistry&&results[1].status==='fulfilled'?results[1].value:null;
  const normalizedCurrent=currentRegistry?localCurrent:
   (currentPayload?normalizeCurrent(currentPayload)[state]||{stateSenate:{},stateHouse:{}}:{stateSenate:{},stateHouse:{}});
  const normalizedHistory=historyRegistry?localHistory:
   (historyPayload?normalizeHistory(state,historyPayload):{stateSenate:{},stateHouse:{}});
  return {
   state,current:normalizedCurrent,history:normalizedHistory,specials:localSpecials,
   currentStatus:currentRegistry?'local':results[0].status==='fulfilled'?'loaded':'unavailable',
   historyStatus:historyRegistry?'local':results[1].status==='fulfilled'?'loaded':'unavailable'
  };
 });
 cache.set(state,task);
 return task;
}
function resolveAliases(stateData,layer,aliases){
 const seen=new Set();
 for(const alias of Array.isArray(aliases)?aliases:[aliases]){
  const key=normDistrict(alias);
  if(!key||seen.has(key))continue;
  seen.add(key);
  const result=resolveLoaded(stateData,layer,key);
  if(result)return result;
 }
 return null;
}
function resolve(stateData,layer,districtCode){return resolveLoaded(stateData,layer,districtCode);}
root.POLITICS_STATE_LEGISLATIVE_RESULTS=Object.freeze({
 CURRENT_ROOT,HISTORY_ROOT,partyClass,normDistrict,normalizeCurrent,normalizeHistory,latest,resolveLoaded,resolveAliases,loadState,resolve
});
})(typeof window!=='undefined'?window:globalThis);
