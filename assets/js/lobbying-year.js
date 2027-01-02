// Shared by the directory and the independent Congressional Records search.
(function(){
 'use strict';
 const current=new Date().getUTCFullYear();
 const base='assets/data/lobbying-influence/';
 const indexes=new Map();
 function years(select,first,preferred){
  for(let year=current;year>=first;year--){
   const option=document.createElement('option');
   option.value=option.textContent=String(year);
   select.append(option);
  }
  select.value=String(Number.isInteger(preferred)&&preferred>=first&&preferred<=current?preferred:current);
 }
 async function read(path,signal){
  const timeout=AbortSignal.timeout(30000);
  const r=await fetch(base+path,{cache:'no-cache',signal:signal?AbortSignal.any([timeout,signal]):timeout});
  if(!r.ok)throw Error('LDA snapshot unavailable');
  return r.json();
 }
 function index(year){
  if(!Number.isInteger(year)||year<2026||year>current)throw Error('Invalid filing year');
  if(!indexes.has(year))indexes.set(year,read(year+'.json').then(data=>{
   const buckets=['corporations','state-local-governments','foreign-governments','special-interest-groups'].map(k=>data.categories?.[k]);
   if(data.year!==year||!Date.parse(data.retrievedAt)||!Number.isInteger(data.totalFilings)||
      buckets.some(b=>!Array.isArray(b?.clients)||b.clients.length!==b.clientCount||!Number.isInteger(b.filingCount))||
      buckets.reduce((sum,b)=>sum+b.filingCount,0)!==data.totalFilings||
      buckets.reduce((sum,b)=>sum+b.clientCount,0)!==data.totalClients||
      ('detailParts' in data&&data.detailParts!==Math.ceil(data.totalFilings/500)))throw Error('Incomplete LDA snapshot');
   return data;
  }).catch(error=>{indexes.delete(year);throw error;}));
  return indexes.get(year);
 }
 // When the gateway does not support a new year yet, read the dated
 // public LDA snapshot. Never fall back to another year's results.
 async function* parts(data,signal,subset){
  const blocks=subset??Array.from({length:data.detailParts},(_,i)=>i);
  for(const i of [...blocks].reverse()){
   if(!Number.isInteger(i)||i<0||i>=data.detailParts)throw Error('Invalid LDA part');
   const rows=await read(data.year+'/'+i+'.json',signal);
   if(!Array.isArray(rows)||rows.length!==Math.min(500,data.totalFilings-i*500)||
      rows.some(row=>Number(row?.filing_year)!==data.year||!row.filing_uuid))throw Error('Incomplete LDA details');
   yield rows.reverse();
  }
 }
 async function savedSearch(data,mode,query,page,signal){
  const term=query.trim().toLowerCase();
  const includes=value=>String(value||'').toLowerCase().includes(term);
  const start=(page-1)*12,results=[];
  let count=0;
  for await(const block of parts(data,signal)){
   for(const row of block){
    const matches=mode==='issue'?row.lobbying_activities.some(item=>includes(item.description)):includes(row[mode]?.name);
    if(matches&&count++>=start&&results.length<12)results.push(row);
   }
  }
  return {savedAt:data.retrievedAt,totalFilings:data.totalFilings,data:{count,results,next:count>start+12}};
 }
 window.POLITICS_LDA={current,years,index,parts,savedSearch};
})();
