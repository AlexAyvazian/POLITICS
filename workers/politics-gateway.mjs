/* POLITICS: 19 allowlisted research API adapters; Cloudflare dashboard bindings only. */
/* PUBLIC KEYLESS DATA: These provider endpoints require no API keys. AirNow uses official public file products. */
const KEYLESS_SOURCES={
 airnow:['environment','AirNow current reporting-area observations from public file products',900],
 cfpb:['finance','CFPB published consumer complaints (not adjudicated wrongdoing)',3600],
 cms:['health','CMS public Medicare provider enrollment',86400],
 hmda:['housing','FFIEC / HMDA county mortgage application aggregations',86400],
 federalregister:['policy','Federal Register official notices and rules (informational XML edition)',3600],
 sec:['influence','SEC EDGAR public company submissions, not political donations',21600],
 usaspending:['public-spending','USAspending geographic award obligations',21600]
};
function publicRoute(id,p){
 const num=(k,def,max)=>{const val=Number(p.get(k)||def);return Number.isInteger(val)&&val>=1&&val<=max?val:def;};
 const query=k=>{const v=p.get(k)||'';if(v.length>70||! /^[\p{L}\p{N} .,()'&\-]*$/u.test(v))throw Error('Invalid search');return v;};
 const state=p.get('state')||'CA';if(!/^[A-Za-z]{2}$/.test(state))throw Error('State must be two letters');
 const county=p.get('county')||'';if(county&&!/^\d{5}$/.test(county))throw Error('County FIPS must be five digits');
 const limit=num('limit',10,25);
 const make=(base,params)=>{const u=new URL(base);for(const [k,v] of Object.entries(params||{}))if(v!==''&&v!==undefined)u.searchParams.set(k,String(v));return u.toString();};
 let u,options={headers:{Accept:'application/json'}};
 switch(id){
 case 'airnow':{
  const zip=p.get('zip')||'';if(!/^\d{5}$/.test(zip))throw Error('ZIP must be five digits');
  return {airnowZip:zip};
 }
 case 'cfpb':{
  const zip=p.get('zip')||'';if(zip&&!/^\d{5}$/.test(zip))throw Error('ZIP must be five digits');
  const dateMin=p.get('date_min')||'',dateMax=p.get('date_max')||'';
  for(const d of [dateMin,dateMax])if(d&&!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error('CFPB dates must be YYYY-MM-DD');
  u=make('https://www.consumerfinance.gov/data-research/consumer-complaints/search/api/v1/',{
   size:limit,sort:'created_date_desc',no_highlight:'true',state:state.toUpperCase(),
   ...(zip?{zip_code:zip}:{}),...(query('q')?{search_term:query('q')}:{ }),
   ...(dateMin?{date_received_min:dateMin}:{}),...(dateMax?{date_received_max:dateMax}:{})
  });break;}
 case 'cms':{
  const record=p.get('record')||'enrollment';
  if(record==='physician_stats'){
   u=make('https://data.cms.gov/data-api/v1/dataset/4d0b2df0-1e99-4db7-a574-a571d99217f1/data-viewer/stats',{
    'filter[Rndrng_Prvdr_State_Abrvtn]':state.toUpperCase()
   });
  }else if(record==='enrollment'){
   u=make('https://data.cms.gov/data-api/v1/dataset/2457ea29-fc82-48b0-86ec-3b0755de7515/data',{size:limit,offset:0,'filter[STATE_CD]':state.toUpperCase()});
  }else throw Error('Invalid CMS record type');
  break;
 }
 case 'hmda':{
  const year=Number(p.get('year')||2025);if(!Number.isInteger(year)||year<2018||year>2025)throw Error('HMDA year must be 2018–2025');
  u=make('https://ffiec.cfpb.gov/v2/data-browser-api/view/aggregations',{
   years:year,...(county?{counties:county}:{states:state.toUpperCase()}),actions_taken:'1,2,3'
  });break;}
 case 'federalregister':u=make('https://www.federalregister.gov/api/v1/documents.json',{per_page:limit,order:'newest',...(query('q')?{'conditions[term]':query('q')}:{})});break;
 case 'sec':{
  const search=query('q');
  if(search)return {secSearch:search};
  const cik=p.get('cik')||'';if(!/^\d{1,10}$/.test(cik))throw Error('SEC requires a company search or numeric CIK (1–10 digits)');
  u='https://data.sec.gov/submissions/CIK'+cik.padStart(10,'0')+'.json';
  options.headers['User-Agent']='POLITICS research website contact alex.ayvazian@outlook.com';
  break;}
 case 'usaspending':{
  /* Preserve the existing County Atlas contract. The new Federal Spending page
     always sends an explicit mode, so legacy county reads remain unchanged. */
  if(!p.get('mode')&&county){
   u='https://api.usaspending.gov/api/v2/search/spending_by_geography/';
   const to=new Date().toISOString().slice(0,10),from=String(Number(to.slice(0,4))-2)+to.slice(4);
   options={method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({filter:{time_period:[{start_date:from,end_date:to}]},geo_layer:'county',geo_layer_filters:[county],scope:'place_of_performance',spending_type:'obligation'})};
   break;
  }
  const mode=p.get('mode')||'geography';
  if(!['geography','agency','subagency'].includes(mode))throw Error('Invalid USAspending mode');
  const fyRaw=p.get('fy')||'all';
  if(fyRaw!=='all'&&!/^202[4-7]$/.test(fyRaw))throw Error('USAspending fiscal year must be 2024–2027 or all');
  const awardType=p.get('award_type')||'all';
  const awardCodes={
   all:["02","03","04","05","06","07","08","09","10","11","A","B","C","D","IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"],
   contracts:["A","B","C","D","IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"],
   grants:["02","03","04","05"],
   direct_payments:["06","10"],
   loans:["07","08"],
   other:["09","11"]
  };
  if(!Object.hasOwn(awardCodes,awardType))throw Error('Invalid USAspending award type');
  const today=new Date().toISOString().slice(0,10);
  let startDate='2023-10-01',endDate=today;
  if(fyRaw!=='all'){
   const fy=Number(fyRaw);
   startDate=(fy-1)+'-10-01';
   const fyEnd=fy+'-09-30';
   endDate=fyEnd<today?fyEnd:today;
  }
  const filters={time_period:[{start_date:startDate,end_date:endDate}],award_type_codes:awardCodes[awardType]};
  if(mode==='agency'||mode==='subagency'){
   const page=num('page',1,10);
   u='https://api.usaspending.gov/api/v2/search/spending_by_category/'+(mode==='agency'?'awarding_agency':'awarding_subagency')+'/';
   options={method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},
    body:JSON.stringify({filters,limit:100,page,spending_level:'transactions'})};
   return {u,options,usaspendingMode:mode};
  }
  const layer=p.get('layer')||'state';
  if(!['state','county'].includes(layer))throw Error('USAspending geography layer must be state or county');
  if(layer==='county'){
   const targetState=(p.get('state')||'').toUpperCase();
   if(!/^[A-Z]{2}$/.test(targetState))throw Error('Two-letter state required for county spending geography');
   filters.place_of_performance_locations=[{country:'USA',state:targetState}];
  }
  u='https://api.usaspending.gov/api/v2/search/spending_by_geography/';
  options={method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({scope:'place_of_performance',geo_layer:layer,spending_type:'obligation',filters})};
  return {u,options,usaspendingMode:'geography'};
 }
 default:throw Error('Unknown keyless provider');
 }
 return {u,options};
}

/* Two documented provider APIs require credentials and cannot run keyless. */
const ACCESS_REQUIRED={
 epa_aqs:['environment','EPA validated county air-monitor summaries (historical)','EPA_AQS_KEY','EPA_AQS_EMAIL',86400],
 fcc_broadband:['infrastructure','FCC broadband availability-release metadata','FCC_BDC_TOKEN','FCC_BDC_USERNAME',86400]
};
function authenticatedPublicRoute(id,p,env){
 const b=ACCESS_REQUIRED[id],apiKey=key(env,b[2]),account=key(env,b[3]);
 if(!apiKey||!account)throw Error('Missing '+b[2]+' and/or '+b[3]);
 let u,options={headers:{Accept:'application/json'}};
 if(id==='epa_aqs'){
  const county=p.get('county')||'';
  if(!/^\d{5}$/.test(county))throw Error('EPA AQS needs a five-digit county FIPS');
  const year=Number(p.get('year')||2025);
  if(!Number.isInteger(year)||year<2000||year>2025)throw Error('Historical AQS year must be 2000–2025');
  const d=String(year);
  u=new URL('https://aqs.epa.gov/data/api/dailyData/byCounty');
  for(const [k,v] of Object.entries({email:account,key:apiKey,param:'88101',bdate:d+'0101',edate:d+'0107',state:county.slice(0,2),county:county.slice(2)}))u.searchParams.set(k,v);
  u=u.toString();
 }else{
  u='https://broadbandmap.fcc.gov/api/public/map/listAsOfDates';
  options.headers.username=account;options.headers.hash_value=apiKey;
 }
 return {u,options};
}

const CATALOG={
 bea:['BEA_API_KEY','economy','County personal income'],
 bls:['BLS_API_KEY','economy','County unemployment or national CPI'],
 census:['CENSUS-API-KEY','economy','County income and poverty'],
 congress:['CONGRESS_API_KEY','policy','Federal legislation'],
 datagov:['DATA_GOV_API_KEY','research','Federal datasets catalog'],
 eia:['EIA_API_KEY','economy','State residential electricity prices'],
 fda:['FDA_API_KEY','health','Veterinary adverse-event reports (not prices)'],
 fdic:['FDIC_API_KEY','finance','Bank institutions'],
 fec:['FEC_API_KEY','influence','Federal candidate records'],
 fred:['FEDERAL_RESERVE_API_KEY','economy','Economic indicators'],
 govinfo:['GOVINFO_API_KEY','policy','Federal publications'],
 lda:['LDA_API_KEY','influence','Federal lobbying filings'],
 maptiler:['MAPTILER_API_KEY','geography','Geocoding'],
 noaa:['NOAA_API_KEY','environment','Recent county GHCN-Daily station observations'],
 openstates:['OPENSTATES_API_KEY','policy','State legislation'],
 regulations:['REGULATIONS_API_KEY','policy','Federal rulemaking'],
 usgs:['USGS_API_KEY','environment','Latest continuous streamflow observations by county']
};
const TTL={bea:86400,bls:21600,census:86400,congress:3600,datagov:21600,eia:86400,fda:86400,fdic:86400,fec:3600,fred:21600,govinfo:21600,lda:3600,maptiler:86400,noaa:86400,openstates:3600,regulations:3600,usgs:10800};
/* Match Healthcare Directory: browser CORS is limited to approved FRONTEND_ORIGIN values. */
const CORS={};
function allowedOrigins(env){
 return String(env?.FRONTEND_ORIGIN||'').split(',').map(v=>v.trim().replace(/\/+$/,'')).filter(Boolean);
}
function withOriginCors(response,request,env){
 const headers=new Headers(response.headers);
 for(const name of ['Access-Control-Allow-Origin','Access-Control-Allow-Headers','Access-Control-Allow-Methods','Access-Control-Max-Age'])headers.delete(name);
 const vary=headers.get('Vary');
 if(vary!=='*' && !(vary||'').toLowerCase().split(',').some(v=>v.trim()==='origin'))headers.set('Vary',vary?vary+', Origin':'Origin');
 const origin=request.headers?.get?.('Origin')||null;
 if(origin && allowedOrigins(env).includes(origin)){
  headers.set('Access-Control-Allow-Origin',origin);
  headers.set('Access-Control-Allow-Methods','GET, OPTIONS');
  headers.set('Access-Control-Allow-Headers','Accept, Content-Type');
  headers.set('Access-Control-Max-Age','86400');
 }
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
const json=(data,status=200,ttl=0)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json',...CORS,'Cache-Control':ttl?'public, max-age=60, s-maxage='+ttl:'no-store'}});
const key=(env,name)=>typeof env[name]==='string'&&env[name].trim()?env[name].trim():null;
/* api.data.gov 40-character keys work across participating federal agencies.
 * Use the already validated FEC key if an older Congress binding is malformed.
 * Never expose the fallback credential to callers. */
const congressApiKey=env=>{
 const value=key(env,'CONGRESS_API_KEY');
 if(value?.length===40)return value;
 const alternate=key(env,'FEC_API_KEY');
 return alternate?.length===40?alternate:value;
};
const qs=(url,query)=>{const u=new URL(url);for(const [k,v] of Object.entries(query||{}))if(v!==null&&v!==undefined&&v!=='')u.searchParams.set(k,String(v));return u.toString();};
const limited=(v,regexp,max)=>typeof v==='string'&&v.length<=max&&regexp.test(v)?v:null;
const maxRows=(p,n=10)=>{const v=Number(p.get('limit'));return Number.isInteger(v)&&v>0&&v<=25?v:n;};
function currentCongressNumber(now=new Date()){
 const year=now.getUTCFullYear();
 return Math.floor((year-1789)/2)+1;
}
function target(id,p,env){
 const k=id==='congress'?congressApiKey(env):key(env,CATALOG[id][0]),f=limited(p.get('county'),/^\d{5}$/,5);
 const s=limited(p.get('state'),/^[A-Za-z]{2}$/,2)?.toUpperCase()||'CA';
 const q=limited(p.get('q')||'',/^[\p{L}\p{N}\s,.'()\-]{0,70}$/u,70)||'';
 const n=maxRows(p);let u,options={headers:{Accept:'application/json'}};
 if(!k&&id!=='fdic')throw Error('Missing '+CATALOG[id][0]);
 switch(id){
 case 'bea':{
  if(!f)throw Error('Five-digit county FIPS required');
  const year=Number(p.get('year')||2024);
  if(!Number.isInteger(year)||year<1969||year>2026)throw Error('Invalid BEA county year');
  u=qs('https://apps.bea.gov/api/data/',{UserID:k,method:'GetData',DataSetName:'Regional',TableName:'CAINC1',LineCode:'3',GeoFIPS:f,Year:year,ResultFormat:'JSON'});break;
 }
 case 'bls':u='https://api.bls.gov/publicAPI/v2/timeseries/data/';options={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({seriesid:[f?'LAUCN'+f+'0000000003':'CUUR0000SA0'],registrationkey:k})};break;
 case 'census':if(!f)throw Error('Five-digit county FIPS required');u=qs('https://api.census.gov/data/2024/acs/acs5',{get:'NAME,B19013_001E,B17001_001E,B17001_002E',for:'county:'+f.slice(2),in:'state:'+f.slice(0,2),key:k});break;
 case 'congress':{
  if(p.get('record')==='members'){
   const state=p.get('state')||'',page=Number(p.get('page')||1);
   if(!/^[A-Z]{2}$/.test(state)||!Number.isInteger(page)||page<1||page>100)throw Error('Invalid member state or page');
   u=qs('https://api.congress.gov/v3/member/'+state,{format:'json',offset:(page-1)*25,limit:25});
   options.headers['X-Api-Key']=k;
   break;
  }
  const congress=currentCongressNumber();
  u=qs('https://api.congress.gov/v3/bill/'+congress,{api_key:k,format:'json',limit:n,sort:'updateDate+desc'});
  break;
 }
 case 'datagov':
  u=qs('https://api.gsa.gov/technology/datagov/v4/search',{q:q||'housing affordability',per_page:n,sort:'relevance'});
  options.headers['X-Api-Key']=k;break;
 case 'eia':u=qs('https://api.eia.gov/v2/electricity/retail-sales/data/',{api_key:k,frequency:'monthly','data[0]':'price','facets[stateid][]':s,'facets[sectorid][]':'RES','sort[0][column]':'period','sort[0][direction]':'desc',length:n});break;
 case 'fda':{
  const ingredient=q.replaceAll('"','').trim();
  u=qs('https://api.fda.gov/animalandveterinary/event.json',{
   api_key:k,...(ingredient?{search:'drug.active_ingredients.name:"'+ingredient+'"'}:{}),
   sort:'original_receive_date:desc',limit:n
  });
  break;
 }
 case 'fdic':u=qs('https://banks.data.fdic.gov/api/institutions',{filters:'STALP:'+s,limit:n,format:'json'});break;
 case 'fec':if(!q)throw Error('Candidate q required');u=qs('https://api.open.fec.gov/v1/candidates/search/',{api_key:k,q,per_page:n});break;
 case 'fred':{const series=limited(p.get('series')||'UNRATE',/^[A-Z0-9._-]{2,30}$/,30);if(!series)throw Error('Invalid series');u=qs('https://api.stlouisfed.org/fred/series/observations',{series_id:series,api_key:k,file_type:'json',limit:n,sort_order:'desc'});break;}
 case 'govinfo':{
  if(!q)throw Error('GovInfo search query required');
  u=qs('https://api.govinfo.gov/search',{api_key:k});
  options={
   method:'POST',
   headers:{'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({
    query:q,pageSize:String(n),offsetMark:'*',resultLevel:'default',historical:false,
    sorts:[{field:'publishdate',sortOrder:'DESC'}]
   })
  };
  break;
 }
 case 'lda':{
  const mode=p.get('mode')||'issue';
  if(!['issue','client','registrant','all'].includes(mode))throw Error('Invalid LDA search mode');
  if(mode!=='all'&&!q)throw Error('LDA search query required');
  const year=Number(p.get('year')||2026);
  if(!Number.isInteger(year)||year<1999||year>2026)throw Error('Invalid LDA filing year');
  const page=Number(p.get('page')||1);
  if(!Number.isInteger(page)||page<1||page>5000)throw Error('Invalid LDA page');
  const pageSize=Number(p.get('limit')||25);
  if(!Number.isInteger(pageSize)||pageSize<1||pageSize>100)throw Error('Invalid LDA page size');
  const field={issue:'filing_specific_lobbying_issues',client:'client_name',registrant:'registrant_name'}[mode];
  const params={page_size:pageSize,page,filing_year:year,ordering:'-dt_posted'};
  if(field)params[field]=q;
  u=qs('https://lda.gov/api/v1/filings/',params);
  options.headers.Authorization='Token '+k;break;
 }
 case 'maptiler':if(!q)throw Error('Location q required');u=qs('https://api.maptiler.com/geocoding/'+encodeURIComponent(q)+'.json',{key:k,limit:Math.min(n,5)});break;
 case 'noaa':{
  if(f){
   const daysRaw=Number(p.get('days')||30);
   if(!Number.isInteger(daysRaw)||daysRaw<1||daysRaw>30)throw Error('NOAA days must be 1–30');
   const end=new Date(),start=new Date(end.getTime()-(daysRaw-1)*86400000);
   const day=d=>d.toISOString().slice(0,10);
   u=qs('https://www.ncei.noaa.gov/cdo-web/api/v2/data',{
    datasetid:'GHCND',locationid:'FIPS:'+f,startdate:day(start),enddate:day(end),
    units:'standard',datatypeid:'TMAX,TMIN,PRCP',sortfield:'date',sortorder:'desc',
    includemetadata:'false',limit:n
   });
  }else u=qs('https://www.ncei.noaa.gov/cdo-web/api/v2/datasets',{limit:n});
  options.headers.token=k;break;
 }
 case 'openstates':{
  const resource=p.get('record')||'bills';
  if(!['bills','people'].includes(resource))throw Error('Invalid Open States record type');
  const pageRaw=Number(p.get('page')||1);
  if(!Number.isInteger(pageRaw)||pageRaw<1||pageRaw>20)throw Error('Invalid Open States page');
  u=qs('https://v3.openstates.org/'+resource,{jurisdiction:limited(p.get('jurisdiction')||'ca',/^[a-z]{2,20}$/i,20),per_page:n,page:pageRaw,...(q?{q}:{})});
  options.headers['X-API-KEY']=k;break;
 }
 case 'regulations':u=qs('https://api.regulations.gov/v4/documents',{'page[size]':n,sort:'-postedDate',...(q?{'filter[searchTerm]':q}:{})});options.headers['X-Api-Key']=k;break;
 case 'usgs':{
  if(f){
   u=qs('https://api.waterdata.usgs.gov/ogcapi/v1/collections/latest-continuous/items',{
    f:'json',limit:n,state_code:f.slice(0,2),county_code:f.slice(2),
    parameter_code:'00060',api_key:k
   });
  }else u=qs('https://api.waterdata.usgs.gov/ogcapi/v1/collections/latest-continuous/items',{f:'json',limit:n,api_key:k});
  break;
 }
 }
 return {u,options};
}
let lobbyCounter=0;
async function getUpstream(id,route,env,fetcher){
 if(id==='sec'&&route?.secSearch){
  const upstream=await fetcher('https://www.sec.gov/files/company_tickers.json',{headers:{Accept:'application/json','User-Agent':'POLITICS research website contact alex.ayvazian@outlook.com'}});
  if(!upstream.ok)return upstream;
  let raw;try{raw=await upstream.json();}catch(_){return new Response('{}',{status:502});}
  const needle=route.secSearch.toLowerCase();
  const results=Object.values(raw||{}).filter(row=>{
   const ticker=String(row?.ticker||'').toLowerCase(),title=String(row?.title||'').toLowerCase();
   return ticker===needle||ticker.includes(needle)||title.includes(needle);
  }).slice(0,12).map(row=>({
   cik:String(row?.cik_str??'').padStart(10,'0'),
   ticker:String(row?.ticker||'').slice(0,12),
   title:String(row?.title||'').slice(0,180)
  })).filter(row=>/^\d{10}$/.test(row.cik)&&row.title);
  return new Response(JSON.stringify({results}),{status:200,headers:{'Content-Type':'application/json'}});
 }
 if(id==='airnow'){
  const zip=route.airnowZip;
  const zipResponse=await fetcher('https://files.airnowtech.org/airnow/today/cityzipcodes.csv',{headers:{Accept:'text/plain'}});
  if(!zipResponse.ok)return zipResponse;
  const zipText=await zipResponse.text();
  const mapping=zipText.split(/\r?\n/).map(line=>line.split('|')).find(parts=>parts[2]===zip);
  if(!mapping)return new Response(JSON.stringify([]),{status:200,headers:{'Content-Type':'application/json'}});
  const [area,state]=mapping;
  const reportResponse=await fetcher('https://files.airnowtech.org/airnow/today/reportingarea.dat',{headers:{Accept:'text/plain'}});
  if(!reportResponse.ok)return reportResponse;
  const reportText=await reportResponse.text();
  const observations=[];
  for(const line of reportText.split(/\r?\n/)){
   const parts=line.split('|');
   if(parts.length<17||parts[5]!=='O'||parts[7]!==area||parts[8]!==state)continue;
   const hour=String(parts[2]||'').match(/^(\d{1,2}):/);
   observations.push({
    DateObserved:parts[1]||parts[0]||null,
    HourObserved:hour?Number(hour[1]):null,
    LocalTimeZone:parts[3]||null,
    ReportingArea:parts[7],
    StateCode:parts[8],
    Latitude:Number(parts[9]),
    Longitude:Number(parts[10]),
    ParameterName:parts[11],
    AQI:Number(parts[12]),
    Category:{Name:parts[13]||'Unavailable'},
    ActionDay:parts[14]==='Yes',
    Agency:parts[16]||null
   });
  }
  return new Response(JSON.stringify(observations),{status:200,headers:{'Content-Type':'application/json'}});
 }
 return fetcher(route.u,route.options);
}
function clean(obj,depth=0){
 if(depth>=6)return null;
 if(Array.isArray(obj))return obj.slice(0,35).map(x=>clean(x,depth+1));
 if(obj&&typeof obj==='object'){const o={};for(const [k,v] of Object.entries(obj).slice(0,70))if(!/apikey|api_key|token|password|credential|authorization/i.test(k))o[k]=clean(v,depth+1);return o;}
 if(typeof obj==='string'){
  return obj.slice(0,3000).replace(/https?:\/\/[^\s"'<>]+/g,match=>{
   try{const u=new URL(match);for(const name of [...u.searchParams.keys()])if(/key|token|auth|email|password|username/i.test(name))u.searchParams.delete(name);return u.toString();}
   catch{return match;}
  });
 }
 return obj;
}
function cleanLdaFiling(row){
 const safe=(value,max=3000)=>String(value??'').slice(0,max);
 const party=node=>node&&typeof node==='object'?{
  id:node.id??null,
  name:safe(node.name,300),
  ...(node.general_description?{general_description:safe(node.general_description,1000)}:{}),
  ...(node.state?{state:safe(node.state,20)}:{}),
  ...(node.state_display?{state_display:safe(node.state_display,120)}:{}),
  ...(node.country?{country:safe(node.country,80)}:{}),
  ...(node.country_display?{country_display:safe(node.country_display,120)}:{})
 }:null;
 return {
  filing_uuid:safe(row?.filing_uuid,80),
  filing_type:safe(row?.filing_type,30),
  filing_type_display:safe(row?.filing_type_display,160),
  filing_year:Number(row?.filing_year)||null,
  filing_period:safe(row?.filing_period,80),
  filing_period_display:safe(row?.filing_period_display,160),
  filing_document_url:safe(row?.filing_document_url,500),
  income:row?.income??null,
  expenses:row?.expenses??null,
  expenses_method:safe(row?.expenses_method,80),
  expenses_method_display:safe(row?.expenses_method_display,160),
  dt_posted:safe(row?.dt_posted,80),
  registrant:party(row?.registrant),
  client:party(row?.client),
  lobbying_activities:(Array.isArray(row?.lobbying_activities)?row.lobbying_activities:[]).slice(0,60).map(activity=>({
   general_issue_code:safe(activity?.general_issue_code,30),
   general_issue_code_display:safe(activity?.general_issue_code_display,180),
   description:safe(activity?.description,12000),
   foreign_entity_issues:safe(activity?.foreign_entity_issues,6000),
   government_entities:(Array.isArray(activity?.government_entities)?activity.government_entities:[]).slice(0,60).map(entity=>({
    id:entity?.id??null,
    name:safe(entity?.name||entity?.government_entity_name||entity?.government_entity?.name,220)
   })).filter(entity=>entity.name),
   lobbyists:(Array.isArray(activity?.lobbyists)?activity.lobbyists:[]).slice(0,100).map(entry=>{
    const person=entry?.lobbyist&&typeof entry.lobbyist==='object'?entry.lobbyist:{};
    return {
     lobbyist:{
      id:person.id??null,
      prefix:safe(person.prefix,30),
      prefix_display:safe(person.prefix_display,30),
      first_name:safe(person.first_name,100),
      middle_name:safe(person.middle_name,100),
      last_name:safe(person.last_name,140),
      suffix:safe(person.suffix,40),
      suffix_display:safe(person.suffix_display,40)
     },
     covered_position:safe(entry?.covered_position,3000),
     new:entry?.new===true
    };
   }).filter(entry=>entry.lobbyist.first_name||entry.lobbyist.last_name)
  })),
  foreign_entities:(Array.isArray(row?.foreign_entities)?row.foreign_entities:[]).slice(0,50).map(entity=>clean(entity)),
  affiliated_organizations:(Array.isArray(row?.affiliated_organizations)?row.affiliated_organizations:[]).slice(0,50).map(org=>clean(org)),
  conviction_disclosures:(Array.isArray(row?.conviction_disclosures)?row.conviction_disclosures:[]).slice(0,50).map(item=>clean(item))
 };
}
function cleanLda(body){
 if(!body||typeof body!=='object')return {};
 return {
  count:Number(body.count)||0,
  next:typeof body.next==='string'?body.next.slice(0,1000):null,
  previous:typeof body.previous==='string'?body.previous.slice(0,1000):null,
  results:Array.isArray(body.results)?body.results.slice(0,100).map(cleanLdaFiling):[]
 };
}
function cleanFederalSpending(body){
 if(!body||typeof body!=='object')return {};
 const cap=body.geo_layer==='county'?400:body.geo_layer==='state'?80:100;
 const results=Array.isArray(body.results)?body.results.slice(0,cap).map(row=>{
  const out={};
  for(const key of ['id','code','name','agency_slug','agency_name','agency_abbreviation','amount','total_outlays','shape_code','display_name','aggregated_amount']){
   const value=row?.[key];
   if(value!==undefined&&value!==null)out[key]=typeof value==='string'?value.slice(0,240):value;
  }
  return out;
 }):[];
 const page=body.page_metadata&&typeof body.page_metadata==='object'?{
  page:Number(body.page_metadata.page)||1,
  next:body.page_metadata.next??null,
  previous:body.page_metadata.previous??null,
  hasNext:!!body.page_metadata.hasNext,
  hasPrevious:!!body.page_metadata.hasPrevious
 }:null;
 return {category:body.category||null,geo_layer:body.geo_layer||null,results,...(page?{page_metadata:page}:{})};
}
function cfpbSummary(body){
 const buckets=node=>Array.isArray(node)?node.slice(0,12).map(row=>({
  key:typeof row?.key==='string'?row.key.slice(0,180):String(row?.key??'').slice(0,180),
  doc_count:Number.isFinite(Number(row?.doc_count))?Number(row.doc_count):0
 })).filter(row=>row.key):[];
 const total=Number(body?.hits?.total?.value);
 return {
  total:Number.isFinite(total)?total:0,
  issue:buckets(body?.aggregations?.issue?.issue?.buckets),
  timely:buckets(body?.aggregations?.timely?.timely?.buckets),
  company_response:buckets(body?.aggregations?.company_response?.company_response?.buckets)
 };
}

/* Scheduled nationwide ingest — NEVER fetch external providers during a county click.
   Snapshots are D1 rows with explicit source vintage. */
const CENSUS_YEAR=2024;
const CENSUS_FIELDS='NAME,B01001_001E,B19013_001E,B17001_001E,B17001_002E,B25064_001E';
const CENSUS_PUBLIC_URL='https://api.census.gov/data/'+CENSUS_YEAR+'/acs/acs5';
const snapshotHeaders={'Cache-Control':'public, max-age=300, s-maxage=1800'};
function validAcsNumber(value){
 const n=Number(value);
 return value!==null&&value!==''&&Number.isFinite(n)&&n>=0&&n!==-666666666&&n!==-999999999?n:null;
}
function normalizeCensus(rows){
 if(!Array.isArray(rows)||rows.length<2||!Array.isArray(rows[0]))throw Error('Invalid Census response');
 const columns=rows[0];
 const indexes=Object.fromEntries(columns.map((name,index)=>[name,index]));
 for(const col of ['NAME','B01001_001E','B19013_001E','B17001_001E','B17001_002E','B25064_001E','state','county'])
  if(!Object.hasOwn(indexes,col))throw Error('Census column missing');
 const counties={};
 for(const row of rows.slice(1)){
  const state=String(row[indexes.state]||''),county=String(row[indexes.county]||'');
  if(!/^\d{2}$/.test(state)||!/^\d{3}$/.test(county))continue;
  const povertyTotal=validAcsNumber(row[indexes.B17001_001E]);
  const povertyBelow=validAcsNumber(row[indexes.B17001_002E]);
  counties[state+county]={
   name:String(row[indexes.NAME]||'').slice(0,150),
   population:validAcsNumber(row[indexes.B01001_001E]),
   medianHouseholdIncome:validAcsNumber(row[indexes.B19013_001E]),
   medianGrossRent:validAcsNumber(row[indexes.B25064_001E]),
   povertyRate:povertyTotal>0&&povertyBelow!==null?Math.round(povertyBelow/povertyTotal*1000)/10:null
  };
 }
 return counties;
}
async function refreshCensusSnapshot(env,fetchImpl=fetch,now=new Date()){
 if(!env?.COUNTY_DB)throw Error('COUNTY_DB D1 binding missing');
 const apiKey=env['CENSUS-API-KEY'];
 if(!apiKey)throw Error('Census API credential not configured');
 const u=new URL(CENSUS_PUBLIC_URL);
 u.searchParams.set('get',CENSUS_FIELDS);
 u.searchParams.set('for','county:*');
 u.searchParams.set('in','state:*');
 u.searchParams.set('key',apiKey);
 const res=await fetchImpl(u.toString(),{headers:{Accept:'application/json'}});
 if(!res.ok)throw Error('Census upstream HTTP '+res.status);
 const rows=await res.json();
 const counties=normalizeCensus(rows);
 const count=Object.keys(counties).length;
 if(count<2900)throw Error('Incomplete national Census dataset ('+count+' counties); previous snapshot retained');
 const payload=JSON.stringify({source:'U.S. Census Bureau ACS 2024 5-Year',sourceUrl:CENSUS_PUBLIC_URL,period:'2020–2024',year:CENSUS_YEAR,refreshedAt:now.toISOString(),count,counties});
 await env.COUNTY_DB.prepare('INSERT INTO county_snapshots (source, snapshot_json, refreshed_at, record_count) VALUES (?, ?, ?, ?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('census_acs5',payload,now.toISOString(),count).run();
 return {count,refreshedAt:now.toISOString()};
}
async function getSnapshot(env){
 if(!env?.COUNTY_DB)return new Response(JSON.stringify({status:'storage_not_configured',count:0}),{status:503,headers:{'Content-Type':'application/json',...snapshotHeaders}});
 try{
  const record=await env.COUNTY_DB.prepare('SELECT snapshot_json FROM county_snapshots WHERE source = ?').bind('census_acs5').first();
  return new Response(record?.snapshot_json||JSON.stringify({status:'pending',count:0,message:'The first scheduled national collection has not completed.'}),{status:200,headers:{'Content-Type':'application/json',...snapshotHeaders}});
 }catch(_){return new Response(JSON.stringify({status:'storage_unavailable',count:0}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});}
}


/* County categories are collected nationwide in scheduled bulk queries only.
 * Seven independent D1 databases prevent giant rows and isolate failed refreshes.
 * The source year (ACS 2024) is different from each scheduled fetch timestamp. */
const COUNTY_CATEGORY_CONFIG={"specs":{"housing":[["medianHomeValue","DP04","DP04_0089E","Median owner-occupied home value","currency"],["ownerOccupiedPct","DP04","DP04_0046PE","Owner-occupied housing","percent"],["renterOccupiedPct","DP04","DP04_0047PE","Renter-occupied housing","percent"],["vacantHousingPct","DP04","DP04_0003PE","Vacant housing units","percent"],["rentalVacancyRate","DP04","DP04_0005E","Rental vacancy rate","percent"],["mortgagedOwnersPct","DP04","DP04_0091PE","Owners with a mortgage","percent"],["medianMonthlyMortgageCost","DP04","DP04_0101E","Median monthly costs with mortgage","currency"],["mortgageCost35PlusPct","DP04","DP04_0115PE","Mortgage owners spending 35%+ of income","percent"],["medianGrossRent","DP04","DP04_0134E","Median gross monthly rent","currency"],["rentCost30to34Pct","DP04","DP04_0141PE","Renters spending 30–34.9% of income","percent"],["rentCost35PlusPct","DP04","DP04_0142PE","Renters spending 35%+ of income","percent"],["rent2000to2499Pct","DP04","DP04_0131PE","Rents $2,000–$2,499","percent"],["rent3000PlusPct","DP04","DP04_0133PE","Rents $3,000+","percent"]],"jobs":[["laborForceParticipationPct","DP03","DP03_0002PE","Population in labor force","percent"],["unemploymentRatePct","DP03","DP03_0009PE","Civilian unemployment rate","percent"],["femaleLaborForceParticipationPct","DP03","DP03_0011PE","Women in labor force","percent"],["meanCommuteMinutes","DP03","DP03_0025E","Average travel time to work","decimal"],["workFromHomePct","DP03","DP03_0024PE","Workers working from home","percent"],["driveAlonePct","DP03","DP03_0019PE","Workers driving alone","percent"],["publicTransitPct","DP03","DP03_0021PE","Workers using public transit","percent"],["managementJobsPct","DP03","DP03_0027PE","Management/business/science/arts occupations","percent"],["serviceJobsPct","DP03","DP03_0028PE","Service occupations","percent"],["constructionJobsPct","DP03","DP03_0030PE","Natural resources/construction/maintenance occupations","percent"],["manufacturingIndustryPct","DP03","DP03_0035PE","Manufacturing industry workers","percent"],["retailIndustryPct","DP03","DP03_0037PE","Retail industry workers","percent"],["healthcareEducationIndustryPct","DP03","DP03_0042PE","Education and healthcare industry workers","percent"],["governmentWorkersPct","DP03","DP03_0048PE","Government workers","percent"],["medianWorkerEarnings","DP03","DP03_0092E","Median annual worker earnings","currency"],["medianMenFullTimeEarnings","DP03","DP03_0093E","Median earnings, male full-time workers","currency"],["medianWomenFullTimeEarnings","DP03","DP03_0094E","Median earnings, female full-time workers","currency"]],"income":[["medianHouseholdIncome","DP03","DP03_0062E","Median household income","currency"],["perCapitaIncome","DP03","DP03_0088E","Income per person","currency"],["medianFamilyIncome","DP03","DP03_0086E","Median family income","currency"],["householdsUnder10kPct","DP03","DP03_0052PE","Households earning under $10,000","percent"],["households50to74kPct","DP03","DP03_0057PE","Households earning $50–74,999","percent"],["households100to149kPct","DP03","DP03_0059PE","Households earning $100–149,999","percent"],["households200kPlusPct","DP03","DP03_0061PE","Households earning $200,000+","percent"],["householdsOnSocialSecurityPct","DP03","DP03_0066PE","Households receiving Social Security","percent"],["householdsOnSSIPct","DP03","DP03_0070PE","Households receiving Supplemental Security Income","percent"],["householdsOnCashAssistancePct","DP03","DP03_0072PE","Households receiving cash assistance","percent"],["householdsReceivingSNAPPct","DP03","DP03_0074PE","Households receiving SNAP benefits","percent"],["familiesBelowPovertyPct","DP03","DP03_0119PE","Families below poverty level","percent"],["childrenBelowPovertyPct","DP03","DP03_0129PE","Children under 18 below poverty level","percent"],["giniIndex","detail","B19083_001E","Gini index of income inequality","ratio"]],"healthcare":[["insuredPct","DP03","DP03_0096PE","Population with health insurance","percent"],["privateInsurancePct","DP03","DP03_0097PE","Population with private health insurance","percent"],["publicInsurancePct","DP03","DP03_0098PE","Population with public health coverage","percent"],["uninsuredPct","DP03","DP03_0099PE","Population without health insurance","percent"],["uninsuredChildrenPct","DP03","DP03_0101PE","Children without health insurance","percent"],["disabilityPct","DP02","DP02_0072PE","Population with a disability","percent"],["childDisabilityPct","DP02","DP02_0074PE","Children with a disability","percent"],["workingAgeDisabilityPct","DP02","DP02_0076PE","Adults 18–64 with a disability","percent"],["seniorDisabilityPct","DP02","DP02_0078PE","Adults 65+ with a disability","percent"]],"education":[["populationEnrolledSchool","DP02","DP02_0053E","Population enrolled in school","count"],["preschoolEnrollmentPct","DP02","DP02_0054PE","Enrolled students in preschool","percent"],["highSchoolEnrollmentPct","DP02","DP02_0057PE","Enrolled students in high school","percent"],["collegeEnrollmentPct","DP02","DP02_0058PE","Enrolled students in college/graduate school","percent"],["highSchoolGradOrHigherPct","DP02","DP02_0067PE","Adults with high-school diploma or higher","percent"],["bachelorsOrHigherPct","DP02","DP02_0068PE","Adults with bachelor's degree or higher","percent"],["graduateDegreePct","DP02","DP02_0066PE","Adults with graduate/professional degree","percent"],["associateDegreePct","DP02","DP02_0064PE","Adults with associate degree","percent"],["someCollegeNoDegreePct","DP02","DP02_0063PE","Adults with some college, no degree","percent"]],"families":[["medianAge","DP05","DP05_0018E","Median age","decimal"],["under18Pct","DP05","DP05_0019PE","Residents under 18","percent"],["seniors65PlusPct","DP05","DP05_0024PE","Residents aged 65+","percent"],["age25to34Pct","DP05","DP05_0010PE","Residents aged 25–34","percent"],["femalePopulationPct","DP05","DP05_0003PE","Female population","percent"],["citizenVotingAgePopulation","DP05","DP05_0106E","Citizen voting-age population","count"],["marriedCoupleHouseholdsPct","DP02","DP02_0002PE","Married-couple households","percent"],["femaleHouseholderWithChildrenPct","DP02","DP02_0011PE","Female householders with children, no spouse/partner","percent"],["householdsWithChildrenPct","DP02","DP02_0014PE","Households with children under 18","percent"],["householdsWithSeniorsPct","DP02","DP02_0015PE","Households with people aged 65+","percent"],["veteransPct","DP02","DP02_0070PE","Civilian veterans aged 18+","percent"]],"infrastructure":[["broadbandHouseholdsPct","DP02","DP02_0154PE","Households with broadband subscription","percent"],["computerHouseholdsPct","DP02","DP02_0153PE","Households with a computer","percent"],["noVehicleHouseholdsPct","DP04","DP04_0058PE","Households without a vehicle","percent"],["oneVehicleHouseholdsPct","DP04","DP04_0059PE","Households with one vehicle","percent"],["twoVehicleHouseholdsPct","DP04","DP04_0060PE","Households with two vehicles","percent"],["threePlusVehicleHouseholdsPct","DP04","DP04_0061PE","Households with three or more vehicles","percent"]]},"cron":{"16 7 * * *":["housing","infrastructure"],"17 7 * * *":["jobs","income"],"18 7 * * *":["healthcare","education"],"19 7 * * *":["families"]},"envNames":{"housing":"CATEGORY_DB_HOUSING","jobs":"CATEGORY_DB_JOBS","income":"CATEGORY_DB_INCOME","healthcare":"CATEGORY_DB_HEALTHCARE","education":"CATEGORY_DB_EDUCATION","families":"CATEGORY_DB_FAMILIES","infrastructure":"CATEGORY_DB_INFRASTRUCTURE"},"keyNames":["CENSUS-API-KEY","CENSUS_API_KEY_2","CENSUS_API_KEY_3","CENSUS_API_KEY_4","CENSUS_API_KEY_5","CENSUS_API_KEY_6"]};
function countyEstimate(value,unit){
 if(value===null||value===undefined||value===''||value==='N'||value==='-')return null;
 const n=Number(value);
 if(!Number.isFinite(n)||n<0)return null;
 if(unit==='percent'&&n>100)return null;
 if(unit==='ratio'&&n>1)return null;
 return n;
}
async function updateCountyCategory(env,category,fetchImpl=fetch,now=new Date()){
 const conf=COUNTY_CATEGORY_CONFIG;
 const fields=conf.specs[category],db=env?.[conf.envNames[category]];
 if(!fields||!db)throw Error('Missing category config or D1: '+category);
 const idx=Object.keys(conf.specs).indexOf(category);
 const apiKey=key(env,'CENSUS-API-KEY') || conf.keyNames.slice(idx%6).concat(conf.keyNames.slice(0,idx%6)).map(n=>key(env,n)).find(Boolean);
 if(!apiKey)throw Error('No Census key configured');
 const groups={};
 for(const item of fields){(groups[item[1]] ||= []).push(item);}
 const counties={};
 for(const [dataset,entries] of Object.entries(groups)){
  const variableCodes=[...new Set(entries.map(x=>x[2]))];
  if(variableCodes.length>49)throw Error('Census profile request over 49 variables');
  const u=new URL('https://api.census.gov/data/2024/acs/acs5'+(dataset==='detail'?'':'/profile'));
  for(const [k,v] of [['get', ['NAME',...variableCodes].join(',')],['for','county:*'],['in','state:*'],['key',apiKey]])u.searchParams.set(k,v);
  const response=await fetchImpl(u.toString(),{headers:{Accept:'application/json'}});
  if(!response.ok)throw Error(category+' '+dataset+' upstream HTTP '+response.status);
  const rows=await response.json();
  if(!Array.isArray(rows)||!Array.isArray(rows[0]))throw Error('Invalid ACS '+dataset+' payload');
  const col=Object.fromEntries(rows[0].map((k,i)=>[k,i]));
  if(['state','county',...variableCodes].some(k=>!Object.hasOwn(col,k)))throw Error('Missing ACS '+dataset+' column');
  const seen=new Set();
  for(const row of rows.slice(1)){
   const state=String(row[col.state]||''),county=String(row[col.county]||'');
   if(!/^\d{2}$/.test(state)||!/^\d{3}$/.test(county))continue;
   const fips=state+county;seen.add(fips);
   const target=(counties[fips] ||= {});
   for(const [name,_dataset,code,_label,unit] of entries)target[name]=countyEstimate(row[col[code]],unit);
  }
  if(seen.size<2900)throw Error('Incomplete nationwide '+dataset+' dataset; saved data unchanged');
 }
 const count=Object.keys(counties).length;
 const metadata=Object.fromEntries(fields.map(([k,dataset,code,label,unit])=>[k,{label,unit,dataset,code}]));
 const snapshot=JSON.stringify({category,source:'U.S. Census Bureau ACS 2024 5-Year',year:2024,period:'2020–2024',
  sourceUrl:'https://api.census.gov/data/2024/acs/acs5/profile',retrievedAt:now.toISOString(),refreshedAt:now.toISOString(),count,fields:metadata,counties});
 if(new TextEncoder().encode(snapshot).length>=1900000)throw Error('County category '+category+' exceeds D1 2MB row limit');
 await db.prepare('INSERT INTO county_snapshots(source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('census_'+category,snapshot,now.toISOString(),count).run();
 return {category,count,fieldCount:fields.length,refreshedAt:now.toISOString()};
}


/* BLS LAUS county labor market: registered API batches. Four measures per
 * county (03 rate, 04 unemployed, 05 employed, 06 labor force) are collected
 * server-side and merged into one D1 snapshot. With 72 counties per half-hour
 * run this uses six <=50-series requests and stays below the registered daily
 * query ceiling while continuously walking the national county roster. */
async function refreshBlsCountyLaborBatch(env,batchIndex,fetchImpl=fetch,now=new Date()){
 const db=env?.CATEGORY_DB_JOBS,apiKey=key(env,'BLS_API_KEY');
 if(!db||!apiKey)throw Error('Missing jobs D1 or BLS credential');
 const censusRow=await db.prepare('SELECT snapshot_json FROM county_snapshots WHERE source=?').bind('census_jobs').first();
 if(!censusRow)return {status:'census_jobs_pending',attempted:0,updated:0};
 let census;
 try{census=JSON.parse(censusRow.snapshot_json)}catch{throw Error('Stored Census jobs snapshot is invalid');}
 const ids=Object.keys(census?.counties||{}).filter(id=>/^\d{5}$/.test(id)&&!id.endsWith('000')).sort();
 if(ids.length<2900)return {status:'incomplete_county_roster',attempted:0,updated:0,totalEligible:ids.length};
 const batchSize=72,batchCount=Math.ceil(ids.length/batchSize);
 const index=((Number(batchIndex)||0)%batchCount+batchCount)%batchCount;
 const selected=ids.slice(index*batchSize,index*batchSize+batchSize);
 if(!selected.length)return {status:'empty_batch',attempted:0,updated:0,batchIndex:index,totalEligible:ids.length};

 const existingRow=await db.prepare('SELECT snapshot_json FROM county_snapshots WHERE source=?').bind('bls_laus_county').first();
 let existing=null;
 try{existing=existingRow?JSON.parse(existingRow.snapshot_json):null}catch{}
 const counties=existing?.source==='U.S. Bureau of Labor Statistics'&&existing?.counties?{...existing.counties}:{};
 const observations={};
 const measures=['03','04','05','06'];
 const seriesIds=[];
 for(const fips of selected){
  for(const measure of measures)seriesIds.push('LAUCN'+fips+'00000000'+measure);
 }
 for(let offset=0;offset<seriesIds.length;offset+=50){
  const chunk=seriesIds.slice(offset,offset+50);
  const response=await fetchImpl('https://api.bls.gov/publicAPI/v2/timeseries/data/',{
   method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},
   body:JSON.stringify({seriesid:chunk,registrationkey:apiKey})
  });
  if(!response.ok)throw Error('BLS LAUS HTTP '+response.status);
  const raw=await response.json();
  if(raw?.status!=='REQUEST_SUCCEEDED')throw Error('BLS LAUS request failed: '+String(raw?.message?.[0]||raw?.status||'unknown'));
  const series=Array.isArray(raw?.Results?.series)?raw.Results.series:
   Array.isArray(raw?.Results?.[0]?.series)?raw.Results[0].series:[];
  for(const item of series){
   const id=String(item?.seriesID||'');
   const fips=id.slice(5,10),measure=id.slice(-2);
   if(!selected.includes(fips)||!measures.includes(measure))continue;
   const target=(observations[fips] ||= {});
   const values=(target[measure] ||= {});
   for(const point of Array.isArray(item?.data)?item.data:[]){
    const year=String(point?.year||''),period=String(point?.period||'');
    if(!/^20\d{2}$/.test(year)||!/^M(?:0[1-9]|1[0-2])$/.test(period))continue;
    const value=Number(String(point?.value??'').replaceAll(',',''));
    if(!Number.isFinite(value)||value<0)continue;
    values[year+'-'+period.slice(1)]=value;
   }
  }
 }

 let updated=0;
 for(const fips of selected){
  const obs=observations[fips];
  if(!obs||measures.some(measure=>!obs[measure]))continue;
  const common=Object.keys(obs['03']).filter(period=>measures.every(measure=>Object.hasOwn(obs[measure],period))).sort().reverse();
  if(!common.length)continue;
  const period=common[0];
  counties[fips]={
   unemploymentRatePct:Math.round(obs['03'][period]*10)/10,
   unemployed:Math.round(obs['04'][period]),
   employed:Math.round(obs['05'][period]),
   laborForce:Math.round(obs['06'][period]),
   period
  };
  updated++;
 }
 const count=Object.keys(counties).length;
 const latestPeriod=Object.values(counties).map(row=>row?.period).filter(Boolean).sort().at(-1)||null;
 const snapshot=JSON.stringify({
  source:'U.S. Bureau of Labor Statistics',dataset:'Local Area Unemployment Statistics (LAUS)',
  sourceUrl:'https://www.bls.gov/lau/tables.htm',retrievedAt:now.toISOString(),
  seasonalAdjustment:'Not seasonally adjusted',latestPeriod,count,totalEligible:ids.length,
  collectionStatus:count>=ids.length?'complete':'partial',batchIndex:index,batchSize,
  coverage:'Latest available monthly county LAUS labor-force measures collected from registered BLS Public Data API series. County estimates are by place of residence.',
  fields:{
   unemploymentRatePct:{label:'Unemployment rate',unit:'percent'},
   unemployed:{label:'Unemployed residents',unit:'count'},
   employed:{label:'Employed residents',unit:'count'},
   laborForce:{label:'Civilian labor force',unit:'count'}
  },counties
 });
 if(new TextEncoder().encode(snapshot).length>=1900000)throw Error('BLS county labor snapshot exceeds D1 2MB row limit');
 await db.prepare('INSERT INTO county_snapshots(source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('bls_laus_county',snapshot,now.toISOString(),count).run();
 return {source:'BLS LAUS',batchIndex:index,batchCount,attempted:selected.length,updated,count,totalEligible:ids.length,latestPeriod};
}

/* BEA CAINC1: official annual county per-capita personal income. The collector
 * discovers the newest published year first, then requests all counties in one
 * Regional API call. County clicks read the stored D1 snapshot only. */
async function refreshBeaCountyIncome(env,fetchImpl=fetch,now=new Date()){
 const db=env?.CATEGORY_DB_JOBS,apiKey=key(env,'BEA_API_KEY');
 if(!db||!apiKey)throw Error('Missing jobs D1 or BEA credential');
 const base='https://apps.bea.gov/api/data/';
 const metadata=new URL(base);
 for(const [name,value] of Object.entries({
  UserID:apiKey,method:'GetParameterValuesFiltered',DataSetName:'Regional',
  TargetParameter:'Year',TableName:'CAINC1',LineCode:'3',ResultFormat:'JSON'
 }))metadata.searchParams.set(name,value);
 const metaResponse=await fetchImpl(metadata.toString(),{headers:{Accept:'application/json'}});
 if(!metaResponse.ok)throw Error('BEA year metadata HTTP '+metaResponse.status);
 const meta=await metaResponse.json();
 const param=meta?.BEAAPI?.Results?.ParamValue;
 const paramRows=Array.isArray(param)?param:param?[param]:[];
 const years=paramRows.map(row=>Number(row?.Key??row?.key??row?.Year??row?.year))
  .filter(year=>Number.isInteger(year)&&year>=1969&&year<=now.getUTCFullYear())
  .sort((a,b)=>b-a);
 if(!years.length)throw Error('BEA CAINC1 published years unavailable');
 const year=years[0];
 const url=new URL(base);
 for(const [name,value] of Object.entries({
  UserID:apiKey,method:'GetData',DataSetName:'Regional',TableName:'CAINC1',
  LineCode:'3',GeoFIPS:'COUNTY',Year:String(year),ResultFormat:'JSON'
 }))url.searchParams.set(name,value);
 const response=await fetchImpl(url.toString(),{headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('BEA county income HTTP '+response.status);
 const raw=await response.json();
 const apiError=raw?.BEAAPI?.Results?.Error;
 if(apiError)throw Error('BEA county income API error '+String(apiError.APIErrorCode||'unknown'));
 const rows=raw?.BEAAPI?.Results?.Data;
 if(!Array.isArray(rows))throw Error('BEA county income response has no data');
 const counties={};
 for(const row of rows){
  const fips=String(row?.GeoFIPS||'').trim();
  if(!/^\d{5}$/.test(fips)||fips.endsWith('000'))continue;
  const value=Number(String(row?.DataValue??'').replaceAll(',','').trim());
  if(!Number.isFinite(value)||value<0)continue;
  counties[fips]={
   name:String(row?.GeoName||'').replace(/\s+\*$/,'').trim().slice(0,120),
   perCapitaPersonalIncome:Math.round(value)
  };
 }
 const count=Object.keys(counties).length;
 if(count<2900)throw Error('Incomplete nationwide BEA county data ('+count+' counties); previous snapshot retained');
 const snapshot=JSON.stringify({
  source:'U.S. Bureau of Economic Analysis',dataset:'CAINC1',year,
  sourceUrl:'https://www.bea.gov/data/income-saving/personal-income-by-county',
  retrievedAt:now.toISOString(),count,
  coverage:'Annual BEA per-capita personal income by county. Personal income includes wages, proprietors income, dividends, interest, rents and government benefits and is assigned to where people live.',
  fields:{perCapitaPersonalIncome:{label:'Per capita personal income',unit:'currency'}},
  counties
 });
 if(new TextEncoder().encode(snapshot).length>=1900000)throw Error('BEA county income snapshot exceeds D1 2MB row limit');
 await db.prepare('INSERT INTO county_snapshots(source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('bea_county_per_capita_income',snapshot,now.toISOString(),count).run();
 return {source:'BEA CAINC1',year,count,refreshedAt:now.toISOString()};
}

/* EIA state-only pricing: one nationwide scheduled query, retained separately from
   arithmetic averages of county measurements. No provider calls during clicks. */
async function refreshStateEnergy(env,fetchImpl=fetch,now=new Date()){
 const db=env?.CATEGORY_DB_INFRASTRUCTURE;
 const apiKey=key(env,'EIA_API_KEY');
 if(!db||!apiKey)throw Error('Missing infrastructure D1 or EIA credential');
 const url=new URL('https://api.eia.gov/v2/electricity/retail-sales/data/');
 for(const [key,value] of [['api_key',apiKey],['frequency','monthly'],['data[0]','price'],['facets[sectorid][]','RES'],
   ['sort[0][column]','period'],['sort[0][direction]','desc'],['length','500']])url.searchParams.set(key,value);
 const response=await fetchImpl(url.toString(),{headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('EIA HTTP '+response.status);
 const raw=await response.json();
 const items=raw?.response?.data;
 if(!Array.isArray(items))throw Error('EIA response has no data');
 const states={};
 const allowedStates=new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
 for(const item of items){
  const abbr=String(item.stateid||'');
  const value=Number(item.price);
  if(!allowedStates.has(abbr)||!Number.isFinite(value)||value<0||!item.period||states[abbr])continue;
  states[abbr]={residentialElectricityCentsKwh:value,period:String(item.period)};
 }
 if(Object.keys(states).length<40)throw Error('Incomplete nationwide EIA state data, previous snapshot retained');
 const payload=JSON.stringify({source:'U.S. Energy Information Administration',sourceUrl:'https://www.eia.gov/electricity/data.php',
  dataset:'Monthly residential retail electricity price',unit:'cents per kWh',retrievedAt:now.toISOString(),count:Object.keys(states).length,states});
 await db.prepare('INSERT INTO county_snapshots (source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('eia_state_electricity',payload,now.toISOString(),Object.keys(states).length).run();
 return {states:Object.keys(states).length};
}

/* Credential-free, scheduled source collectors. These data are never fetched on map clicks.
 * PLACES 2025 is a model-based release (mostly 2023 survey inputs), NOT a
 * wellbeing index, and must not be used to rank counties or infer causation. */
const PLACES_FIELDS=Object.freeze({
 frequentMentalDistressPct:['mhlth_crudeprev','Frequent mental distress (adults)','percent'],
 poorPhysicalHealthPct:['phlth_crudeprev','Frequent physical distress (adults)','percent'],
 depressionPct:['depression_crudeprev','Diagnosed depression (adults)','percent'],
 lonelinessPct:['loneliness_crudeprev','Loneliness (adults)','percent'],
 foodInsecurityPct:['foodinsecu_crudeprev','Food insecurity (adults)','percent'],
 housingInsecurityPct:['housinsecu_crudeprev','Housing insecurity (adults)','percent'],
 routineCheckupPct:['checkup_crudeprev','Routine checkup (adults)','percent'],
 uninsuredAdultsPct:['access2_crudeprev','No health insurance, ages 18–64','percent']
});
async function refreshPlacesHealth(env,fetchImpl=fetch,now=new Date()){
 const db=env?.CATEGORY_DB_HEALTHCARE;
 if(!db)throw Error('Healthcare D1 binding missing');
 const url=new URL('https://data.cdc.gov/resource/i46a-9kgh.json');
 const cols=['countyfips',...Object.values(PLACES_FIELDS).map(([c])=>c)];
 url.searchParams.set('$select',cols.join(','));
 url.searchParams.set('$limit','5000');
 const r=await fetchImpl(url.toString(),{headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('CDC PLACES upstream HTTP '+r.status);
 const rows=await r.json();
 if(!Array.isArray(rows))throw Error('CDC PLACES invalid format');
 const counties={};
 for(const item of rows){
  const fips=String(item?.countyfips||'');
  if(!/^\d{5}$/.test(fips)||counties[fips])continue;
  const measurements={};
  for(const [name,[col]] of Object.entries(PLACES_FIELDS))measurements[name]=countyEstimate(item[col],'percent');
  counties[fips]=measurements;
 }
 const count=Object.keys(counties).length;
 if(count<2900)throw Error('CDC PLACES national response incomplete; previous saved data retained');
 const fields=Object.fromEntries(Object.entries(PLACES_FIELDS).map(([id,[code,label,unit]])=>[id,{code,label,unit}]));
 const snapshot=JSON.stringify({
  source:'CDC PLACES',year:2025,period:'2025 release; mostly 2023 BRFSS observations',
  note:'Model-based estimates, not directly measured county happiness or a ranking.',
  sourceUrl:'https://data.cdc.gov/d/i46a-9kgh',retrievedAt:now.toISOString(),count,fields,counties
 });
 if(new TextEncoder().encode(snapshot).length>=1900000)throw Error('CDC PLACES snapshot exceeds D1 2MB guard');
 await db.prepare('INSERT INTO county_snapshots(source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('cdc_places_2025',snapshot,now.toISOString(),count).run();
 return {count,source:'cdc_places_2025'};
}

/* Congressional terms in the public open UnitedStates/congress-legislators
 * record represent offices, NOT who governs a county or a state legislature.
 * A county can cross several House district boundaries. */
const US_STATE_ABBRS=new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' '));
async function refreshCongressMembers(env,fetchImpl=fetch,now=new Date()){
 const db=env?.COUNTY_DB;
 if(!db)throw Error('Core D1 binding missing');
 const endpoint='https://unitedstates.github.io/congress-legislators/legislators-current.json';
 const r=await fetchImpl(endpoint,{headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('Congress members source HTTP '+r.status);
 const raw=await r.json();
 if(!Array.isArray(raw))throw Error('Congress members invalid JSON');
 const states={};
 const day=now.toISOString().slice(0,10);
 for(const member of raw){
  const terms=member?.terms;
  if(!Array.isArray(terms))continue;
  const active=[...terms].reverse().find(t=>t?.start<=day&&day<t?.end);
  if(!active||!US_STATE_ABBRS.has(active.state)||!['sen','rep'].includes(active.type))continue;
  const name=member?.name?.official_full||[member?.name?.first,member?.name?.last].filter(Boolean).join(' ');
  if(!name||!member?.id?.bioguide)continue;
  const record={
   name:String(name).slice(0,120),party:String(active.party||'Unspecified').slice(0,40),
   bioguide:String(member.id.bioguide).slice(0,16),
   start:String(active.start),end:String(active.end)
  };
  if(active.type==='rep'){
   const d=Number(active.district);
   record.district=Number.isInteger(d)&&d>=0?d:null;
  }
  const entry=states[active.state] ||= {senators:[],house:[]};
  entry[active.type==='sen'?'senators':'house'].push(record);
 }
 for(const entry of Object.values(states)){
  entry.senators.sort((a,b)=>a.name.localeCompare(b.name));
  entry.house.sort((a,b)=>(a.district??999)-(b.district??999)||a.name.localeCompare(b.name));
 }
 const count=Object.values(states).reduce((sum,s)=>sum+s.senators.length+s.house.length,0);
 if(count<400||Object.keys(states).length<45)throw Error('Incomplete national congressional source; previous saved data retained');
 const snapshot=JSON.stringify({
  source:'unitedstates/congress-legislators community data',sourceUrl:'https://github.com/unitedstates/congress-legislators',
  retrievedAt:now.toISOString(),asOf:day,count,states,
  note:'Current incumbents, not election winners. House districts may cross county borders; no county-specific House member is inferred.'
 });
 if(new TextEncoder().encode(snapshot).length>=1900000)throw Error('Congress delegation snapshot exceeds D1 row guard');
 await db.prepare('INSERT INTO county_snapshots(source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('congress_members_current',snapshot,now.toISOString(),count).run();
 return {states:Object.keys(states).length,members:count};
}

/* Bill Commons public reads require no API key. Pull one jurisdiction per
 * available scheduled slot and cache in D1 for the same state/county panel.
 * Treat coverage and freshness as unverified until proven by official source. */
const BILL_COMMONS_STATES='AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
function safeBillText(v,max=250){return typeof v==='string'?v.trim().slice(0,max):'';}
async function refreshBillCommonsState(env,state,fetchImpl=fetch,now=new Date()){
 if(!BILL_COMMONS_STATES.includes(state))throw Error('Invalid Bill Commons jurisdiction');
 const db=env?.COUNTY_DB;
 if(!db)throw Error('Core D1 binding missing');
 const u=new URL('https://api.billcommons.org/api/v1/bills');
 u.searchParams.set('jurisdiction',state);
 u.searchParams.set('per_page','12');
 u.searchParams.set('page','1');
 const response=await fetchImpl(u.toString(),{headers:{Accept:'application/json'}});
 if(!response.ok)throw Error('Bill Commons upstream HTTP '+response.status);
 const raw=await response.json();
 if(!Array.isArray(raw?.data)||!raw.data.length)throw Error('Bill Commons missing/incomplete list; stored data unchanged');
 const items=raw.data.slice(0,12).map(b=>({
  id:safeBillText(b?.id,80),
  identifier:safeBillText(b?.identifier,80),
  title:safeBillText(b?.title,320),
  status:safeBillText(b?.status,100),
  updatedAt:safeBillText(b?.updated_at||b?.last_action_date,45)
 })).filter(b=>b.id&&b.identifier&&b.title);
 if(!items.length)throw Error('Bill Commons returned no usable bill identities');
 const total=Number(raw?.pagination?.total);
 const payload=JSON.stringify({
  source:'Bill Commons',state,count:items.length,
  total:Number.isInteger(total)&&total>=0?total:null,
  retrievedAt:now.toISOString(),
  sourceUrl:'https://billcommons.org/docs/api',
  note:'Sample of up to 12 indexed bills, not a comprehensive, official or necessarily fresh legislative record.',
  meta:{source_freshness:raw?.meta?.source_freshness??null},
  items
 });
 if(new TextEncoder().encode(payload).length>=1000000)throw Error('Bill Commons state snapshot too large');
 await db.prepare('INSERT INTO county_snapshots(source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind('billcommons_'+state,payload,now.toISOString(),items.length).run();
 return {state,count:items.length};
}

/* Expand already-configured official API adapters into stored political data.
 * Avoid provider fetches on map selection, and preserve the last good snapshot on errors. */
async function politicalSnapshotWrite(db,id,record,now,count){
 const payload=JSON.stringify(record);
 if(new TextEncoder().encode(payload).length>=1900000)throw Error('Political snapshot too large: '+id);
 await db.prepare('INSERT INTO county_snapshots(source,snapshot_json,refreshed_at,record_count) VALUES(?,?,?,?) ON CONFLICT(source) DO UPDATE SET snapshot_json=excluded.snapshot_json,refreshed_at=excluded.refreshed_at,record_count=excluded.record_count')
  .bind(id,payload,now.toISOString(),count).run();
}
async function refreshOpenStatesState(env,state,fetchImpl=fetch,now=new Date()){
 if(!BILL_COMMONS_STATES.includes(state))throw Error('Invalid state jurisdiction');
 const db=env?.COUNTY_DB,token=key(env,'OPENSTATES_API_KEY');
 if(!db||!token)throw Error('Missing core D1 or Open States key');
 async function request(type,perPage){
  const u=new URL('https://v3.openstates.org/'+type);
  u.searchParams.set('jurisdiction',state.toLowerCase());
  u.searchParams.set('per_page',String(perPage));
  const res=await fetchImpl(u.toString(),{headers:{Accept:'application/json','X-API-KEY':token}});
  if(!res.ok)throw Error('Open States '+type+' HTTP '+res.status);
  const body=await res.json();
  if(!Array.isArray(body?.results))throw Error('Open States '+type+' schema unavailable');
  return body;
 }
 const [billsResult,peopleResult]=await Promise.all([request('bills',12),request('people',32)]);
 const bills=billsResult.results.slice(0,12).map(x=>({
  id:safeBillText(x.id,100),
  identifier:safeBillText(x.identifier,70),
  title:safeBillText(x.title,350),
  action:safeBillText(x.latest_action_description,160),
  actionDate:safeBillText(x.latest_action_date,32),
  url:safeBillText(x.openstates_url,500)
 })).filter(x=>x.id&&x.identifier&&x.title);
 const people=peopleResult.results.slice(0,32).map(x=>({
  id:safeBillText(x.id,100),
  name:safeBillText(x.name,120),
  party:safeBillText(x.party,80),
  role:safeBillText(x.current_role?.title,100),
  district:safeBillText(x.current_role?.district,40),
  url:safeBillText(x.openstates_url,500)
 })).filter(x=>x.id&&x.name);
 if(!bills.length&&!people.length)throw Error('Empty Open States dataset; previous cache retained');
 const record={source:'Open States / Plural Open',state,
  retrievedAt:now.toISOString(),sourceUrl:'https://docs.openstates.org/api-v3/',
  caveat:'Partial API sample, not a complete legislative session or roster. Actions and vote detail vary by jurisdiction.',
  totalBills:Number.isInteger(billsResult.pagination?.total_items)?billsResult.pagination.total_items:null,
  totalPeople:Number.isInteger(peopleResult.pagination?.total_items)?peopleResult.pagination.total_items:null,
  count:bills.length+people.length,bills,people};
 await politicalSnapshotWrite(db,'openstates_'+state,record,now,record.count);
 return {state,bills:bills.length,people:people.length};
}
/* Official Congress.gov House legislative roll calls (119th Congress, 2nd session).
 * No assertion about Senate votes, leadership elections or future elections.
 * Store actual individual choices, not presumed party-line votes. */
async function refreshFederalHouseVotes(env,fetchImpl=fetch,now=new Date()){
 const db=env?.COUNTY_DB,token=congressApiKey(env);
 if(!db||!token)throw Error('Missing core D1 or Congress.gov key');
 async function get(path,limit,offset){
  const u=new URL('https://api.congress.gov/v3/'+path);
  u.searchParams.set('api_key',token);u.searchParams.set('format','json');
  if(limit)u.searchParams.set('limit',String(limit));
  if(offset!==undefined)u.searchParams.set('offset',String(offset));
  if(path==='house-vote/119/2')u.searchParams.set('sort','updateDate+desc');
  const res=await fetchImpl(u.toString(),{headers:{Accept:'application/json'}});
  if(!res.ok)throw Error('Congress.gov House vote HTTP '+res.status);
  return res.json();
 }
 const index=await get('house-vote/119/2',6);
 const list=index?.houseRollCallVotes;
 if(!Array.isArray(list)||!list.length)throw Error('Congress.gov vote list missing');
 const votes=[];
 for(const vote of list.slice(0,6)){
  const num=Number(vote.rollCallNumber);
  if(!Number.isInteger(num)||num<1)continue;
  const route='house-vote/119/2/'+num+'/members';
  const extract=raw=>{
   const c=raw?.houseRollCallVoteMemberVotes;
   return Array.isArray(c?.results)?c.results:c?.results?.item;
  };
  const first=extract(await get(route,250,0));
  if(!Array.isArray(first)||first.length<100)throw Error('Congress.gov House member vote page incomplete');
  const rows=[...first];
  if(first.length===250){
   const second=extract(await get(route,250,250));
   if(!Array.isArray(second)||!second.length)throw Error('Congress.gov House second vote page missing');
   rows.push(...second);
  }
  if(rows.length<350)throw Error('Congress.gov House roll call is missing member pages');
  const stateVotes={};
  for(const v of rows){
   const st=String(v.voteState||v.state||'').toUpperCase();
   const cast=String(v.voteCast||'');
   if(!US_STATE_ABBRS.has(st)||!['Aye','Nay','Present','Not Voting','Yea','No'].includes(cast))continue;
   const person={
    bioguide:safeBillText(v.bioguideId||v.bioguideID,25),name:safeBillText([v.firstName,v.lastName].filter(Boolean).join(' '),100),
    party:safeBillText(v.voteParty,12),cast
   };
   (stateVotes[st] ||= []).push(person);
  }
  if(Object.keys(stateVotes).length<40)throw Error('Congress.gov incomplete state vote map');
  votes.push({voteNumber:num,date:safeBillText(vote.startDate,48),
   result:safeBillText(vote.result,60),legislationType:safeBillText(vote.legislationType,18),
   legislationNumber:safeBillText(String(vote.legislationNumber||''),20),
   question:safeBillText(vote.voteQuestion,200),stateVotes});
 }
 if(!votes.length)throw Error('Congress.gov no usable House vote records');
 const record={source:'Congress.gov',sourceUrl:'https://api.congress.gov/',
  congress:119,session:2,chamber:'House',retrievedAt:now.toISOString(),count:votes.length,
  note:'Recent legislative House roll calls only. Senate and non-legislative votes are not included.',
  votes};
 await politicalSnapshotWrite(db,'congress_house_votes_recent',record,now,votes.length);
 return {votes:votes.length};
}


/* Reuse the existing Congress.gov key to collect member-specific sponsorship.
 * Visitor clicks read Cloudflare D1 only. Recent 30 items of each kind are
 * deliberately labeled a sample, NOT a complete legislative history. */
async function refreshMemberLegislation(env,bioguide,fetchImpl=fetch,now=new Date()){
 if(!/^[A-Z][0-9]{6}$/.test(String(bioguide||'')))throw Error('Invalid Bioguide ID');
 const db=env?.COUNTY_DB,token=congressApiKey(env);
 if(!db||!token)throw Error('Missing Congress.gov key or D1 binding');
 async function collect(kind){
  const u=new URL('https://api.congress.gov/v3/member/'+bioguide+'/'+kind+'-legislation');
  u.searchParams.set('api_key',token);u.searchParams.set('format','json');
  u.searchParams.set('limit','30');u.searchParams.set('offset','0');
  const r=await fetchImpl(u.toString(),{headers:{Accept:'application/json'}});
  if(!r.ok)throw Error('Congress.gov '+kind+' HTTP '+r.status);
  const json=await r.json();
  const items=json?.[kind+'Legislation'];
  if(!Array.isArray(items))throw Error('Congress.gov '+kind+' response missing legislation array');
  return items.slice(0,30).filter(b=>b&&Number(b.congress)===119)
   .map(b=>({
    congress:119,type:safeBillText(b.type,12),number:safeBillText(String(b.number||''),12),
    title:safeBillText(b.title||b.latestTitle,320),
    introducedDate:safeBillText(b.introducedDate,25),
    latestAction:safeBillText(b.latestAction?.text,210),
    actionDate:safeBillText(b.latestAction?.actionDate,25),
    sourceUrl:/^https:\/\/api\.congress\.gov\/v3\/bill\/119\//.test(String(b.url||''))?b.url:null
   })).filter(b=>b.type&&b.number&&b.title);
 }
 const [sponsored,cosponsored]=await Promise.all([collect('sponsored'),collect('cosponsored')]);
 const record={source:'Congress.gov',bioguide,congress:119,retrievedAt:now.toISOString(),
  sourceUrl:'https://api.congress.gov/',
  coverage:'Up to 30 most recent sponsored and cosponsored items per member, filtered to the 119th Congress. Not exhaustive.',
  count:sponsored.length+cosponsored.length,sponsored,cosponsored};
 await politicalSnapshotWrite(db,'member_legislation_'+bioguide,record,now,record.count);
 return {bioguide,count:record.count};
}
async function refreshMemberLegislationBatch(env,slot,fetchImpl=fetch,now=new Date()){
 const db=env?.COUNTY_DB;
 if(!db||!congressApiKey(env))return {status:'not_configured'};
 const row=await db.prepare('SELECT snapshot_json FROM county_snapshots WHERE source=?').bind('congress_members_current').first();
 if(!row)return {status:'roster_pending'};
 const roster=JSON.parse(row.snapshot_json);
 const members=Object.values(roster.states||{}).flatMap(x=>[...(x?.house||[]),...(x?.senators||[])])
  .map(x=>x.bioguide).filter(x=>/^[A-Z][0-9]{6}$/.test(String(x||''))).sort();
 if(members.length<400)return {status:'incomplete_roster'};
 const days=Math.floor(now.getTime()/86400000);
 const start=((days*36+(slot-12))*8)%members.length;
 const ids=Array.from({length:8},(_,i)=>members[(start+i)%members.length]);
 const results=await Promise.allSettled(ids.map(id=>refreshMemberLegislation(env,id,fetchImpl,now)));
 const failed=results.filter(x=>x.status==='rejected');
 const errorReasons=[...new Set(failed.map(x=>String(x.reason?.message||'Provider request failed').slice(0,140)))].slice(0,4);
 // Persist sanitized operational evidence. Do not include keys, requests or full error stacks.
 const status={source:'Congress.gov member sponsorship ingestion',asOf:now.toISOString(),
  attempted:ids.length,updated:ids.length-failed.length,failed:failed.length,
  examples:errorReasons,recordCount:ids.length-failed.length};
 try{await politicalSnapshotWrite(db,'member_legislation_collection_health',status,now,status.updated);}
 catch(e){console.warn('Could not save member collector health: '+e.message);}
 if(failed.length)console.warn('Congress.gov member legislation refresh failures '+failed.length+'/'+ids.length+': '+errorReasons.join(' | '));
 return {attempted:ids.length,updated:ids.length-failed.length,failed:failed.length};
}

/* Federal election influence data. Explicit Bioguide-to-FEC candidate IDs
 * are supplied by the existing validated FEC finance cache; no name joins.
 * Numbers below describe FEC reporting categories, not payments to lawmakers. */
const FEC_MEMBER_ROOT='https://politics-e5yt.onrender.com/assets/data/records/finance/';
function safePositiveNumber(v){
 const n=typeof v==='number'?v:typeof v==='string'&&v.trim()?Number(v):NaN;
 return Number.isFinite(n)&&n>=0?n:null;
}
async function refreshMemberFinanceDetail(env,bioguide,fetchImpl=fetch,now=new Date()){
 if(!/^[A-Z][0-9]{6}$/.test(String(bioguide||'')))throw Error('Invalid Bioguide ID');
 const db=env?.COUNTY_DB,token=key(env,'FEC_API_KEY');
 if(!db||!token)throw Error('FEC or D1 not configured');
 const identity=await fetchImpl(FEC_MEMBER_ROOT+bioguide+'.json',{headers:{Accept:'application/json'}});
 if(!identity.ok)throw Error('No verified candidate-to-member finance file HTTP '+identity.status);
 const finance=await identity.json();
 const id=finance?.candidateId;
 if(finance?.bioguide!==bioguide||finance?.cycle!==2026||!/^[HS][A-Z0-9]{8}$/.test(String(id||'')))
  throw Error('Member finance file has no verified 2026 FEC candidate identifier');
 async function fec(path,args){
  const u=new URL('https://api.open.fec.gov/v1/'+path);
  for(const [k,v] of Object.entries({api_key:token,cycle:2026,per_page:20,...args}))u.searchParams.set(k,String(v));
  const response=await fetchImpl(u.toString(),{headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('FEC '+path+' HTTP '+response.status);
  const body=await response.json();
  if(!Array.isArray(body?.results))throw Error('FEC '+path+' response does not include results');
  return body.results;
 }
 const queries={
  size:fec('schedules/schedule_a/by_size/by_candidate/',{candidate_id:id,election_full:false}),
  state:fec('schedules/schedule_a/by_state/by_candidate/',{candidate_id:id,election_full:false}),
  outside:fec('schedules/schedule_e/totals/by_candidate/',{candidate_id:id,election_full:false}),
  committee:fec('candidate/'+id+'/committees/',{designation:'P'})
 };
 const settled=await Promise.allSettled(Object.values(queries));
 const data=Object.fromEntries(Object.keys(queries).map((k,i)=>[k,settled[i].status==='fulfilled'?settled[i].value:null]));
 if(!data.size&&!data.state&&!data.outside)throw Error('All member FEC aggregate requests failed');
 const list=(rows,make)=>rows?.slice(0,20).map(make).filter(Boolean)||[];
 const contributionSizes=data.size?list(data.size,x=>{
  const total=safePositiveNumber(x.total);if(total===null||x.size===undefined)return null;
  return {size:String(x.size).slice(0,50),total,count:safePositiveNumber(x.count)};
 }):null;
 const byState=data.state?list(data.state,x=>{
  const state=String(x.state||'').toUpperCase(),total=safePositiveNumber(x.total);
  if(!/^[A-Z]{2}$/.test(state)||total===null)return null;
  return {state,total,count:safePositiveNumber(x.count)};
 }):null;
 const outsideSpending=data.outside?list(data.outside,x=>{
  const total=safePositiveNumber(x.total),side=String(x.support_oppose||x.support_oppose_indicator||'').toUpperCase();
  if(total===null||!['S','O','SUPPORT','OPPOSE'].includes(side))return null;
  return {side:side.startsWith('S')?'support':'oppose',total,count:safePositiveNumber(x.count)};
 }):null;
 let reportedEmployers=null,employerScope=null,topIndividualContributors=null,individualContributorScope=null;
 const committees=data.committee?.filter(x=>x?.designation==='P'&&/^C[0-9]{8}$/.test(String(x.committee_id||'')))||[];
 if(committees.length===1){
  const principalCommitteeId=committees[0].committee_id;
  try{
   const rows=await fec('schedules/schedule_a/by_employer/',{committee_id:principalCommitteeId});
   reportedEmployers=list(rows,x=>{
    const employer=safeBillText(x.employer,90),total=safePositiveNumber(x.total);
    if(!employer||total===null)return null;
    return {employer,total,count:safePositiveNumber(x.count)};
   });
   employerScope='Principal campaign committee only; employer is self-reported and does not establish a corporate contribution.';
  }catch(_){}
  try{
   const rows=await fec('schedules/schedule_a/',{
    committee_id:principalCommitteeId,is_individual:true,two_year_transaction_period:2026,sort:'-contribution_receipt_amount',per_page:100
   });
   const donors=new Map();
   for(const row of rows){
    if(row?.memoed_subtotal===true||String(row?.memo_code||'').toUpperCase()==='X')continue;
    const name=safeBillText(row?.contributor_name,120);
    const amount=safePositiveNumber(row?.contribution_receipt_amount);
    if(!name||amount===null||amount<=0)continue;
    const city=safeBillText(row?.contributor_city,80);
    const stateCode=String(row?.contributor_state||'').toUpperCase();
    const state=/^[A-Z]{2}$/.test(stateCode)?stateCode:null;
    const aggregate=safePositiveNumber(row?.contributor_aggregate_ytd);
    const employer=safeBillText(row?.contributor_employer,100);
    const occupation=safeBillText(row?.contributor_occupation,100);
    const date=typeof row?.contribution_receipt_date==='string'?row.contribution_receipt_date.slice(0,10):null;
    const pdfUrl=typeof row?.pdf_url==='string'&&/^https:\/\/(?:docquery\.fec\.gov|www\.fec\.gov)\//.test(row.pdf_url)?row.pdf_url:null;
    const donorKey=[name.toUpperCase(),(city||'').toUpperCase(),state||''].join('|');
    const item={name,city,state,employer,occupation,amount,aggregate,date,pdfUrl};
    const prior=donors.get(donorKey);
    const itemRank=aggregate??amount,priorRank=prior?(prior.aggregate??prior.amount):-1;
    if(!prior||itemRank>priorRank||(itemRank===priorRank&&amount>prior.amount))donors.set(donorKey,item);
   }
   topIndividualContributors=[...donors.values()]
    .sort((a,b)=>(b.aggregate??b.amount)-(a.aggregate??a.amount)||b.amount-a.amount||a.name.localeCompare(b.name))
    .slice(0,20);
   individualContributorScope='Principal campaign committee; itemized individuals only. Ranked from the 100 largest individual receipt transactions returned by FEC; aggregate is the FEC-reported election-cycle-to-date amount on that contributor record.';
  }catch(_){}
 }
 const sections=[contributionSizes,byState,outsideSpending,reportedEmployers,topIndividualContributors].filter(x=>x!==null).length;
 const doc={source:'Federal Election Commission',bioguide,candidateId:id,cycle:2026,retrievedAt:now.toISOString(),
  coverage:'Limited itemized FEC aggregate breakdowns for the 2025–2026 cycle. These summaries do not exhaust all contributions, committees or transfers.',
  sourceUrl:'https://www.fec.gov/data/candidate/'+id+'/?cycle=2026',
  contributionSizes,byState,outsideSpending,reportedEmployers,employerScope,topIndividualContributors,individualContributorScope,sections};
 await politicalSnapshotWrite(db,'member_finance_detail_'+bioguide,doc,now,sections);
 return {bioguide,candidateId:id,sections};
}
async function refreshMemberFinanceRosterBatch(env,batchIndex,batchSize=6,fetchImpl=fetch,now=new Date()){
 const db=env?.COUNTY_DB;
 if(!db)throw Error('D1 not configured');
 if(!Number.isInteger(batchIndex)||batchIndex<0||batchIndex>95)throw Error('Invalid finance batch index');
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>6)throw Error('Invalid finance batch size');
 const r=await db.prepare('SELECT snapshot_json FROM county_snapshots WHERE source=?').bind('congress_members_current').first();
 if(!r)return {status:'roster_pending'};
 const roster=JSON.parse(r.snapshot_json);
 const ids=[...new Set(Object.values(roster.states||{}).flatMap(s=>[...(s.house||[]),...(s.senators||[])])
  .map(m=>m.bioguide).filter(id=>/^[A-Z][0-9]{6}$/.test(String(id||''))))].sort();
 if(ids.length<400)return {status:'incomplete_roster'};
 const start=batchIndex*batchSize;
 const selected=ids.slice(start,start+batchSize);
 const half=now.getUTCHours()<12?'00':'12';
 const cycleKey=now.toISOString().slice(0,10)+'T'+half+':00Z';
 if(!selected.length)return {source:'FEC twice-daily full-roster collector',cycleKey,batchIndex,attempted:0,updated:0,failed:0,complete:start>=ids.length,totalMembers:ids.length};
 const results=[];
 // One member at a time keeps the request below the free Worker connection and
 // external-subrequest ceilings while still covering the full roster per cycle.
 for(const id of selected){
  try{await refreshMemberFinanceDetail(env,id,fetchImpl,now);results.push({status:'fulfilled'});}
  catch(reason){results.push({status:'rejected',reason});}
 }
 const failed=results.filter(x=>x.status==='rejected');
 const issues=[...new Set(failed.map(x=>String(x.reason?.message||'unknown failure').slice(0,130)))].slice(0,6);
 const summary={source:'FEC twice-daily full-roster collector',cycleKey,asOf:now.toISOString(),
  batchIndex,batchSize,start,totalMembers:ids.length,attempted:selected.length,
  updated:selected.length-failed.length,failed:failed.length,examples:issues,
  complete:start+selected.length>=ids.length};
 await politicalSnapshotWrite(db,'member_finance_collection_health',summary,now,summary.updated);
 return summary;
}

/* Source: Census TIGERweb official 2025 generalized legislative boundary polygons.
 * Layer 5 = 119th U.S. House; 8 = 2024 state Senate; 9 = 2024 state House.
 * This proxy serves only public polygons; does not mix in county boundaries. */
async function fetchDistrictGeometry(u,request,ctx,fetcher){
 const layer=u.searchParams.get('layer'),state=u.searchParams.get('state')||'';
 const layers={house:5,stateSenate:8,stateHouse:9};
 if(!Object.hasOwn(layers,layer)||!/^[0-9]{2}$/.test(state)||!US_STATE_ABBRS_FIPS.has(state))
  return json({error:'Unsupported district layer or state'},400);
 const cache=globalThis.caches?.default;
 if(cache){
  try{const cached=await cache.match(request);if(cached)return cached;}catch{}
 }
 const census=new URL('https://tigerweb.geo.census.gov/arcgis/rest/services/Generalized_ACS2025/Legislative/MapServer/'+layers[layer]+'/query');
 for(const [k,v] of Object.entries({where:"STATE='"+state+"'",outFields:'GEOID,BASENAME,STATE',outSR:'4326',returnGeometry:'true',geometryPrecision:'4',f:'geojson'}))census.searchParams.set(k,v);
 let response;
 try{response=await fetcher(census.toString(),{headers:{Accept:'application/json'}});}
 catch(_){return json({error:'Census geographic service unreachable'},502);}
 if(!response.ok)return json({error:'Census geographic service HTTP '+response.status},502);
 let data;
 try{data=await response.json();}catch(_){return json({error:'Invalid Census boundary response'},502);}
 if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||!data.features.some(x=>x.geometry?.coordinates?.length))
  return json({error:'No usable polygons returned by Census'},502);
 const output=json({source:'U.S. Census Bureau TIGERweb',state,layer,vintage:layer==='house'?'119th Congress (January 2025)':'2024 legislative district boundaries',data},200,604800);
 if(cache){try{const save=cache.put(request,output.clone());if(ctx.waitUntil)ctx.waitUntil(save);else await save;}catch{}}
 return output;
}
/* Voterist public issue positions: keyless, read-only and short-lived cache. */
async function fetchVoteristPublic(u,request,ctx,fetcher){
 const type=u.searchParams.get('type')||'candidates';
 const slug=u.searchParams.get('slug')||'';
 if(!['candidates','candidate'].includes(type))return json({error:'Unsupported Voterist record type'},400);
 if(type==='candidate'&&!/^[a-z0-9](?:[a-z0-9-]{0,120}[a-z0-9])?$/.test(slug))
  return json({error:'Invalid candidate slug'},400);
 if(type==='candidates'&&slug)return json({error:'Slug not expected for directory'},400);
 const path=type==='candidates'?'/api/public/candidates':'/api/public/candidates/'+slug;
 const cache=globalThis.caches?.default;
 if(cache){try{const saved=await cache.match(request);if(saved)return saved;}catch{}}
 let upstream;
 try{upstream=await fetcher('https://www.voterist.com'+path,{headers:{Accept:'application/json'}});}
 catch{return json({provider:'voterist',error:'Public candidate source unreachable'},502);}
 if(!upstream.ok)return json({provider:'voterist',error:'Upstream HTTP '+upstream.status},upstream.status===404?404:upstream.status===429?429:502);
 let data;
 try{
  const raw=await upstream.text();
  if(raw.length>4500000)throw Error('oversized');
  data=JSON.parse(raw);
 }catch{return json({provider:'voterist',error:'Invalid or oversized candidate response'},502);}
 const response=json({provider:'voterist',source:'Voterist public candidate API',retrievedAt:new Date().toISOString(),data},200,type==='candidates'?1800:3600);
 if(cache){try{const promise=cache.put(request,response.clone());if(ctx.waitUntil)ctx.waitUntil(promise);else await promise;}catch{}}
 return response;
}


const DIFFBOT_KEY_BINDINGS=Object.freeze([
 'DIFFBOT_API_KEY','DIFFBOT_API_KEY_2','DIFFBOT_API_KEY_3','DIFFBOT_API_KEY_4',
 'DIFFBOT_API_KEY_5','DIFFBOT_API_KEY_6','DIFFBOT_API_KEY_7','DIFFBOT_API_KEY_8'
]);
const CANDIDATE_PORTRAIT_MATCH_VERSION=11;
const CANDIDATE_PORTRAIT_MISS_TTL=30*24*60*60;
const CANDIDATE_PORTRAIT_TRANSIENT_TTL=6*60*60;
const STATE_NAMES=Object.freeze({
 AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',
 FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',
 LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',
 MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',
 NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',
 RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',
 VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming',DC:'District of Columbia'
});
function candidateState(candidate){
 const direct=String(candidate?.state||candidate?.stateCode||'').toUpperCase();
 if(Object.hasOwn(STATE_NAMES,direct))return direct;
 const jurisdiction=String(candidate?.jurisdictionId||'').toLowerCase();
 let match=jurisdiction.match(/^us\.([a-z]{2})(?:\.|$)/);
 if(!match){
  const election=String(candidate?.electionId||'').toLowerCase();
  match=election.match(/^([a-z]{2})\.20\d\d(?:\.|$)/);
 }
 const state=match?match[1].toUpperCase():'';
 return Object.hasOwn(STATE_NAMES,state)?state:'';
}
function personNameTokens(value){
 return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/\b(?:jr|sr|ii|iii|iv)\.?\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean);
}
function personNameEquivalent(a,b){
 const left=personNameTokens(a),right=personNameTokens(b);
 if(!left.length||!right.length||left.at(-1)!==right.at(-1))return false;
 if(left.join(' ')===right.join(' '))return true;
 const firstMatch=left[0]===right[0]||
  (Math.min(left[0].length,right[0].length)>=3&&(left[0].startsWith(right[0])||right[0].startsWith(left[0])));
 if(!firstMatch)return false;
 const middle=x=>x.slice(1,-1).filter(t=>t.length>1);
 const lm=middle(left),rm=middle(right);
 return !lm.length||!rm.length||lm.some(x=>rm.includes(x));
}
function stablePortraitHash(value){
 let hash=2166136261;
 for(const ch of String(value||'')){hash^=ch.charCodeAt(0);hash=Math.imul(hash,16777619);}
 return hash>>>0;
}
function diffbotKeys(env){
 return DIFFBOT_KEY_BINDINGS.map(name=>key(env,name)).filter(Boolean);
}
function candidatePortraitCacheKey(identityKey){
 return 'candidate-portrait:v'+CANDIDATE_PORTRAIT_MATCH_VERSION+':'+identityKey;
}
function normalizeDomain(value){
 return String(value||'').toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0].trim();
}
function httpsPage(value){
 const raw=String(value||'').trim();
 if(!raw)return null;
 try{
  const u=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw);
  return u.protocol==='https:'?u.toString():null;
 }catch{return null;}
}
function diffbotPortrait(entity){
 const primary=safeHttps(entity?.image);
 if(primary)return primary;
 const images=Array.isArray(entity?.images)?entity.images:[];
 for(const image of images.slice().sort((a,b)=>Number(!!b?.primary)-Number(!!a?.primary))){
  const url=safeHttps(image?.url||image?.image);
  if(url)return url;
 }
 return null;
}
function originUrl(entity){
 const direct=[entity?.homepageUri,entity?.wikipediaUri,entity?.diffbotUri].map(httpsPage).find(Boolean);
 if(direct)return direct;
 for(const origin of Array.isArray(entity?.origins)?entity.origins:[]){
  const url=httpsPage(typeof origin==='string'?origin:origin?.url||origin?.uri);
  if(url)return url;
 }
 return null;
}
function diffbotIdentityVerified(candidate,row){
 const entity=row?.entity,score=Number(row?.score);
 const imageUrl=diffbotPortrait(entity);
 if(!entity||!Number.isFinite(score)||score<0.55||!imageUrl)return null;
 const names=[entity.name,...(Array.isArray(entity.allNames)?entity.allNames:[])].filter(Boolean);
 if(!names.some(name=>personNameEquivalent(candidate.name,name)))return null;
 const state=candidateState(candidate),stateName=STATE_NAMES[state]||'';
 const domain=normalizeDomain(candidate.emailDomain);
 const context=JSON.stringify({
  description:entity.description||'',location:entity.location||null,locations:entity.locations||[],
  politicalAffiliation:entity.politicalAffiliation||'',homepageUri:entity.homepageUri||'',
  wikipediaUri:entity.wikipediaUri||'',origins:entity.origins||[]
 }).toLowerCase();
 const stateEvidence=!!stateName&&context.includes(stateName.toLowerCase());
 const domainEvidence=!!domain&&context.includes(domain);
 const politicalEvidence=!!entity.politicalAffiliation||/\b(candidate|politician|governor|senator|representative|assembly|congress|attorney general|secretary of state|controller|treasurer|mayor)\b/i.test(context);
 const sourceUrl=originUrl(entity);
 let sourceHost='';
 try{sourceHost=new URL(sourceUrl||'https://invalid.local').hostname.toLowerCase().replace(/^www\./,'');}catch{}
 const trustedPublicSource=sourceHost==='wikipedia.org'||sourceHost.endsWith('.wikipedia.org')||
  sourceHost.endsWith('.gov')||sourceHost.endsWith('.us')||
  sourceHost==='ballotpedia.org'||sourceHost.endsWith('.ballotpedia.org')||
  sourceHost==='openstates.org'||sourceHost.endsWith('.openstates.org')||
  sourceHost==='pluralpolicy.com'||sourceHost.endsWith('.pluralpolicy.com');
 const verifiedContext=domainEvidence||(stateEvidence&&politicalEvidence&&trustedPublicSource)||
  (score>=0.92&&politicalEvidence);
 if(!verifiedContext)return null;
 return {
  found:true,verified:true,provider:'diffbot',matchedName:String(entity.name||candidate.name),
  score, imageUrl, creditUrl:sourceUrl||httpsPage(candidate.emailDomain)||'https://www.diffbot.com/',
  diffbotId:String(entity.id||''),matchVersion:CANDIDATE_PORTRAIT_MATCH_VERSION
 };
}
async function voteristCandidateBySlug(slug,cache,fetcher){
 const cacheKey='candidate-portrait:v1:voterist-directory';
 let directory=null;
 try{directory=await cache.get(cacheKey,'json');}catch{}
 if(!Array.isArray(directory?.candidates)){
  let response;
  try{response=await fetcher('https://www.voterist.com/api/public/candidates',{headers:{Accept:'application/json'}});}
  catch{return {error:'Candidate directory unavailable',transient:true};}
  if(!response.ok)return {error:'Candidate directory HTTP '+response.status,transient:response.status===429||response.status>=500};
  try{
   const raw=await response.text();
   if(raw.length>4500000)throw Error('oversized');
   directory=JSON.parse(raw);
  }catch{return {error:'Invalid candidate directory',transient:true};}
  try{await cache.put(cacheKey,JSON.stringify(directory),{expiration_ttl:1800});}catch{}
 }
 const candidate=(directory.candidates||[]).find(row=>row?.slug===slug);
 return candidate?{candidate}:{error:'Candidate not found',notFound:true};
}

function fecDisplayName(value){
 const raw=String(value||'').trim();
 const [last,...rest]=raw.split(',');
 let display=rest.length?(rest.join(',').trim()+' '+last.trim()).replace(/\s+/g,' '):raw;
 if(display&&display===display.toUpperCase())display=display.toLowerCase().replace(/\b[a-z]/g,ch=>ch.toUpperCase());
 return display;
}
function candidateOffice(candidate){
 const raw=String(candidate?.office||candidate?.race||candidate?.officeType||'').replace(/_/g,' ').trim();
 return raw.replace(/^candidate for\s+/i,'')||'public office';
}
function candidateCampaignUrl(candidate){
 const values=[candidate?.campaign,candidate?.website,candidate?.homepageUri,candidate?.emailDomain];
 for(const value of values){const url=httpsPage(value);if(url)return url;}
 return null;
}
function candidateIdentityText(candidate){
 const state=candidateState(candidate),stateName=STATE_NAMES[state]||state;
 return [candidate?.name,stateName,candidateOffice(candidate),'candidate'].filter(Boolean).join(' ');
}
function normalizedText(value){
 return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
function contextContainsCandidateName(candidate,value){
 const context=normalizedText(value),tokens=personNameTokens(candidate?.name);
 if(tokens.length<2||!context)return false;
 return tokens.every(token=>context.includes(token));
}
function politicalContext(candidate,value){
 const text=normalizedText(value);
 const state=candidateState(candidate),stateName=normalizedText(STATE_NAMES[state]||state);
 const office=normalizedText(candidateOffice(candidate));
 const officeTokens=office.split(' ').filter(x=>x.length>3&&!['candidate','state','united'].includes(x));
 const officeEvidence=officeTokens.some(token=>text.includes(token))||
  /\b(?:candidate|campaign|election|governor|senator|senate|representative|assembly|congress|house)\b/.test(text);
 return contextContainsCandidateName(candidate,text)&&(!stateName||text.includes(stateName)||text.includes(String(state||'').toLowerCase()))&&officeEvidence;
}
function safePortraitImage(value){
 const raw=typeof value==='string'?value:value?.url||value?.src||value?.image;
 const url=safeHttps(String(raw||'').replace(/\\+/g,''));
 if(!url)return null;
 const lower=url.toLowerCase();
 if(/\.(?:svg|gif)(?:[?#]|$)/.test(lower))return null;
 if(/(?:favicon|logo|wordmark|icon|badge|seal|sprite|donate|button|banner|header|footer|background|placeholder|avatar-default|share(?:[-_.]|$)|social(?:[-_.]|$)|og[-_.]?image)/i.test(lower))return null;
 return url;
}
function portraitImageScore(candidate,item,index=0){
 const url=safePortraitImage(item);if(!url)return -99;
 const alt=normalizedText(typeof item==='object'?(item.alt||item.title||item.caption||''):'');
 const lower=url.toLowerCase();
 let score=0;
 if(contextContainsCandidateName(candidate,alt))score+=6;
 if(/\b(?:headshot|portrait|candidate|bio|profile)\b/.test(alt))score+=4;
 if(/(?:headshot|portrait|candidate|bio|profile)/i.test(lower))score+=3;
 const nameTokens=personNameTokens(candidate.name).filter(x=>x.length>2);
 if(nameTokens.filter(x=>lower.includes(x)).length>=Math.min(2,nameTokens.length))score+=3;
 if(/\.(?:jpe?g|png|webp)(?:[?#]|$)/i.test(lower))score+=1;
 if(index===0)score+=1;
 return score;
}
function pageHost(value){
 try{return new URL(String(value||'')).hostname.toLowerCase().replace(/^www\./,'');}catch{return '';}
}
function imageIdentityEvidence(candidate,item){
 const alt=normalizedText(typeof item==='object'?(item.alt||item.title||item.caption||''):'');
 if(alt&&contextContainsCandidateName(candidate,alt))return true;
 const raw=typeof item==='string'?item:item?.url||item?.src||item?.image||'';
 let path='';
 try{path=decodeURIComponent(new URL(String(raw)).pathname);}catch{path=String(raw);}
 const text=normalizedText(path);
 const tokens=personNameTokens(candidate?.name).filter(x=>x.length>2);
 return tokens.length>=2&&tokens[0]&&tokens.at(-1)&&text.includes(tokens[0])&&text.includes(tokens.at(-1));
}
function imageFilenameConflict(candidate,value){
 const raw=typeof value==='string'?value:value?.url||value?.src||value?.image||'';
 let base='';
 try{base=decodeURIComponent(new URL(String(raw)).pathname.split('/').pop()||'');}catch{return false;}
 base=base.replace(/\.[a-z0-9]{2,5}$/i,'');
 const generic=new Set(['img','image','photo','photos','headshot','portrait','profile','candidate','campaign','official','cropped','crop','thumb','thumbnail','upload','uploads','media','asset','assets','webp','jpeg','jpg','png']);
 const tokens=normalizedText(base).split(' ').filter(x=>x.length>=3&&!generic.has(x)&&!/^[0-9a-f]{8,}$/i.test(x)&&!/\d/.test(x));
 if(tokens.length<2||tokens.length>5)return false;
 const candidateTokens=new Set(personNameTokens(candidate?.name).filter(x=>x.length>=3));
 return !tokens.some(x=>candidateTokens.has(x));
}
function likelyCandidateOwnedPage(candidate,pageUrl,title=''){
 const host=normalizedText(pageHost(pageUrl)),path=normalizedText((()=>{try{return new URL(pageUrl).pathname;}catch{return '';}})());
 const nameTokens=personNameTokens(candidate?.name).filter(x=>x.length>2);
 const first=nameTokens[0]||'',last=nameTokens.at(-1)||'';
 const place=host+' '+path;
 const office=normalizedText(candidateOffice(candidate));
 const officeHint=/\b(senate|senator|congress|house|governor|president|assembly)\b/.test(place+' '+office);
 if(last&&place.includes(last)&&officeHint)return true;
 const t=normalizedText(title);
 return !!first&&!!last&&t.includes(first)&&t.includes(last)&&/\b(for|campaign|elect|vote)\b/.test(t);
}
function pagePortrait(candidate,page,campaignHost,provider){
 const pageUrl=page?.final_url||page?.url||'',host=pageHost(pageUrl);
 const context=[page?.title,page?.description,page?.snippet,page?.content,page?.text].filter(Boolean).join(' ');
 const campaignPage=!!campaignHost&&(host===campaignHost||host.endsWith('.'+campaignHost));
 const candidateOwned=campaignPage||likelyCandidateOwnedPage(candidate,pageUrl,page?.title||'');
 if(!candidateOwned&&!politicalContext(candidate,context))return null;
 const acceptable=item=>candidateOwned||(imageIdentityEvidence(candidate,item)&&!imageFilenameConflict(candidate,item));
 if(provider==='keenable'){
  const primary=safePortraitImage(page?.image);
  const primaryScore=portraitImageScore(candidate,page?.image,0);
  if(primary&&primaryScore>=3&&acceptable(page?.image))
   return {imageUrl:primary,creditUrl:httpsPage(pageUrl),score:Math.min(.99,.80+primaryScore*.03)};
  const images=Array.isArray(page?.images)?page.images:[];
  const ranked=images.map((item,index)=>({item,index,score:portraitImageScore(candidate,item,index)}))
   .filter(row=>row.score>=3&&acceptable(row.item)).sort((a,b)=>b.score-a.score)[0];
  if(ranked)return {imageUrl:safePortraitImage(ranked.item),creditUrl:httpsPage(pageUrl),score:Math.min(.97,.72+ranked.score*.03)};
 }
 if(provider==='tinyfish'){
  const images=Array.isArray(page?.image_links)?page.image_links:[];
  const ranked=images.map((item,index)=>({item,index,score:portraitImageScore(candidate,item,index)}))
   .filter(row=>row.score>=3&&acceptable(row.item)).sort((a,b)=>b.score-a.score)[0];
  if(ranked)return {imageUrl:safePortraitImage(ranked.item),creditUrl:httpsPage(pageUrl),score:Math.min(.96,.70+ranked.score*.03)};
 }
 return null;
}
async function jsonUpstream(fetcher,url,options={},timeoutMs=8000){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),timeoutMs);
 let response;
 try{response=await fetcher(url,{...options,signal:controller.signal});}
 catch{return {state:'error',status:0,data:null};}
 finally{clearTimeout(timer);}
 if(!response.ok)return {state:'error',status:response.status,data:null};
 try{return {state:'ok',status:response.status,data:await response.json()};}catch{return {state:'error',status:response.status,data:null};}
}
async function canonicalCandidateIdentity(u,env,cache,fetcher){
 const slug=String(u.searchParams.get('slug')||'').trim();
 if(slug){
  if(!/^[a-z0-9](?:[a-z0-9-]{0,120}[a-z0-9])?$/.test(slug))return {error:'Invalid candidate slug',status:400};
  const result=await voteristCandidateBySlug(slug,cache,fetcher);
  if(result.notFound)return {error:'Candidate slug is not in the Voterist directory',status:404};
  if(!result.candidate)return {error:result.error||'Candidate identity unavailable',status:502};
  return {candidate:{...result.candidate,identitySource:'voterist'},identityKey:'voterist:'+slug,slug};
 }
 const fecId=String(u.searchParams.get('fecId')||'').trim().toUpperCase();
 const year=Number(u.searchParams.get('year')||0);
 if(fecId){
  if(!/^[HSP][A-Z0-9]{8,11}$/.test(fecId)||!Number.isInteger(year)||year<2027||year>2100)return {error:'Invalid FEC candidate identity',status:400};
  const fecKey=key(env,'FEC_API_KEY');if(!fecKey)return {error:'FEC identity lookup is not configured',status:503};
  const result=await jsonUpstream(fetcher,qs('https://api.open.fec.gov/v1/candidates/',{api_key:fecKey,candidate_id:fecId,per_page:5}),{headers:{Accept:'application/json'}});
  if(result.state!=='ok')return {error:'FEC identity lookup unavailable',status:502};
  const rows=Array.isArray(result.data?.results)?result.data.results:[];
  const row=rows.find(x=>String(x?.candidate_id||'').toUpperCase()===fecId&&
   (Array.isArray(x?.election_years)?x.election_years.map(Number).includes(year):true)&&!x?.candidate_inactive);
  if(!row)return {error:'FEC candidate not found for election year',status:404};
  const office={H:'U.S. House',S:'U.S. Senate',P:'President'}[String(row.office||'').toUpperCase()]||row.office_full||'';
  const candidate={name:fecDisplayName(row.name),state:String(row.state||'').toUpperCase(),office,party:row.party_full||row.party||'',fecId,year,identitySource:'fec'};
  return {candidate,identityKey:'fec:'+fecId+':'+year,slug:'fec-'+fecId.toLowerCase()+'-'+year};
 }
 const sourceUrl=httpsPage(u.searchParams.get('sourceUrl'));
 const name=String(u.searchParams.get('name')||'').trim();
 const state=String(u.searchParams.get('state')||'').toUpperCase();
 const office=String(u.searchParams.get('office')||'').trim();
 if(sourceUrl||name||state||office){
  let src;
  try{src=new URL(sourceUrl||'');}catch{return {error:'Invalid declaration source',status:400};}
  const sourceHost=src.hostname.toLowerCase().replace(/^www\./,'');
  const sourceAllowed=(sourceHost==='en.wikipedia.org'&&src.pathname.startsWith('/wiki/'))||
   sourceHost.endsWith('.gov')||sourceHost.endsWith('.us')||
   sourceHost==='ballotpedia.org'||sourceHost.endsWith('.ballotpedia.org');
  const stateAllowed=Object.hasOwn(STATE_NAMES,state)||(state==='US'&&/president/i.test(office));
  if(!sourceAllowed||!name||!stateAllowed||!office)
   return {error:'Declaration identity requires an allowlisted election source, name, state and office',status:400};
  let response;try{response=await fetcher(sourceUrl,{headers:{Accept:'text/html','User-Agent':'POLITICS candidate identity verification'}});}catch{return {error:'Declaration source unavailable',status:502};}
  if(!response.ok)return {error:'Declaration source HTTP '+response.status,status:502};
  const body=(await response.text()).slice(0,900000);
  if(!contextContainsCandidateName({name},body)||!normalizedText(body).includes(normalizedText(STATE_NAMES[state])))return {error:'Declaration source does not verify candidate identity',status:422};
  const campaign=httpsPage(u.searchParams.get('campaign'));
  const candidate={name,state,office,campaign,identitySource:'declaration',sourceUrl};
  return {candidate,identityKey:'decl:'+stablePortraitHash([name,state,office,sourceUrl].join('|')).toString(36),slug:'decl-'+stablePortraitHash([name,state,office].join('|')).toString(36)};
 }
 return {error:'Canonical candidate identity required',status:400};
}
async function keenableFetchPortrait(candidate,urls,env,fetcher){
 const apiKey=key(env,'KEENABLE_API_KEY');if(!apiKey||!urls.length)return null;
 const unique=[...new Set(urls.map(httpsPage).filter(Boolean))].slice(0,10);
 if(!unique.length)return null;
 const result=await jsonUpstream(fetcher,'https://api.keenable.ai/v1/fetch',{
  method:'POST',headers:{Accept:'application/json','Content-Type':'application/json','X-API-Key':apiKey,'X-Keenable-Title':'POLITICS candidate portrait resolver'},
  body:JSON.stringify({urls:unique,content:{max_chars:9000,images:12},retrieval:{max_age_hours:24}})
 });
 if(result.state!=='ok')return null;
 const campaignHost=pageHost(candidateCampaignUrl(candidate));
 for(const page of Array.isArray(result.data?.results)?result.data.results:[]){
  const portrait=pagePortrait(candidate,page,campaignHost,'keenable');
  if(portrait)return {...portrait,provider:'keenable',matchedName:candidate.name,matchVersion:CANDIDATE_PORTRAIT_MATCH_VERSION};
 }
 return null;
}
async function keenableSearchPortrait(candidate,env,fetcher){
 const apiKey=key(env,'KEENABLE_API_KEY');if(!apiKey)return null;
 const query=candidateIdentityText(candidate)+' official campaign portrait';
 const search=await jsonUpstream(fetcher,'https://api.keenable.ai/v1/search',{
  method:'POST',headers:{Accept:'application/json','Content-Type':'application/json','X-API-Key':apiKey,'X-Keenable-Title':'POLITICS candidate portrait resolver'},
  body:JSON.stringify({query,max_results:8,mode:'realtime',objective:'Find an official campaign, government, or candidate biography page for a verified U.S. political candidate.'})
 });
 if(search.state!=='ok')return null;
 const rows=(Array.isArray(search.data?.results)?search.data.results:[]).filter(row=>politicalContext(candidate,[row.title,row.snippet].join(' ')));
 for(const row of rows){
  const matches=[...String(row.snippet||'').matchAll(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)/g)];
  for(const match of matches){
   const item={url:match[2].replace(/\\+/g,''),alt:match[1]};
   const image=safePortraitImage(item);
   const owned=likelyCandidateOwnedPage(candidate,row.url,row.title||'');
   if(image&&portraitImageScore(candidate,item)>=3&&(owned||(imageIdentityEvidence(candidate,item)&&!imageFilenameConflict(candidate,item))))
    return {found:true,verified:true,provider:'keenable',matchedName:candidate.name,score:.86,imageUrl:image,creditUrl:httpsPage(row.url),matchVersion:CANDIDATE_PORTRAIT_MATCH_VERSION};
  }
 }
 return keenableFetchPortrait(candidate,rows.map(row=>row.url),env,fetcher);
}
async function tinyfishFetchPortrait(candidate,urls,env,fetcher){
 const apiKey=key(env,'TINYFISH_API_KEY');if(!apiKey||!urls.length)return null;
 const unique=[...new Set(urls.map(httpsPage).filter(Boolean))].slice(0,10);if(!unique.length)return null;
 const result=await jsonUpstream(fetcher,'https://api.fetch.tinyfish.ai',{
  method:'POST',headers:{Accept:'application/json','Content-Type':'application/json','X-API-Key':apiKey},
  body:JSON.stringify({urls:unique,format:'markdown',image_links:true,ttl:86400,per_url_timeout_ms:8000,objective:'Find a verified portrait or headshot for a U.S. political candidate from their campaign or public biography page.'})
 });
 if(result.state!=='ok')return null;
 const campaignHost=pageHost(candidateCampaignUrl(candidate));
 for(const page of Array.isArray(result.data?.results)?result.data.results:[]){
  const portrait=pagePortrait(candidate,page,campaignHost,'tinyfish');
  if(portrait)return {...portrait,provider:'tinyfish',matchedName:candidate.name,matchVersion:CANDIDATE_PORTRAIT_MATCH_VERSION};
 }
 return null;
}
async function tinyfishSearchPortrait(candidate,env,fetcher){
 const apiKey=key(env,'TINYFISH_API_KEY');if(!apiKey)return null;
 const searchUrl=new URL('https://api.search.tinyfish.ai');
 searchUrl.searchParams.set('query',candidateIdentityText(candidate)+' official campaign portrait');
 searchUrl.searchParams.set('include_thumbnail','true');
 searchUrl.searchParams.set('language','en');
 searchUrl.searchParams.set('location','US');
 const search=await jsonUpstream(fetcher,searchUrl.toString(),{headers:{Accept:'application/json','X-API-Key':apiKey}},8000);
 if(search.state!=='ok')return null;
 const rows=Array.isArray(search.data?.results)?search.data.results:[];
 for(const row of rows){
  if(!politicalContext(candidate,[row.title,row.snippet].join(' ')))continue;
  const thumbnail=safePortraitImage(row.thumbnail_url);
  const owned=likelyCandidateOwnedPage(candidate,row.url,row.title||'');
  if(thumbnail&&portraitImageScore(candidate,thumbnail)>=3&&(owned||(imageIdentityEvidence(candidate,thumbnail)&&!imageFilenameConflict(candidate,thumbnail))))
   return {found:true,verified:true,provider:'tinyfish',matchedName:candidate.name,score:.82,imageUrl:thumbnail,creditUrl:httpsPage(row.url),matchVersion:CANDIDATE_PORTRAIT_MATCH_VERSION};
 }
 return tinyfishFetchPortrait(candidate,rows.map(row=>row.url),env,fetcher);
}
async function webPortrait(candidate,env,fetcher){
 const campaign=candidateCampaignUrl(candidate);
 if(campaign){
  const keen=await keenableFetchPortrait(candidate,[campaign],env,fetcher);
  if(keen)return keen;
  const tiny=await tinyfishFetchPortrait(candidate,[campaign],env,fetcher);
  if(tiny)return tiny;
 }
 const [keen,tiny]=await Promise.all([
  keenableSearchPortrait(candidate,env,fetcher),
  tinyfishSearchPortrait(candidate,env,fetcher)
 ]);
 return keen||tiny||null;
}
async function diffbotCandidatePortrait(candidate,identityKey,env,fetcher){
 const keys=diffbotKeys(env);if(!keys.length)return {result:null,transient:false,statuses:{}};
 const state=candidateState(candidate),params={type:'Person',name:candidate.name,size:3,threshold:0.45};
 if(state)params.location=STATE_NAMES[state]||state;
 const start=stablePortraitHash(identityKey)%keys.length;
 let transient=false;const statuses={};
 for(let offset=0;offset<keys.length;offset++){
  const token=keys[(start+offset)%keys.length];
  const result=await jsonUpstream(fetcher,qs('https://kg.diffbot.com/kg/v3/enhance',{...params,token}),{headers:{Accept:'application/json'}});
  statuses[String(result.status||'network')]=(statuses[String(result.status||'network')]||0)+1;
  if([401,403,429].includes(result.status)){transient=true;continue;}
  if(result.status>=500||result.state==='error'){transient=true;break;}
  const rows=Array.isArray(result.data?.data)?result.data.data:[];
  const found=rows.map(row=>diffbotIdentityVerified(candidate,row)).find(Boolean);
  return {result:found,transient:false,statuses};
 }
 return {result:null,transient,statuses};
}

async function fetchCandidatePortrait(u,env,fetcher=fetch){
 const cache=env?.COMPANY_LOGO_CACHE;
 if(!cache||typeof cache.get!=='function'||typeof cache.put!=='function')return json({error:'Portrait cache is not configured'},503);
 const identity=await canonicalCandidateIdentity(u,env,cache,fetcher);
 if(identity.error)return json({error:identity.error},identity.status||400);
 const {candidate,identityKey,slug}=identity;
 if(!key(env,'KEENABLE_API_KEY')&&!key(env,'TINYFISH_API_KEY')&&!diffbotKeys(env).length)
  return json({error:'No candidate portrait providers are configured'},503);
 const cacheKey=candidatePortraitCacheKey(identityKey);
 let cached=null;try{cached=await cache.get(cacheKey,'json');}catch{}
 if(cached?.status==='found'&&cached?.result?.verified&&safeHttps(cached.result.imageUrl))
  return json({...cached.result,cached:true},200,86400);
 if(cached?.status==='miss'&&cached?.matchVersion===CANDIDATE_PORTRAIT_MATCH_VERSION)
  return json({found:false,verified:false,cached:true,slug,candidateName:candidate.name},200,21600);

 let result=await webPortrait(candidate,env,fetcher);
 let transient=false,providerStatuses={};
 if(!result){
  const diffbot=await diffbotCandidatePortrait(candidate,identityKey,env,fetcher);
  result=diffbot.result;transient=diffbot.transient;providerStatuses=diffbot.statuses;
 }
 if(result){
  const finalResult={found:true,verified:true,...result,slug,candidateName:candidate.name,identitySource:candidate.identitySource};
  const stored={status:'found',result:finalResult,resolvedAt:new Date().toISOString()};
  try{await cache.put(cacheKey,JSON.stringify(stored));}catch{}
  return json({...finalResult,cached:false},200,86400);
 }
 const ttl=transient?CANDIDATE_PORTRAIT_TRANSIENT_TTL:CANDIDATE_PORTRAIT_MISS_TTL;
 try{await cache.put(cacheKey,JSON.stringify({status:'miss',matchVersion:CANDIDATE_PORTRAIT_MATCH_VERSION,checkedAt:new Date().toISOString(),transient}),{expiration_ttl:ttl});}catch{}
 return json({found:false,verified:false,cached:false,slug,candidateName:candidate.name,reason:transient?'provider-unavailable-or-quota':'no-verified-match',providerStatuses},200,transient?900:21600);
}

const US_STATE_ABBRS_FIPS=new Set('01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56'.split(' '));

async function fetchSamOpportunities(u,request,ctx,fetcher){
 const q=String(u.searchParams.get('q')||'').trim();
 if(q.length>70||!/^[\p{L}\p{N}\s,.'()&\-\/]*$/u.test(q))return json({error:'Invalid SAM.gov search'},400);
 const requested=Number(u.searchParams.get('limit')||25);
 const limit=Number.isInteger(requested)&&requested>=1&&requested<=50?requested:25;
 const upstreamUrl=new URL('https://sam.gov/api/prod/sgs/v1/search/');
 for(const [k,v] of Object.entries({index:'opp',q,qMode:'ALL',page:0,sort:'-modifiedDate',mode:'search',is_active:'true',size:limit}))upstreamUrl.searchParams.set(k,String(v));
 let upstream;
 try{
  upstream=await fetcher(upstreamUrl.toString(),{headers:{Accept:'application/hal+json','User-Agent':'POLITICS federal spending research','Referer':'https://sam.gov/search/'}});
 }catch{return json({error:'SAM.gov opportunities service unreachable'},502);}
 if(!upstream.ok)return json({error:'SAM.gov opportunities HTTP '+upstream.status},502);
 let raw;
 try{const text=await upstream.text();if(text.length>1800000)throw Error('oversized');raw=JSON.parse(text);}
 catch{return json({error:'Invalid SAM.gov opportunities response'},502);}
 const rows=raw?._embedded?.results||raw?.results||[];
 const cleanRows=Array.isArray(rows)?rows.slice(0,limit).map(item=>{
  const noticeId=String(item?.noticeId||item?._id||item?.id||'').replace(/[^a-zA-Z0-9-]/g,'').slice(0,80);
  const hierarchy=Array.isArray(item?.organizationHierarchy)?item.organizationHierarchy:[];
  const organization=hierarchy.map(x=>String(x?.name||'').trim()).filter(Boolean).slice(0,6).join(' → ').slice(0,500);
  const dates=item?.dates||{};
  const place=item?.placeOfPerformance||null;
  const code=item?.naics||item?.naicsCode||null;
  return {
   noticeId,
   title:String(item?.title||'Untitled procurement notice').slice(0,300),
   solicitationNumber:String(item?.solicitationNumber||'').slice(0,120),
   organization,
   modifiedDate:String(dates.modifiedDate||item?.modifiedDate||'').slice(0,40),
   publishDate:String(dates.publishDate||item?.publishDate||'').slice(0,40),
   responseDate:String(dates.responseDateActual||dates.responseDate||item?.responseDate||'').slice(0,40),
   naics:code?String(code).slice(0,30):null,
   setAside:item?.setAside?String(item.setAside).slice(0,160):null,
   placeOfPerformance:place&&typeof place==='object'?{
    city:String(place?.city?.name||place?.city||'').slice(0,100),
    state:String(place?.state?.code||place?.state||'').slice(0,30),
    zip:String(place?.zip||'').slice(0,20)
   }:null,
   url:noticeId?'https://sam.gov/opp/'+noticeId+'/view':'https://sam.gov/opportunities'
  };
 }).filter(x=>x.noticeId||x.title):[];
 return json({source:'SAM.gov Contract Opportunities',retrievedAt:new Date().toISOString(),query:q,total:Number(raw?.page?.totalElements||raw?.totalElements||cleanRows.length),data:cleanRows},200,900);
}

async function fetchLobbyingIndexPage(u,env,fetcher=fetch){
 const k=key(env,'LDA_API_KEY');
 if(!k)return json({error:'Missing LDA_API_KEY'},503);
 const year=Number(u.searchParams.get('year')||2026);
 const page=Number(u.searchParams.get('page')||1);
 if(!Number.isInteger(year)||year<1999||year>2026)return json({error:'Invalid LDA filing year'},400);
 if(!Number.isInteger(page)||page<1||page>5000)return json({error:'Invalid LDA page'},400);
 const source=qs('https://lda.gov/api/v1/filings/',{
  filing_year:year,page,page_size:1000,ordering:'dt_posted'
 });
 let upstream;
 try{
  upstream=await fetcher(source,{headers:{Accept:'application/json',Authorization:'Token '+k}});
 }catch(_){
  return json({error:'LDA index upstream unavailable'},502);
 }
 if(!upstream.ok)return json({error:'LDA index upstream HTTP '+upstream.status},upstream.status===429?429:502);
 let payload;
 try{payload=await upstream.json();}catch(_){return json({error:'Invalid LDA index response'},502);}
 const rows=Array.isArray(payload?.results)?payload.results:[];
 const results=rows.slice(0,1000).map(row=>({
  filing_uuid:String(row?.filing_uuid||'').slice(0,80),
  filing_type:String(row?.filing_type||'').slice(0,30),
  filing_year:Number(row?.filing_year)||year,
  dt_posted:String(row?.dt_posted||'').slice(0,60),
  filing_document_url:String(row?.filing_document_url||'').slice(0,500),
  registrant:{name:String(row?.registrant?.name||'').slice(0,240)},
  client:{
   id:row?.client?.id??null,
   name:String(row?.client?.name||'').slice(0,300),
   general_description:String(row?.client?.general_description||'').slice(0,500),
   client_government_entity:row?.client?.client_government_entity??null,
   state:String(row?.client?.state||'').slice(0,20),
   country:String(row?.client?.country||'').slice(0,80),
   country_display:String(row?.client?.country_display||'').slice(0,120)
  },
  lobbying_activities:(Array.isArray(row?.lobbying_activities)?row.lobbying_activities:[]).slice(0,40).map(activity=>({
   general_issue_code:String(activity?.general_issue_code||'').slice(0,30),
   general_issue_code_display:String(activity?.general_issue_code_display||'').slice(0,160),
   government_entities:(Array.isArray(activity?.government_entities)?activity.government_entities:[]).slice(0,40).map(item=>{
    if(typeof item==='string')return item.slice(0,180);
    const nested=item?.government_entity;
    return String(item?.name||item?.government_entity_name||nested?.name||'').slice(0,180);
   }).filter(Boolean)
  }))
 }));
 return json({
  source:'LDA.gov official filings',
  year,page,count:Number(payload?.count)||0,
  nextPage:payload?.next?page+1:null,
  results
 },200,3600);
}

async function fetchLobbyingBulk(u,fetcher=fetch){
 const file=u.searchParams.get('file')||'';
 if(!/^20\d{2}_(?:Registrations|1stQuarter|2ndQuarter|3rdQuarter|4thQuarter)_XML\.zip$/.test(file)){
  return json({error:'Invalid lobbying bulk file'},400);
 }
 const source='https://disclosurespreview.house.gov/data/LD/'+encodeURIComponent(file);
 let upstream;
 try{
  upstream=await fetcher(source,{
   headers:{
    Accept:'application/zip,application/octet-stream',
    'User-Agent':'POLITICS-Lobbying-Influence/1.0 (official House Clerk public data)'
   }
  });
 }catch(_){
  return json({error:'House lobbying bulk archive unavailable'},502);
 }
 if(!upstream.ok)return json({error:'House lobbying bulk HTTP '+upstream.status},502);
 const headers=new Headers({
  'Content-Type':upstream.headers.get('Content-Type')||'application/zip',
  'Cache-Control':'public, max-age=21600'
 });
 const length=upstream.headers.get('Content-Length');
 if(length)headers.set('Content-Length',length);
 return new Response(upstream.body,{status:200,headers});
}


const COMPANY_LOGO_MISS_TTL=30*24*60*60;
const COMPANY_LOGO_TRANSIENT_TTL=6*60*60;
const COMPANY_LOGO_MATCH_VERSION=3;
function companyLogoKey(name){
 const core=companyNameCore(name).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,'-');
 return 'company-logo:v1:'+core.slice(0,180);
}
function companyNameCore(value){
 let words=String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
  .toUpperCase().replace(/&/g,' AND ').replace(/[^A-Z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean);
 if(words[0]==='THE')words=words.slice(1);
 const suffixes=new Set(['INC','INCORPORATED','CORP','CORPORATION','CO','COMPANY','LLC','LTD','LIMITED','PLC','LP','LLP','HOLDING','HOLDINGS']);
 while(words.length>1&&suffixes.has(words.at(-1)))words.pop();
 return words.join(' ');
}
function companyAcronym(value){
 const words=companyNameCore(value).split(/\s+/).filter(Boolean);
 return words.length>1?words.map(x=>x[0]).join(''):'';
}
const COMPANY_MATCH_STOPWORDS=new Set([
 'AND','FEDERAL','GOVERNMENT','GOVT','SYSTEM','SYSTEMS','SERVICE','SERVICES','SOLUTION','SOLUTIONS',
 'MARKETING','MANAGEMENT','HEALTH','MEDICAL','TECH','TECHNOLOGY','TECHNOLOGIES','DEFENSE','DEFENCE',
 'AEROSPACE','SECURITY','SUPPORT','OPERATIONS','OPERATING','INTERNATIONAL','GLOBAL','MISSION'
]);
function companyDistinctiveTokens(value){
 return companyNameCore(value).split(/\s+/).filter(token=>token.length>=3&&!COMPANY_MATCH_STOPWORDS.has(token));
}
function companyCandidateScore(query,candidate){
 const q=companyNameCore(query),c=companyNameCore(candidate);
 if(!q||!c)return 0;
 if(q===c)return 100;
 const qa=companyAcronym(query),ca=companyAcronym(candidate);
 if((qa&&qa===c)||(ca&&ca===q))return 96;
 const short=q.length<c.length?q:c,long=q.length<c.length?c:q;
 if(short.length>=6&&long.startsWith(short+' '))return 90;
 if(short.length>=7&&long.includes(short))return 88;
 const qTokens=new Set(companyDistinctiveTokens(query));
 const shared=companyDistinctiveTokens(candidate).filter(token=>qTokens.has(token));
 if(shared.length)return 72;
 return 0;
}
function rankCompanyCandidate(query,rows){
 let best=null,score=0;
 for(const row of Array.isArray(rows)?rows:[]){
  const candidateName=row?.name||row?.brand?.name||row?.company_name||'';
  const next=companyCandidateScore(query,candidateName);
  if(next>score){best=row;score=next;}
 }
 return {row:best,score};
}
function candidateConsensusKey(item){
 const domain=String(item?.domain||'').trim().toLowerCase();
 if(domain)return 'domain:'+domain;
 const core=companyNameCore(item?.name||'');
 return core?'name:'+core:'';
}
function considerCompanyCandidate(tentatives,item){
 if(!item||item.score<72||!safeHttps(item.logoUrl))return null;
 if(item.score>=88)return {found:true,provider:item.provider,name:item.name,domain:item.domain||'',logoUrl:item.logoUrl};
 const key=candidateConsensusKey(item);
 if(!key)return null;
 const prior=tentatives.find(entry=>candidateConsensusKey(entry)===key&&entry.provider!==item.provider);
 if(prior){
  return {
   found:true,
   provider:prior.provider+'+'+item.provider,
   name:prior.name||item.name,
   domain:prior.domain||item.domain||'',
   logoUrl:prior.logoUrl||item.logoUrl
  };
 }
 tentatives.push(item);
 return null;
}
function safeHttps(value){
 try{const u=new URL(String(value||''));return u.protocol==='https:'?u.toString():null;}catch{return null;}
}
async function logoProviderJson(url,options,fetcher){
 let response;
 try{response=await fetcher(url,options);}catch{return {state:'error',data:null};}
 if(response.status===404||response.status===204)return {state:'miss',data:null};
 if(!response.ok)return {state:'error',data:null};
 try{return {state:'ok',data:await response.json()};}catch{return {state:'error',data:null};}
}
async function resolveCompanyLogo(name,env,fetcher=fetch){
 let transient=false;
 const tentatives=[];
 const clientId=key(env,'BRANDFETCH_CLIENT_ID');
 if(clientId){
  const url='https://api.brandfetch.io/v2/search/'+encodeURIComponent(name)+'?c='+encodeURIComponent(clientId);
  const r=await logoProviderJson(url,{headers:{Accept:'application/json'}},fetcher);
  if(r.state==='error')transient=true;
  if(r.state==='ok'){
   const ranked=rankCompanyCandidate(name,Array.isArray(r.data)?r.data:r.data?.results);
   const candidate=ranked.row;
   const domain=String(candidate?.domain||candidate?.brand?.domain||'').trim().toLowerCase();
   if(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain)){
    const accepted=considerCompanyCandidate(tentatives,{
     score:ranked.score,provider:'brandfetch',name:String(candidate?.name||name),domain,
     logoUrl:'https://cdn.brandfetch.io/domain/'+encodeURIComponent(domain)+'?c='+encodeURIComponent(clientId)
    });
    if(accepted)return accepted;
   }
  }
 }
 const logoDev=key(env,'LOGO_DEV_API_KEY');
 if(logoDev){
  const url=qs('https://api.logo.dev/v2/search',{q:name});
  const r=await logoProviderJson(url,{headers:{Accept:'application/json',Authorization:'Bearer '+logoDev}},fetcher);
  if(r.state==='error')transient=true;
  if(r.state==='ok'){
   const ranked=rankCompanyCandidate(name,r.data?.data||r.data?.results);
   const candidate=ranked.row;
   const logoUrl=safeHttps(candidate?.logo_url||candidate?.logoUrl);
   const domain=String(candidate?.domain||'').trim().toLowerCase();
   if(logoUrl){
    const accepted=considerCompanyCandidate(tentatives,{
     score:ranked.score,provider:'logo.dev',name:String(candidate?.name||name),domain,logoUrl
    });
    if(accepted)return accepted;
   }
  }
 }
 const contextKey=key(env,'CONTEXT_DEV_API_KEY');
 if(contextKey){
  const r=await logoProviderJson('https://api.context.dev/v1/brand/retrieve',{
   method:'POST',
   headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+contextKey},
   body:JSON.stringify({type:'by_name',name:name.slice(0,30),maxSpeed:true,maxAgeMs:31536000000})
  },fetcher);
  if(r.state==='error')transient=true;
  if(r.state==='ok'){
   const brand=r.data?.brand&&typeof r.data.brand==='object'?r.data.brand:null;
   if(brand){
    const logos=Array.isArray(brand.logos)?brand.logos:[];
    const picked=logos.find(item=>item?.type==='icon'&&safeHttps(item?.url))||
      logos.find(item=>safeHttps(item?.url));
    const logoUrl=safeHttps(picked?.url);
    const domain=String(brand.domain||'').trim().toLowerCase();
    if(logoUrl){
     const score=companyCandidateScore(name,brand.title||brand.name||name);
     if(score>=72){
      return {found:true,provider:'context.dev',name:String(brand.title||brand.name||name),domain,logoUrl};
     }
    }
   }
  }
 }
 const ninja=key(env,'NINJA_API_KEY');
 if(ninja){
  const url=qs('https://api.api-ninjas.com/v1/logo',{name});
  const r=await logoProviderJson(url,{headers:{Accept:'application/json','X-Api-Key':ninja}},fetcher);
  if(r.state==='error')transient=true;
  if(r.state==='ok'){
   const ranked=rankCompanyCandidate(name,Array.isArray(r.data)?r.data:r.data?.results);
   const candidate=ranked.row;
   const logoUrl=safeHttps(candidate?.image_thumbnail||candidate?.image);
   if(logoUrl){
    const accepted=considerCompanyCandidate(tentatives,{
     score:ranked.score,provider:'api-ninjas',name:String(candidate?.name||name),domain:'',logoUrl
    });
    if(accepted)return accepted;
   }
  }
 }
 if(contextKey){
  const originalCore=companyNameCore(name);
  const parentToken=companyDistinctiveTokens(name)[0]||'';
  if(parentToken.length>=3&&parentToken.length<=12&&originalCore.startsWith(parentToken+' ')){
   const r=await logoProviderJson('https://api.context.dev/v1/brand/retrieve',{
    method:'POST',
    headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+contextKey},
    body:JSON.stringify({type:'by_name',name:parentToken,maxSpeed:true,maxAgeMs:31536000000})
   },fetcher);
   if(r.state==='error')transient=true;
   if(r.state==='ok'){
    const brand=r.data?.brand&&typeof r.data.brand==='object'?r.data.brand:null;
    if(brand){
     const logos=Array.isArray(brand.logos)?brand.logos:[];
     const picked=logos.find(item=>item?.type==='icon'&&safeHttps(item?.url))||
       logos.find(item=>safeHttps(item?.url));
     const logoUrl=safeHttps(picked?.url);
     const domain=String(brand.domain||'').trim().toLowerCase();
     const title=String(brand.title||brand.name||'');
     if(logoUrl&&companyCandidateScore(parentToken,title)>=88&&companyCandidateScore(name,title)>=72){
      return {found:true,provider:'context.dev-parent',name:title||parentToken,domain,logoUrl};
     }
    }
   }
  }
 }
 return {found:false,transient};
}

async function fetchCompanyLogo(u,env,fetcher=fetch){
 const name=String(u.searchParams.get('name')||'').trim();
 if(name.length<2||name.length>180||/[\u0000-\u001f<>]/.test(name))return json({error:'Invalid company name'},400);
 const cache=env?.COMPANY_LOGO_CACHE;
 if(!cache||typeof cache.get!=='function'||typeof cache.put!=='function')return json({error:'Company logo cache is not configured'},503);
 const cacheKey=companyLogoKey(name);
 let cached=null;
 try{cached=await cache.get(cacheKey,'json');}catch{}
 if(cached?.status==='found'&&safeHttps(cached.logoUrl)){
  return json({found:true,cached:true,provider:cached.provider||'cache',name:cached.name||name,
   domain:cached.domain||'',logoUrl:cached.logoUrl},200,86400);
 }
 if(cached?.status==='miss'&&cached?.matchVersion===COMPANY_LOGO_MATCH_VERSION)return json({found:false,cached:true,name},200,21600);
 const result=await resolveCompanyLogo(name,env,fetcher);
 const now=new Date().toISOString();
 if(result.found){
  const stored={status:'found',...result,resolvedAt:now};
  try{await cache.put(cacheKey,JSON.stringify(stored));}catch{}
  return json({...result,cached:false},200,86400);
 }
 const ttl=result.transient?COMPANY_LOGO_TRANSIENT_TTL:COMPANY_LOGO_MISS_TTL;
 try{await cache.put(cacheKey,JSON.stringify({status:'miss',checkedAt:now,transient:!!result.transient,matchVersion:COMPANY_LOGO_MATCH_VERSION}),{expiration_ttl:ttl});}catch{}
 return json({found:false,cached:false,name},200,result.transient?900:21600);
}

async function handleCore(request,env,ctx={},fetcher=fetch){
 const u=new URL(request.url),path=u.pathname.replace(/\/+$/,'');
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:CORS});
 if(request.method!=='GET')return json({error:'GET only'},405);
 if(path==='/'||path==='/health')return json({service:'POLITICS Research API',status:'operational',providers:Object.keys(CATALOG).length+Object.keys(KEYLESS_SOURCES).length+Object.keys(ACCESS_REQUIRED).length,catalog:'/api/catalog'},200,300);
 if(path==='/api/county-snapshot')return getSnapshot(env);
 if(path==='/api/district-geometry')return fetchDistrictGeometry(u,request,ctx,fetcher);
 if(path==='/api/voterist')return fetchVoteristPublic(u,request,ctx,fetcher);
 if(path==='/api/sam-opportunities')return fetchSamOpportunities(u,request,ctx,fetcher);
 if(path==='/api/lobbying-bulk')return fetchLobbyingBulk(u,fetcher);
 if(path==='/api/lobbying-index-page')return fetchLobbyingIndexPage(u,env,fetcher);
 if(path==='/api/company-logo')return fetchCompanyLogo(u,env,fetcher);
 if(path==='/api/candidate-portrait')return fetchCandidatePortrait(u,env,fetcher);
 if(path==='/api/catalog')return json({providers:[...Object.entries(CATALOG).map(([id,[binding,category,description]])=>({id,category,description,configured:!!key(env,binding),access:'cloudflare-variable'})),...Object.entries(KEYLESS_SOURCES).map(([id,[category,description]])=>({id,category,description,configured:true,access:'keyless-public'})),...Object.entries(ACCESS_REQUIRED).map(([id,[category,description,keyName,userName]])=>({id,category,description,configured:!!key(env,keyName)&&!!key(env,userName),access:'requires-provider-credentials'}))]},200,600);
 const id=path.startsWith('/api/')?path.slice(5):'';
 if(!Object.hasOwn(CATALOG,id)&&!Object.hasOwn(KEYLESS_SOURCES,id)&&!Object.hasOwn(ACCESS_REQUIRED,id))return json({error:'Unknown endpoint'},404);
 let route;
 try{route=Object.hasOwn(KEYLESS_SOURCES,id)?publicRoute(id,u.searchParams):Object.hasOwn(ACCESS_REQUIRED,id)?authenticatedPublicRoute(id,u.searchParams,env):target(id,u.searchParams,env);}catch(e){return json({provider:id,error:e.message},/Missing/.test(e.message)?503:400);}
 const cache=globalThis.caches?.default;
 if(cache){try{const hit=await cache.match(request);if(hit)return hit;}catch{}}
 let upstream;
 try{upstream=await getUpstream(id,route,env,fetcher);}catch(_){return json({provider:id,error:'Provider unreachable or unavailable'},502);}
 if(!upstream.ok)return json({provider:id,error:'Upstream HTTP '+upstream.status},upstream.status===429?429:502);
 let body;
 try{const raw=await upstream.text();if(raw.length>1400000)throw Error('too large');body=JSON.parse(raw);}catch(_){return json({provider:id,error:'Invalid or oversized provider response'},502);}
 const response=json({provider:id,source:(KEYLESS_SOURCES[id]?.[1]||ACCESS_REQUIRED[id]?.[1]||CATALOG[id][2]),retrievedAt:new Date().toISOString(),data:(id==='usaspending'&&route?.usaspendingMode?cleanFederalSpending(body):id==='lda'?cleanLda(body):clean(body)),...(id==='cfpb'?{summary:cfpbSummary(body)}:{})},200,(KEYLESS_SOURCES[id]?.[2]||ACCESS_REQUIRED[id]?.[4]||TTL[id]));
 if(cache){try{const p=cache.put(request,response.clone());if(ctx.waitUntil)ctx.waitUntil(p);else await p;}catch{}}
 return response;
}
export async function handle(request,env,ctx={},fetcher=fetch){
 return withOriginCors(await handleCore(request,env,ctx,fetcher),request,env);
}
export default {
 fetch:handle,
 scheduled(event,env,ctx){
  // One cron trigger, fixed slots: 7 categories, statewide EIA, and the baseline Census.
  // Every slot is a single source group; reserve remaining slots for 27-provider future jobs.
  const when=new Date(event.scheduledTime??Date.now());
  const slot=when.getUTCHours()*2+(when.getUTCMinutes()>=30?1:0);
  const rollingHalfHour=Math.floor(when.getTime()/1800000);
  ctx.waitUntil(refreshBlsCountyLaborBatch(env,rollingHalfHour).catch(e=>
   console.warn('BLS county labor refresh failed: '+String(e?.message||e).slice(0,180))));
  const tasks=['housing','jobs','income','healthcare','education','families','infrastructure','eia','census','places','congressMembers'];
  // Slot 11: once/day update recent House roll calls from official Congress.gov.
  if(slot===11){ctx.waitUntil(refreshFederalHouseVotes(env));return;}
  // Remaining 36 slots: alternate Open States (primary) and Bill Commons
  // (optional supplement). Each state rotates roughly every three days.
  if(slot>=12&&slot<48){
   const days=Math.floor(when.getTime()/86400000);
   const index=Math.floor((slot-12)/2);
   const state=BILL_COMMONS_STATES[(days*18+index)%BILL_COMMONS_STATES.length];
   ctx.waitUntil(slot%2===0?refreshOpenStatesState(env,state):refreshBillCommonsState(env,state));
   // Member-level FEC and sponsorship fetches run in the isolated
   // politics-member-ingest Worker. Keep this scheduled job focused on states.
   return;
  }
  const task=tasks[slot];if(!task)return;
  if(task==='jobs'){
   ctx.waitUntil(updateCountyCategory(env,'jobs'));
   ctx.waitUntil(refreshBeaCountyIncome(env));
   return;
  }
  ctx.waitUntil(task==='eia'?refreshStateEnergy(env):task==='census'?refreshCensusSnapshot(env):task==='places'?refreshPlacesHealth(env):task==='congressMembers'?refreshCongressMembers(env):updateCountyCategory(env,task));
 }
};

// Named exports for the scheduled-collection regression suite.
export { COUNTY_CATEGORY_CONFIG, updateCountyCategory, refreshBeaCountyIncome, refreshBlsCountyLaborBatch, refreshStateEnergy, refreshPlacesHealth, refreshCongressMembers, refreshBillCommonsState, refreshOpenStatesState, refreshFederalHouseVotes, refreshMemberLegislation, refreshMemberLegislationBatch, refreshMemberFinanceDetail, refreshMemberFinanceRosterBatch };
