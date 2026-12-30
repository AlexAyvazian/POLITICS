/* The map reads Cloudflare D1 snapshots once per page load. County/state clicks
   NEVER make upstream provider requests; geography lookups happen locally. */
(function(){
 'use strict';
 const ROOT='https://politics-daily-snapshot.alxayvazian.workers.dev';
 const cats=['housing','jobs','income','healthcare','education','families','infrastructure'];
 const data={core:null,legislators:{},rosterStatus:{},categories:{},states:null,places:null,congress:null,federalMoney:null,housingFinance:null,cmsPartB:null,epaAirQuality:null,fdicBanking:null,bea:null,bls:null,bills:{},billStatus:{},openstates:{},openstatesStatus:{},houseVotes:null,houseVotesStatus:'loading'};
 const rosterJobs=new Map(),billJobs=new Map(),openstatesJobs=new Map();
 let job=null;
 const notify=()=>window.dispatchEvent(new Event('politics-county-snapshot-ready'));
 async function fetchSnapshot(path){
  const result=await fetch(ROOT+path,{headers:{Accept:'application/json'},credentials:'omit',
   signal:AbortSignal.timeout(30000)});
  if(!result.ok)throw Error('Stored data HTTP '+result.status);
  return result.json();
 }
 async function fetchLocal(path){
  const result=await fetch(path,{headers:{Accept:'application/json'},credentials:'same-origin',cache:'no-cache',
   signal:AbortSignal.timeout(30000)});
  if(!result.ok)throw Error('Stored local data HTTP '+result.status);
  return result.json();
 }
 const api={
  status:'loading',
  get:()=>data,
  // On state selection read OUR stored D1 snapshot, never the upstream provider.
  // Memoized per state to avoid extra requests during state/county switching.
  loadLegislators(abbr){
   if(!/^[A-Z]{2}$/.test(abbr)||abbr==='DC')return Promise.resolve();
   if(rosterJobs.has(abbr))return rosterJobs.get(abbr);
   data.rosterStatus[abbr]='loading';
   const task=fetchLocal('assets/data/legislators/'+abbr.toLowerCase()+'.json').then(value=>{
    if(value?.state!==abbr||!Array.isArray(value.people)||!value.people.length||
       value.totalPeople!==value.people.length||value.people.some(p=>!p?.name||!p.role||!p.id)||
       new Set(value.people.map(p=>p.id)).size!==value.people.length)throw Error('Incomplete or mismatched state roster');
    data.legislators[abbr]=value;data.rosterStatus[abbr]='ready';
   }).catch(()=>{data.rosterStatus[abbr]='error';rosterJobs.delete(abbr);}).finally(notify);
   rosterJobs.set(abbr,task);return task;
  },
  loadOpenStates(abbr){
   if(!/^[A-Z]{2}$/.test(abbr))return Promise.resolve();
   if(openstatesJobs.has(abbr))return openstatesJobs.get(abbr);
   data.openstatesStatus[abbr]='loading';
   const task=fetchSnapshot('/api/openstates-snapshot?state='+encodeURIComponent(abbr))
    .then(value=>{
     if(value?.state===abbr&&Array.isArray(value?.bills)&&Array.isArray(value?.people)){
      data.openstates[abbr]=value;
      data.openstatesStatus[abbr]='ready';
     }else data.openstatesStatus[abbr]='pending';
     notify();
    }).catch(err=>{
     data.openstatesStatus[abbr]='error';
     openstatesJobs.delete(abbr);
     console.warn('Stored Open States data unavailable for '+abbr+':',err.message);
     notify();
    });
   openstatesJobs.set(abbr,task);
   return task;
  },
  loadBills(abbr){
   if(!/^[A-Z]{2}$/.test(abbr))return Promise.resolve();
   if(billJobs.has(abbr))return billJobs.get(abbr);
   data.billStatus[abbr]='loading';
   const task=fetchSnapshot('/api/bills-snapshot?state='+encodeURIComponent(abbr))
    .then(value=>{
     if(Array.isArray(value?.items)&&value?.state===abbr){
      data.bills[abbr]=value;
      data.billStatus[abbr]='ready';
     }else data.billStatus[abbr]='pending';
     notify();
    }).catch(error=>{
     data.billStatus[abbr]='error';
     billJobs.delete(abbr);
     console.warn('Stored legislative bills unavailable for '+abbr+':',error.message);
     notify();
    });
   billJobs.set(abbr,task);
   return task;
  },
  load(){
   if(job)return job;
   const core=fetchSnapshot('/api/county-snapshot').then(value=>{
    if(value?.counties&&value?.count)data.core=value;
    api.status=data.core?'ready':'pending';notify();
   }).catch(error=>{api.status='error';console.warn('Baseline snapshot unavailable',error.message);notify();});
   const other=cats.map(cat=>fetchSnapshot('/api/category-snapshot?category='+encodeURIComponent(cat)).then(value=>{
    if(value?.counties&&value?.fields&&value?.count)data.categories[cat]=value;
    notify();
   }).catch(error=>{console.warn('Cached '+cat+' unavailable:',error.message);notify();}));
   const validBea=value=>value?.source==='U.S. Bureau of Economic Analysis'&&value?.counties&&value?.count;
   const bea=fetchLocal('assets/data/county/bea-personal-income.json').then(value=>{
    if(!validBea(value))throw Error('Invalid BEA bulk snapshot');
    return value;
   }).catch(()=>fetchSnapshot('/api/bea-snapshot')).then(value=>{
    if(validBea(value))data.bea=value;
    notify();
   }).catch(error=>{console.warn('Stored BEA county income unavailable:',error.message);notify();});
   const states=fetchSnapshot('/api/state-snapshot').then(value=>{
    if(value?.states)data.states=value;notify();
   }).catch(error=>{console.warn('Stored statewide data unavailable:',error.message);notify();});
   const places=fetchSnapshot('/api/places-snapshot').then(value=>{
    if(value?.counties&&value?.fields&&value?.count)data.places=value;
    notify();
   }).catch(error=>{console.warn('CDC PLACES snapshot unavailable:',error.message);notify();});
   const congress=fetchSnapshot('/api/congress-snapshot').then(value=>{
    if(!value?.states||!(value.count>=400))throw Error('No usable federal roster');
    data.congress=value;
   }).catch(async()=>{
    const backup=await fetchLocal('assets/data/records/roster-119.json');
    if(backup?.congress===119&&backup.states&&backup.count>=400)data.congress={...backup,archived:true};
   }).catch(()=>{}).finally(notify);
   const bls=fetchSnapshot('/api/bls-snapshot').then(value=>{
    if(value?.source==='U.S. Bureau of Labor Statistics'&&value?.counties&&value?.count)data.bls=value;
    notify();
   }).catch(error=>{console.warn('Stored BLS county labor-market snapshot unavailable:',error.message);notify();});
   const federalMoney=fetchLocal('assets/data/county/usaspending.json').then(value=>{
    if(value?.source==='USAspending.gov'&&value?.counties&&value?.states&&value?.count)data.federalMoney=value;
    notify();
   }).catch(error=>{console.warn('Stored USAspending county snapshot unavailable:',error.message);notify();});
   const housingFinance=fetchLocal('assets/data/state/housing-finance.json').then(value=>{
    if(value?.source==='FFIEC HMDA + CFPB Consumer Complaint Database'&&value?.states&&value?.stateCount)data.housingFinance=value;
    notify();
   }).catch(error=>{console.warn('Stored housing-finance state snapshot unavailable:',error.message);notify();});
   const cmsPartB=fetchLocal('assets/data/state/cms-partb-provider-activity.json').then(value=>{
    if(value?.source==='Centers for Medicare & Medicaid Services'&&value?.states&&value?.stateCount)data.cmsPartB=value;
    notify();
   }).catch(error=>{console.warn('Stored CMS Part B provider activity unavailable:',error.message);notify();});
   const epaAirQuality=fetchLocal('assets/data/county/epa-air-quality-2025.json').then(value=>{
    if(value?.source==='U.S. EPA Air Quality System / Air Trends'&&value?.counties&&value?.count)data.epaAirQuality=value;
    notify();
   }).catch(error=>{console.warn('Stored EPA county monitoring snapshot unavailable:',error.message);notify();});
   const fdicBanking=fetchLocal('assets/data/county/fdic-banking-access.json').then(value=>{
    if(value?.source==='FDIC BankFind Suite'&&value?.counties&&value?.officeCount)data.fdicBanking=value;
    notify();
   }).catch(error=>{console.warn('Stored FDIC county banking access unavailable:',error.message);notify();});
   const houseVotes=fetchSnapshot('/api/house-votes-snapshot').then(value=>{
    if(value?.chamber==='House'&&Array.isArray(value?.votes)&&value?.votes.length){
     data.houseVotes=value;
     data.houseVotesStatus='ready';
    }else data.houseVotesStatus='pending';
    notify();
   }).catch(error=>{
    data.houseVotesStatus='error';
    console.warn('Stored House vote data unavailable:',error.message);
    notify();
   });
   job=Promise.allSettled([core,...other,bea,bls,states,places,congress,federalMoney,housingFinance,cmsPartB,epaAirQuality,fdicBanking,houseVotes]).then(()=>data);
   return job;
  }
 };
 window.POLITICS_COUNTY_CACHE=api;
 api.load();
})();
