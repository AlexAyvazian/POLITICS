/* POLITICS Federal Spending — FY2024+ public award obligations. */
(function(){
'use strict';

const MIN_FISCAL_YEAR=2024;
const USA_SPENDING_API='https://api.usaspending.gov/api/v2/search/';
const USA_SPENDING_AGENCY_ENDPOINT=USA_SPENDING_API+'spending_by_category/awarding_agency/';
const USA_SPENDING_SUBAGENCY_ENDPOINT=USA_SPENDING_API+'spending_by_category/awarding_subagency/';
const USA_SPENDING_GEOGRAPHY_ENDPOINT=USA_SPENDING_API+'spending_by_geography/';
const USA_SPENDING_RECIPIENT_ENDPOINT=USA_SPENDING_API+'spending_by_category/recipient/';
const USA_SPENDING_AWARD_COUNT_ENDPOINT=USA_SPENDING_API+'spending_by_award_count/';
const USA_SPENDING_AWARD_ENDPOINT=USA_SPENDING_API+'spending_by_award/';
const PRIVATE_CONTRACT_AWARD_CODES=Object.freeze(["A","B","C","D","IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"]);
const AWARD_CODES=Object.freeze({
 all:["02","03","04","05","06","07","08","09","10","11","-1","F001","F002","F003","F004","F005","F006","F007","F008","F009","F010","A","B","C","D","IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"],
 contracts:["A","B","C","D","IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"],
 grants:["02","03","04","05","F001","F002"],
 direct_payments:["06","10","F006","F007"],
 loans:["07","08","F003","F004"],
 other:["09","11","-1","F005","F008","F009","F010"]
});
const AWARD_SEARCH_GROUPS=Object.freeze([
 {key:'contracts',label:'Contracts',codes:["A","B","C","D"],amountField:'Award Amount',extraFields:['Contract Award Type','NAICS','PSC']},
 {key:'idvs',label:'IDVs',codes:["IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"],amountField:'Award Amount',extraFields:['Contract Award Type','NAICS','PSC']},
 {key:'grants',label:'Grants',codes:["02","03","04","05","F001","F002"],amountField:'Award Amount',extraFields:['Award Type','CFDA Number']},
 {key:'direct_payments',label:'Direct payments',codes:["06","10","F006","F007"],amountField:'Award Amount',extraFields:['Award Type','CFDA Number']},
 {key:'loans',label:'Loans',codes:["07","08","F003","F004"],amountField:'Loan Value',extraFields:['Award Type','Subsidy Cost','CFDA Number']},
 {key:'other',label:'Other assistance',codes:["09","11","-1","F005","F008","F009","F010"],amountField:'Award Amount',extraFields:['Award Type','CFDA Number']}
]);
const GSA_LOGO_BASE='https://raw.githubusercontent.com/GSA/logo/master/';
const $=id=>document.getElementById(id);
const states=window.GEO_STATES||[];
const topo=window.US_ATLAS;
const sfips=Object.fromEntries(states.map(s=>[s.fips,s]));
const sabbr=Object.fromEntries(states.map(s=>[s.abbr,s]));

/* State-to-shade assignments supplied for this Federal Spending map.
 * The original list duplicated PA/IN and omitted TX/DC. Until the source
 * palette image is available, the collision resolution is isolated here:
 * PA stays green8, IN stays purple8, TX uses red9, DC uses yellow1.
 * Exact palette hex values are intentionally separate from this mapping. */
const FEDERAL_STATE_PALETTE=Object.freeze({
 HI:'blue1',AK:'blue3',CA:'blue6',OR:'blue8',WA:'blue9',
 ME:'teal2',NH:'teal4',MA:'teal5',RI:'teal6',CT:'teal8',
 VT:'green2',NY:'green3',NJ:'green4',DE:'green6',PA:'green8',
 DC:'yellow1',MD:'yellow2',VA:'yellow4',WV:'yellow5',OH:'yellow6',
 NC:'orange2',SC:'orange3',GA:'orange4',FL:'orange5',TN:'orange6',
 LA:'red3',AL:'red4',MS:'red5',KY:'red7',TX:'red9',
 AR:'pink2',MO:'pink3',IA:'pink5',KS:'pink6',OK:'pink7',
 MI:'purple2',WI:'purple4',MN:'purple5',IL:'purple7',IN:'purple8',
 NE:'brown4',SD:'brown6',ND:'brown8',
 CO:'neutral1',NM:'neutral2',AZ:'neutral3',NV:'neutral4',
 UT:'nude3',ID:'nude1',WY:'nude4',MT:'nude6'
});

/* Provisional render values for the named shade slots. Swapping this table
 * later preserves every state assignment above. */
const SHADE_HEX=Object.freeze({
 blue1:'#9BB7D3',blue3:'#7899BF',blue6:'#587EA9',blue8:'#3F628A',blue9:'#2F4968',
 teal2:'#9BC7C0',teal4:'#72AFA6',teal5:'#5C9F96',teal6:'#4D9189',teal8:'#33746D',
 green2:'#A7C5A3',green3:'#8CB488',green4:'#7EA779',green6:'#5B8959',green8:'#3F6D46',
 yellow1:'#EEE4BD',yellow2:'#E4D5A2',yellow4:'#D4BC75',yellow5:'#C7AA5F',yellow6:'#B99A4C',
 orange2:'#E8C2A3',orange3:'#E3B087',orange4:'#DB9B73',orange5:'#D38B61',orange6:'#B96848',
 red3:'#DFA8A0',red4:'#D99088',red5:'#CF7F77',red7:'#B65F59',red9:'#9E4E4A',
 pink2:'#E2B7C9',pink3:'#D8A0B8',pink5:'#C98AA5',pink6:'#B87393',pink7:'#9D5E7D',
 purple2:'#C9B9D9',purple4:'#B6A1CD',purple5:'#A18ABB',purple7:'#927BB0',purple8:'#735A91',
 brown4:'#B49A7D',brown6:'#927458',brown8:'#6E523D',
 neutral1:'#D0CBC3',neutral2:'#B8B2AA',neutral3:'#9B9690',neutral4:'#817D78',
 nude1:'#E7D8C7',nude3:'#D2BCA3',nude4:'#C5AA8D',nude6:'#B89C7E'
});

const LOGO_ALIASES=Object.freeze({
 DOC:'commerce.png',ED:'ed.png',DOD:'dod.png',HHS:'hhs.png',DHS:'dhs.png',
 DOJ:'justice.png',DOL:'labor.png',DOS:'state.png',DOI:'doi.png',TREAS:'treasury.png',
 DOT:'dot.png',DOE:'energy.png',VA:'va.png',USDA:'usda.png',NARA:'archives.png',
 CNCS:'americorps.png',USA:'army.png',USN:'navy.png',USAF:'airforce.png',
 USCG:'coastguard.png',FS:'forestservice.png',USFWS:'fws.png'
});
const NAME_LOGOS=Object.freeze({
 'National Park Service':'nps.png',
 'Forest Service':'forestservice.png',
 'U.S. Fish and Wildlife Service':'fws.png',
 'Federal Emergency Management Agency':'fema.png',
 'Federal Bureau of Investigation':'fbi.png',
 'Internal Revenue Service':'irs.png',
 'Centers for Disease Control and Prevention':'cdc.png',
 'National Institutes of Health':'nih.png',
 'Food and Drug Administration':'fda.png',
 'Federal Aviation Administration':'faa.png',
 'Transportation Security Administration':'tsa.png',
 'U.S. Customs and Border Protection':'cbp.png',
 'U.S. Immigration and Customs Enforcement':'ice.png',
 'National Oceanic and Atmospheric Administration':'noaa.png',
 'U.S. Census Bureau':'census.png',
 'Bureau of Land Management':'blm.png',
 'Bureau of Reclamation':'reclamation.png',
 'Centers for Medicare and Medicaid Services':'cms.png',
 'U.S. Citizenship and Immigration Services':'uscis.png',
 'U.S. Secret Service':'usss.png',
 'U.S. Geological Survey':'usgs.png',
 'U.S. Patent and Trademark Office':'uspto.png',
 'Bureau of Alcohol, Tobacco, Firearms and Explosives Acquisition and Property Management Division':'atf.png'
});

const sel={abbr:null,fips:null};
let stateFeatures=[],countyFeatures=[],stateShapes=new Map(),byState=new Map();
let stateTotals=new Map(),countyTotals=new Map(),agencyRows=[],contractorRows=[],agencyFilter='all';
let contractorCacheKey='',contractorLoading=false;
let width=0,height=0,loadGeneration=0,detailGeneration=0,modalAbort=null;
let countyRequestGeneration=0, mapSelectionGeneration=0, refreshController=null;
const contractorRequests=new Map();
const countyName=f=>window.GEO_UTIL.countyName(f);

function esc(v){return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');}
function formatMoney(v){
 if(v===null||v===undefined||(typeof v==='string'&&!v.trim()))return 'Unavailable';
 const n=Number(v);
 if(!Number.isFinite(n))return 'Unavailable';
 const a=Math.abs(n),sign=n<0?'-':'';
 if(a>=1e12)return sign+'$'+(a/1e12).toFixed(a>=1e13?1:2)+'T';
 if(a>=1e9)return sign+'$'+(a/1e9).toFixed(a>=1e10?1:2)+'B';
 if(a>=1e6)return sign+'$'+(a/1e6).toFixed(a>=1e7?1:2)+'M';
 if(a>=1e3)return sign+'$'+(a/1e3).toFixed(1)+'K';
 return sign+'$'+Math.round(a).toLocaleString('en-US');
}
function colorFor(abbr){
 const key=FEDERAL_STATE_PALETTE[abbr]||'neutral3';
 const fill=SHADE_HEX[key]||'#8da1ad';
 return {fill,hover:mix(fill,'#ffffff',.18),glow:mix(fill,'#ffffff',.05),key};
}
function mix(a,b,t){
 const parse=x=>x.replace('#','').match(/.{2}/g).map(v=>parseInt(v,16));
 const [ar,ag,ab]=parse(a),[br,bg,bb]=parse(b);
 return '#'+[ar+(br-ar)*t,ag+(bg-ag)*t,ab+(bb-ab)*t].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
}
function countyColor(abbr,fips){
 const base=colorFor(abbr).fill;
 const seed=Number(String(fips).slice(-3))||0;
 const amount=.04+((seed%7)/100);
 return {fill:mix(base,'#ffffff',amount),hover:mix(base,'#ffffff',.24),glow:mix(base,'#ffffff',.06)};
}
function fiscalYear(){return $('fiscalYear')?.value||'all';}
function awardType(){return $('awardType')?.value||'all';}
function filterKey(){return fiscalYear()+'|'+awardType();}
function filterLabel(){
 const fy=fiscalYear()==='all'?'FY2024–Present':'FY'+fiscalYear();
 const type=$('awardType')?.selectedOptions?.[0]?.textContent||'All awards';
 return fy+' · '+type;
}
function spendingPeriod(){
 const fy=fiscalYear(),today=new Date().toISOString().slice(0,10);
 if(fy==='all')return {start_date:'2023-10-01',end_date:today};
 const n=Number(fy);
 if(!Number.isInteger(n)||n<MIN_FISCAL_YEAR||n>2027)throw Error('Unsupported fiscal year');
 const fiscalEnd=n+'-09-30';
 return {start_date:(n-1)+'-10-01',end_date:fiscalEnd<today?fiscalEnd:today};
}
async function postUSA(endpoint,payload,signal){
 const res=await fetch(endpoint,{
  method:'POST',
  headers:{'Content-Type':'application/json',Accept:'application/json'},
  body:JSON.stringify(payload),
  signal
 });
 if(!res.ok){
  let detail='';
  try{detail=(await res.json())?.message||'';}catch{}
  throw Error('USAspending returned '+res.status+(detail?' · '+detail:''));
 }
 return res.json();
}
function baseFilters(extra={}){
 return {...extra,time_period:[spendingPeriod()],award_type_codes:AWARD_CODES[awardType()]||AWARD_CODES.all};
}
function privateBusinessFilters(extra={}){
 return {...extra,time_period:[spendingPeriod()],recipient_type_names:["category_business","sole_proprietorship"],award_type_codes:AWARD_CODES[awardType()]||AWARD_CODES.all};
}
function privateContractorFilters(extra={}){
 return {...extra,time_period:[spendingPeriod()],recipient_type_names:["category_business","sole_proprietorship"],award_type_codes:PRIVATE_CONTRACT_AWARD_CODES};
}
async function getSpending(params,signal){
 const mode=params.mode||'geography';
 const filters=baseFilters();
 let endpoint,payload;
 if(mode==='agency'||mode==='subagency'){
  endpoint=mode==='agency'?USA_SPENDING_AGENCY_ENDPOINT:USA_SPENDING_SUBAGENCY_ENDPOINT;
  payload={filters,limit:100,page:Number(params.page)||1,spending_level:'transactions'};
 }else{
  const layer=params.layer||'state';
  if(layer==='county'){
   if(!/^[A-Z]{2}$/.test(params.state||''))throw Error('State is required for county spending');
   filters.place_of_performance_locations=[{country:'USA',state:params.state}];
  }
  endpoint=USA_SPENDING_GEOGRAPHY_ENDPOINT;
  payload={scope:'place_of_performance',geo_layer:layer,spending_type:'obligation',filters};
 }
 return postUSA(endpoint,payload,signal);
}
function initGeo(){
 if(!topo?.objects?.states||!topo?.objects?.counties)throw Error('Map geometry unavailable');
 stateFeatures=topojson.feature(topo,topo.objects.states).features;
 countyFeatures=topojson.feature(topo,topo.objects.counties).features;
 for(const c of countyFeatures){
  const fips=String(c.id).padStart(5,'0'),prefix=fips.slice(0,2);
  if(!byState.has(prefix))byState.set(prefix,[]);
  byState.get(prefix).push(c);
 }
 for(const s of stateFeatures){
  const st=sfips[String(s.id).padStart(2,'0')];
  if(st)stateShapes.set(st.abbr,s);
 }
}
function resizeMap(){
 const shell=document.querySelector('.federalMapShell');
 if(!shell)return;
 width=Math.max(250,shell.clientWidth);height=Math.max(280,shell.clientHeight);
 d3.select('#federalMapSvg').attr('viewBox',[0,0,width,height]);
}
function usLayout(){
 const [[x0,y0],[x1,y1]]=d3.geoPath().bounds({type:'FeatureCollection',features:stateFeatures});
 const k=Math.min((width-46)/(x1-x0),(height-42)/(y1-y0));
 return {k,tx:width/2-k*(x0+x1)/2,ty:height/2-k*(y0+y1)/2};
}
function showTip(e,title,amount,extra=''){
 const tip=$('federalMapTooltip');
 tip.innerHTML='<strong>'+esc(title)+'</strong><br>'+esc(formatMoney(amount))+' obligations'+(extra?'<br>'+esc(extra):'');
 tip.hidden=false;
 tip.style.left=Math.max(8,Math.min(e.clientX+12,innerWidth-260))+'px';
 tip.style.top=Math.max(8,Math.min(e.clientY+12,innerHeight-100))+'px';
}
function hideTip(){$('federalMapTooltip').hidden=true;}
function renderUS(){
 resizeMap();
 const svg=d3.select('#federalMapSvg');svg.selectAll('*').remove();
 const L=usLayout(),path=d3.geoPath();
 const g=svg.append('g').attr('transform','translate('+L.tx+','+L.ty+') scale('+L.k+')');
 g.selectAll('path').data(stateFeatures).join('path')
  .attr('class','federalState').attr('d',path)
  .style('--map-fill',d=>colorFor(sfips[String(d.id).padStart(2,'0')]?.abbr).fill)
  .style('--map-hover',d=>colorFor(sfips[String(d.id).padStart(2,'0')]?.abbr).hover)
  .style('--map-glow',d=>colorFor(sfips[String(d.id).padStart(2,'0')]?.abbr).glow)
  .attr('tabindex',0).attr('role','button')
  .attr('aria-label',d=>(sfips[String(d.id).padStart(2,'0')]?.name||d.properties?.name||'State')+' federal spending')
  .on('mousemove',(e,d)=>{
   const st=sfips[String(d.id).padStart(2,'0')];if(st)showTip(e,st.name,stateTotals.get(st.abbr),filterLabel());
  })
  .on('mouseleave',hideTip)
  .on('click',(e,d)=>{const st=sfips[String(d.id).padStart(2,'0')];if(st)selectState(st.abbr);})
  .on('keydown',(e,d)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();const st=sfips[String(d.id).padStart(2,'0')];if(st)selectState(st.abbr);}});
 $('federalMapMode').textContent='United States';
 $('federalBackBtn').hidden=true;
 renderSelection();
}
function renderState(){
 const st=sabbr[sel.abbr];if(!st){renderUS();return;}
 resizeMap();
 const svg=d3.select('#federalMapSvg');svg.selectAll('*').remove();
 const features=byState.get(st.fips)||[],outline=stateShapes.get(st.abbr),pad=22;
 const shape={type:'FeatureCollection',features:outline?[outline]:features};
 const proj=d3.geoIdentity().reflectY(false).fitSize([Math.max(1,width-pad*2),Math.max(1,height-pad*2)],shape);
 const path=d3.geoPath(proj);
 const g=svg.append('g').attr('transform','translate('+pad+','+pad+')');
 g.selectAll('path').data(features).join('path')
  .attr('class',d=>'federalCounty'+(String(d.id).padStart(5,'0')===sel.fips?' active':''))
  .attr('d',path)
  .style('--map-fill',d=>countyColor(st.abbr,String(d.id).padStart(5,'0')).fill)
  .style('--map-hover',d=>countyColor(st.abbr,String(d.id).padStart(5,'0')).hover)
  .style('--map-glow',d=>countyColor(st.abbr,String(d.id).padStart(5,'0')).glow)
  .attr('tabindex',0).attr('role','button').attr('aria-label',d=>countyName(d)+' federal spending')
  .on('mousemove',(e,d)=>{
   const fips=String(d.id).padStart(5,'0');
   showTip(e,countyName(d),countyTotals.get(fips),st.name);
  })
  .on('mouseleave',hideTip)
  .on('click',(e,d)=>selectCounty(String(d.id).padStart(5,'0')))
  .on('keydown',(e,d)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectCounty(String(d.id).padStart(5,'0'));}});
 if(outline)g.append('path').datum(outline).attr('d',path).attr('class','federalStateOutline');
 $('federalMapMode').textContent=st.name;
 $('federalBackBtn').hidden=false;
 renderSelection();
}
function renderSelection(){
 const box=$('federalSelection');
 if(sel.abbr&&sel.fips){
  const st=sabbr[sel.abbr],feature=countyFeatures.find(c=>String(c.id).padStart(5,'0')===sel.fips);
  box.innerHTML='<strong>'+esc(countyName(feature))+', '+esc(st?.name||sel.abbr)+'</strong><span>'+
   esc(formatMoney(countyTotals.get(sel.fips)))+' obligations · '+esc(filterLabel())+'</span>';
 }else if(sel.abbr){
  const st=sabbr[sel.abbr];
  box.innerHTML='<strong>'+esc(st?.name||sel.abbr)+'</strong><span>'+esc(formatMoney(stateTotals.get(sel.abbr)))+
   ' obligations statewide · '+esc(filterLabel())+' · select a county for local awards</span>';
 }else{
  box.innerHTML='<strong>United States</strong><span>Select a state, then a county, to inspect federal award obligations · '+esc(filterLabel())+'</span>';
 }
}
async function loadStateTotals(signal){
 const data=await getSpending({mode:'geography',layer:'state',fy:fiscalYear(),award_type:awardType()},signal);
 const next=new Map();
 for(const row of data.results||[]){
  const raw=String(row.shape_code||'').toUpperCase();
  const st=sabbr[raw]||sfips[raw.padStart(2,'0')];
  if(st&&row.aggregated_amount!==null&&row.aggregated_amount!==undefined&&String(row.aggregated_amount).trim()!==''&&Number.isFinite(Number(row.aggregated_amount)))next.set(st.abbr,Number(row.aggregated_amount));
 }
 if(!signal?.aborted)stateTotals=next;
}
async function loadCountyTotals(abbr,signal){
 const generation=++countyRequestGeneration,key=filterKey();
 const data=await getSpending({mode:'geography',layer:'county',state:abbr,fy:fiscalYear(),award_type:awardType()},signal);
 const next=new Map();
 for(const row of data.results||[]){
  const fips=String(row.shape_code||'').padStart(5,'0');
  if(/^\d{5}$/.test(fips)&&fips.startsWith(sabbr[abbr]?.fips)&&row.aggregated_amount!==null&&row.aggregated_amount!==undefined&&String(row.aggregated_amount).trim()!==''&&Number.isFinite(Number(row.aggregated_amount)))next.set(fips,Number(row.aggregated_amount));
 }
 if(signal?.aborted||generation!==countyRequestGeneration||sel.abbr!==abbr||filterKey()!==key)return false;
 countyTotals=next;return true;
}
async function selectState(abbr){
 if(!sabbr[abbr])return;
 const selection=++mapSelectionGeneration,key=filterKey();
 sel.abbr=abbr;sel.fips=null;countyTotals=new Map();
 $('federalMapStatus').textContent='Loading '+sabbr[abbr].name+' counties…';
 renderState();
 try{
  if(!await loadCountyTotals(abbr)||selection!==mapSelectionGeneration||key!==filterKey())return;
  $('federalMapStatus').textContent=(byState.get(sabbr[abbr].fips)||[]).length.toLocaleString()+' county boundaries · '+filterLabel();
 }catch(e){
  if(selection!==mapSelectionGeneration||key!==filterKey())return;
  $('federalMapStatus').textContent='County spending unavailable: '+e.message;
 }
 renderState();
}
function selectCounty(fips){
 if(!/^\d{5}$/.test(fips)||fips.slice(0,2)!==sabbr[sel.abbr]?.fips)return;
 sel.fips=fips;renderState();
 openLocationModal(fips);
}
function resetMap(){mapSelectionGeneration++;countyRequestGeneration++;sel.abbr=null;sel.fips=null;countyTotals=new Map();renderUS();$('federalMapStatus').textContent=filterLabel();}

function logoCandidates(row){
 const files=[];
 const add=f=>{if(f&&!files.includes(f))files.push(f);};
 add(NAME_LOGOS[row.name]);
 add(LOGO_ALIASES[row.code]);
 if(row.code)add(String(row.code).toLowerCase()+'.png');
 add(LOGO_ALIASES[row.parentCode]);
 if(row.parentCode)add(String(row.parentCode).toLowerCase()+'.png');
 return files.map(f=>GSA_LOGO_BASE+f);
}
function attachLogo(img,row,fallback){
 const urls=logoCandidates(row);
 let i=0;
 const fail=()=>{
  if(i<urls.length){img.src=urls[i++];return;}
  img.hidden=true;if(fallback)fallback.hidden=false;
 };
 img.addEventListener('error',fail);fail();
}
function normalizeAgencyRows(top,sub){
 const out=[];
 for(const r of top){
  const amount=Number(r.amount);
  if(!r?.name||!Number.isFinite(amount)||amount===0)continue;
  out.push({type:'agency',name:r.name,code:r.code||'',parent:'',parentCode:'',amount});
 }
 for(const r of sub){
  const amount=Number(r.amount),parent=r.agency_name||'';
  if(!r?.name||!Number.isFinite(amount)||amount===0)continue;
  if(parent&&String(r.name).trim().toLowerCase()===String(parent).trim().toLowerCase())continue;
  out.push({type:'subagency',name:r.name,code:r.code||'',parent,parentCode:r.agency_abbreviation||'',amount});
 }
 const seen=new Set();
 return out.filter(row=>{
  const key=[row.type,row.name,row.parent].join('|').toLowerCase();
  if(seen.has(key))return false;seen.add(key);return true;
 }).sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount)||a.name.localeCompare(b.name));
}
async function loadAgencyPages(mode,signal){
 const rows=[];
 for(let page=1;page<=10;page++){
  const data=await getSpending({mode,fy:fiscalYear(),award_type:awardType(),page},signal);
  rows.push(...(data.results||[]));
  if(!data.page_metadata?.hasNext)break;
 }
 return rows;
}
async function loadAgencies(signal){
 const [top,sub]=await Promise.all([loadAgencyPages('agency',signal),loadAgencyPages('subagency',signal)]);
 if(signal?.aborted)return;
 agencyRows=normalizeAgencyRows(top,sub);
 if(agencyFilter!=='contractors')renderAgencyDirectory();
}
function normalizeContractorRows(rows){
 const seen=new Set();
 return cleanRecipientRows(rows).map(r=>({
  type:'contractor',
  name:r.name,
  amount:Number(r.amount)||0,
  recipient_id:r.recipient_id||'',
  code:r.code||'',
  uei:r.uei||''
 })).filter(row=>{
  const key=(row.recipient_id||row.uei||row.code||row.name).toLowerCase();
  if(seen.has(key))return false;
  seen.add(key);return row.amount!==0;
 }).sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount)||a.name.localeCompare(b.name));
}
async function loadPrivateContractors(signal){
 const key=filterKey();
 if(contractorCacheKey===key)return contractorRows;
 const previous=contractorRequests.get(key);
 if(previous&&!previous.signal?.aborted)return previous.promise;
 contractorLoading=true;
 const entry={signal};
 const task=(async()=>{
  try{
   const rows=[];
   for(let page=1;page<=5;page++){
    if(signal?.aborted||filterKey()!==key)return [];
    const data=await postUSA(USA_SPENDING_RECIPIENT_ENDPOINT,{
     filters:privateBusinessFilters(),limit:100,page,spending_level:'transactions'
    },signal);
    rows.push(...(data.results||[]));
    if(!data.page_metadata?.hasNext)break;
   }
   if(signal?.aborted||filterKey()!==key||contractorRequests.get(key)!==entry)return [];
   contractorRows=normalizeContractorRows(rows);
   contractorCacheKey=key;
   return contractorRows;
  }finally{
   if(contractorRequests.get(key)===entry)contractorRequests.delete(key);
   if(filterKey()===key&&!contractorRequests.has(key))contractorLoading=false;
  }
 })();
 entry.promise=task;contractorRequests.set(key,entry);
 return task;
}
function renderAgencyDirectory(){
 const root=$('agencyDirectory'),q=String($('agencySearch').value||'').trim().toLowerCase();
 const filtered=agencyRows.filter(row=>{
  if(agencyFilter!=='all'&&row.type!==agencyFilter)return false;
  return !q||row.name.toLowerCase().includes(q)||row.parent.toLowerCase().includes(q)||(row.code||'').toLowerCase().includes(q);
 });
 $('agencyCount').textContent=filtered.length.toLocaleString()+' shown';
 root.innerHTML='';
 if(!filtered.length){root.innerHTML='<div class="agencyEmpty">No agencies match these filters.</div>';return;}
 const frag=document.createDocumentFragment();
 for(const row of filtered){
  const btn=document.createElement('button');btn.type='button';btn.className='agencyCard';
  const logoWrap=document.createElement('span');logoWrap.className='agencyLogoWrap';
  const img=document.createElement('img');img.className='agencyLogo';img.alt='';
  const mono=document.createElement('span');mono.className='agencyMonogram';mono.textContent=(row.code||row.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('')).slice(0,5).toUpperCase();mono.hidden=true;
  logoWrap.append(img,mono);
  const text=document.createElement('span');text.className='agencyCardText';
  text.innerHTML='<span class="agencyCardName">'+esc(row.name)+'</span><span class="agencyCardParent">'+esc(row.type==='subagency'?(row.parent||'Federal sub-agency'):'Department / independent agency')+'</span>';
  const amt=document.createElement('span');amt.className='agencyCardAmount';amt.innerHTML='<strong>'+esc(formatMoney(row.amount))+'</strong><span>obligations</span>';
  btn.append(logoWrap,text,amt);btn.addEventListener('click',()=>openAgencyModal(row));attachLogo(img,row,mono);frag.append(btn);
 }
 root.append(frag);
}
function renderContractorDirectory(){
 const root=$('agencyDirectory'),q=String($('agencySearch').value||'').trim().toLowerCase();
 $('agencyDirectoryTitle').textContent='Private Companies & Contractors';
 $('agencySearch').placeholder='Search Lockheed Martin, Boeing, RTX…';
 const filtered=contractorRows.filter(row=>!q||row.name.toLowerCase().includes(q)||(row.uei||'').toLowerCase().includes(q)||(row.code||'').toLowerCase().includes(q));
 $('agencyCount').textContent=filtered.length.toLocaleString()+' shown';
 root.innerHTML='';
 if(contractorLoading&&!contractorRows.length){root.innerHTML='<div class="agencyLoading">Loading private companies and federal contractors…</div>';return;}
 if(!filtered.length){root.innerHTML='<div class="agencyEmpty">No private companies or contractors match this search.</div>';return;}
 const frag=document.createDocumentFragment();
 for(const row of filtered){
  const btn=document.createElement('button');btn.type='button';btn.className='agencyCard contractorCard';
  const mark=document.createElement('span');mark.className='agencyLogoWrap contractorLogoWrap';
  const img=document.createElement('img');img.id='';img.className='contractorLogoImg';img.alt='';img.hidden=true;
  const mono=document.createElement('span');mono.className='contractorMonogram';mono.textContent=row.name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').slice(0,2).toUpperCase()||'CO';
  mark.append(img,mono);
  if(window.CompanyLogos)window.CompanyLogos.attach(img,row.name,mono);
  const text=document.createElement('span');text.className='agencyCardText';
  const ident=row.uei?'UEI '+row.uei:(row.code?'DUNS '+row.code:'Private business recipient');
  text.innerHTML='<span class="agencyCardName">'+esc(row.name)+'</span><span class="agencyCardParent">'+esc(ident)+'</span>';
  const amt=document.createElement('span');amt.className='agencyCardAmount';amt.innerHTML='<strong>'+esc(formatMoney(row.amount))+'</strong><span>business obligations</span>';
  btn.append(mark,text,amt);btn.addEventListener('click',()=>openContractorModal(row));frag.append(btn);
 }
 root.append(frag);
}
function renderDirectory(){
 if(agencyFilter==='contractors')renderContractorDirectory();
 else{
  $('agencyDirectoryTitle').textContent='Federal agencies';
  $('agencySearch').placeholder='Search FEMA, National Parks, IRS…';
  renderAgencyDirectory();
 }
}
function agencyDetailFilter(row){
 const agency={type:'awarding',tier:row.type==='subagency'?'subtier':'toptier',name:row.name};
 if(row.type==='subagency'&&row.parent)agency.toptier_name=row.parent;
 return {agencies:[agency]};
}
function countyDetailFilter(fips){
 return {place_of_performance_locations:[{country:'USA',state:sel.abbr,county:fips.slice(2)}]};
}
function awardSearchGroups(){
 const type=awardType();
 if(type==='all')return AWARD_SEARCH_GROUPS;
 if(type==='contracts')return AWARD_SEARCH_GROUPS.filter(x=>x.key==='contracts'||x.key==='idvs');
 return AWARD_SEARCH_GROUPS.filter(x=>x.key===type);
}
function cleanRecipientRows(rows){
 const ignored=new Set(['MULTIPLE RECIPIENTS','REDACTED DUE TO PII','REDACTED FOR PRIVACY','MULTIPLE AWARD RECIPIENTS']);
 return (rows||[]).filter(x=>x?.name&&!ignored.has(String(x.name).trim().toUpperCase())&&Number.isFinite(Number(x.amount)));
}
async function loadAwardCounts(extraFilters,signal){
 const data=await postUSA(USA_SPENDING_AWARD_COUNT_ENDPOINT,{filters:baseFilters(extraFilters),spending_level:'awards'},signal);
 return data.results||{};
}
async function loadTopRecipients(extraFilters,signal){
 const data=await postUSA(USA_SPENDING_RECIPIENT_ENDPOINT,{filters:baseFilters(extraFilters),limit:15,page:1,spending_level:'transactions'},signal);
 return cleanRecipientRows(data.results).slice(0,8);
}
async function loadTopPrivateContractors(extraFilters,signal){
 const data=await postUSA(USA_SPENDING_RECIPIENT_ENDPOINT,{
  filters:privateBusinessFilters(extraFilters),limit:15,page:1,spending_level:'transactions'
 },signal);
 return normalizeContractorRows(data.results).slice(0,8);
}
async function loadContractorAwardCounts(extraFilters,signal){
 const data=await postUSA(USA_SPENDING_AWARD_COUNT_ENDPOINT,{filters:privateContractorFilters(extraFilters),spending_level:'awards'},signal);
 return data.results||{};
}
async function loadContractorAgencies(extraFilters,signal){
 const data=await postUSA(USA_SPENDING_AGENCY_ENDPOINT,{filters:privateContractorFilters(extraFilters),limit:10,page:1,spending_level:'transactions'},signal);
 return (data.results||[]).filter(x=>x?.name&&Number.isFinite(Number(x.amount))).slice(0,8);
}
async function loadContractorAwards(extraFilters,signal){
 const groups=AWARD_SEARCH_GROUPS.filter(x=>x.key==='contracts'||x.key==='idvs');
 const batches=await Promise.all(groups.map(async group=>{
  const filters={...privateContractorFilters(extraFilters),award_type_codes:group.codes};
  const fields=['Award ID','Recipient Name','Awarding Agency','Awarding Sub Agency','Description','Base Obligation Date','generated_internal_id','NAICS','PSC',group.amountField];
  const data=await postUSA(USA_SPENDING_AWARD_ENDPOINT,{filters,fields,limit:6,page:1,sort:group.amountField,order:'desc',spending_level:'awards'},signal);
  return (data.results||[]).map(x=>({
   group:group.label,awardId:x['Award ID']||'',recipient:x['Recipient Name']||'Unknown recipient',
   agency:x['Awarding Agency']||'',subagency:x['Awarding Sub Agency']||'',description:x.Description||'',
   date:x['Base Obligation Date']||'',internalId:x.generated_internal_id||x.award_unique_id||'',
   naics:x.NAICS||'',psc:x.PSC||'',amount:Number(x[group.amountField])
  })).filter(x=>Number.isFinite(x.amount));
 }));
 return batches.flat().sort((a,b)=>b.amount-a.amount).slice(0,10);
}
async function loadTopAgencies(extraFilters,signal){
 const data=await postUSA(USA_SPENDING_AGENCY_ENDPOINT,{filters:baseFilters(extraFilters),limit:10,page:1,spending_level:'transactions'},signal);
 return (data.results||[]).filter(x=>x?.name&&Number.isFinite(Number(x.amount))).slice(0,8);
}
async function loadTopStates(extraFilters,signal){
 const data=await postUSA(USA_SPENDING_GEOGRAPHY_ENDPOINT,{scope:'place_of_performance',geo_layer:'state',spending_type:'obligation',filters:baseFilters(extraFilters)},signal);
 return (data.results||[]).filter(x=>x?.display_name&&Number.isFinite(Number(x.aggregated_amount))).sort((a,b)=>Number(b.aggregated_amount)-Number(a.aggregated_amount)).slice(0,8);
}
async function loadLargestAwards(extraFilters,signal){
 const groups=awardSearchGroups();
 const batches=await Promise.all(groups.map(async group=>{
  const filters={...extraFilters,time_period:[spendingPeriod()],award_type_codes:group.codes};
  const fields=['Award ID','Recipient Name','Awarding Agency','Awarding Sub Agency','Description','Base Obligation Date','generated_internal_id',group.amountField];
  const data=await postUSA(USA_SPENDING_AWARD_ENDPOINT,{filters,fields,limit:5,page:1,sort:group.amountField,order:'desc',spending_level:'awards'},signal);
  return (data.results||[]).map(x=>({
   group:group.label,
   awardId:x['Award ID']||'',
   recipient:x['Recipient Name']||'Unknown recipient',
   agency:x['Awarding Agency']||'',
   subagency:x['Awarding Sub Agency']||'',
   description:x.Description||'',
   date:x['Base Obligation Date']||'',
   internalId:x.generated_internal_id||x.award_unique_id||'',
   amount:Number(x[group.amountField])
  })).filter(x=>Number.isFinite(x.amount));
 }));
 return batches.flat().sort((a,b)=>b.amount-a.amount).slice(0,10);
}
async function loadAgencyDetails(row,signal){
 const filter=agencyDetailFilter(row);
 const [awardCounts,topRecipients,largestAwards,topStates,topPrivateContractors]=await Promise.all([
  loadAwardCounts(filter,signal),
  loadTopRecipients(filter,signal),
  loadLargestAwards(filter,signal),
  loadTopStates(filter,signal),
  loadTopPrivateContractors(filter,signal)
 ]);
 return {awardCounts,topRecipients,largestAwards,topStates,topPrivateContractors};
}
async function loadLocationDetails(fips,signal){
 const filter=countyDetailFilter(fips);
 const [awardCounts,topAgencies,topRecipients,largestAwards,topPrivateContractors]=await Promise.all([
  loadAwardCounts(filter,signal),
  loadTopAgencies(filter,signal),
  loadTopRecipients(filter,signal),
  loadLargestAwards(filter,signal),
  loadTopPrivateContractors(filter,signal)
 ]);
 return {awardCounts,topAgencies,topRecipients,largestAwards,topPrivateContractors};
}
async function loadContractorDetails(row,signal){
 const exact=row.recipient_id?{recipient_id:row.recipient_id}:{recipient_search_text:[row.name]};
 const [awardCounts,topAgencies,largestAwards,largestContractAwards]=await Promise.all([
  loadAwardCounts(exact,signal),
  loadTopAgencies(exact,signal),
  loadLargestAwards(exact,signal),
  loadContractorAwards(exact,signal)
 ]);
 return {awardCounts,topAgencies,largestAwards,largestContractAwards};
}
function totalAwardCount(counts){
 return ['contracts','idvs','grants','direct_payments','loans','other'].reduce((sum,key)=>sum+(Number(counts?.[key])||0),0);
}
function renderAwardCounts(counts){
 const labels={contracts:'Contracts',idvs:'IDVs',grants:'Grants',direct_payments:'Direct payments',loans:'Loans',other:'Other assistance'};
 return '<div class="detailCountGrid">'+Object.entries(labels).map(([key,label])=>
  '<div class="detailCountItem"><span>'+esc(label)+'</span><strong>'+Number(counts?.[key]||0).toLocaleString('en-US')+'</strong></div>'
 ).join('')+'</div>';
}
function renderMoneyList(rows,nameKey='name',amountKey='amount'){
 if(!rows?.length)return '<p class="detailEmpty">No matching records were returned for this filter.</p>';
 return '<div class="detailMoneyList">'+rows.map((row,i)=>
  '<div class="detailMoneyRow"><span class="detailRank">'+(i+1)+'</span><span class="detailMoneyName">'+esc(row[nameKey]||'Unknown')+'</span><strong>'+esc(formatMoney(row[amountKey]))+'</strong></div>'
 ).join('')+'</div>';
}
function renderAwardTable(rows){
 if(!rows?.length)return '<p class="detailEmpty">No matching awards were returned for this filter.</p>';
 return '<div class="detailAwardTable">'+rows.map(row=>{
  const href=row.internalId?'https://www.usaspending.gov/award/'+encodeURIComponent(row.internalId):'';
  const title='<strong>'+esc(row.recipient)+'</strong><span>'+esc(row.group+(row.awardId?' · '+row.awardId:''))+'</span>';
  const content='<div class="detailAwardMain">'+title+'<p>'+esc(row.description||'No description reported')+'</p></div><div class="detailAwardAmount">'+esc(formatMoney(row.amount))+'</div>';
  return href?'<a class="detailAwardRow" href="'+href+'" target="_blank" rel="noopener noreferrer">'+content+'</a>':'<div class="detailAwardRow">'+content+'</div>';
 }).join('')+'</div>';
}
function renderAgencyDetails(row,details,children){
 const counts=details.awardCounts||{},awards=totalAwardCount(counts);
 const childHtml=children.length?'<section class="agencySubtierSection detailSection"><h3>Active sub-agencies</h3><div class="agencySubtierList">'+
  children.map(x=>'<div class="agencySubtierItem">'+esc(x.name)+' · '+esc(formatMoney(x.amount))+'</div>').join('')+'</div></section>':'';
 return '<div class="detailSummaryLine"><span>'+awards.toLocaleString('en-US')+' awards in this filter</span><span>'+esc(filterLabel())+'</span></div>'+
  '<section class="detailSection"><h3>Award mix</h3>'+renderAwardCounts(counts)+'</section>'+
  '<div class="detailTwoCol"><section class="detailSection"><h3>Top recipients</h3>'+renderMoneyList(details.topRecipients)+'</section>'+
  '<section class="detailSection"><h3>Where the money goes</h3>'+renderMoneyList(details.topStates,'display_name','aggregated_amount')+'</section></div>'+
  '<section class="detailSection contractorDetailSection"><h3>Private companies & contractors</h3><p class="detailSectionNote">USAspending business recipients under the selected award filter. Select Contracts above to isolate federal contractors.</p>'+renderMoneyList(details.topPrivateContractors)+'</section>'+
  '<section class="detailSection"><h3>Largest awards</h3>'+renderAwardTable(details.largestAwards)+'</section>'+
  childHtml+
  '<p class="agencySourceNote">Live source: USAspending.gov. Amounts shown here are federal award obligations for the selected period and award filter; they are not the same as cash outlays or the agency\'s total budget. Recipient, award-count, geography and award-detail sections are queried from USAspending when this panel opens.</p>';
}
function renderLocationDetails(fips,details){
 const feature=countyFeatures.find(c=>String(c.id).padStart(5,'0')===fips),st=sabbr[sel.abbr],counts=details.awardCounts||{};
 const awards=totalAwardCount(counts),name=countyName(feature)+', '+(st?.name||sel.abbr);
 return '<div class="agencyModalMetrics"><div class="agencyMetric"><span>Award obligations</span><strong>'+esc(formatMoney(countyTotals.get(fips)))+'</strong></div>'+
  '<div class="agencyMetric"><span>Awards</span><strong>'+awards.toLocaleString('en-US')+'</strong></div>'+
  '<div class="agencyMetric"><span>Period</span><strong>'+esc(fiscalYear()==='all'?'FY2024–Present':'FY'+fiscalYear())+'</strong></div></div>'+
  '<div class="detailSummaryLine"><span>'+esc(name)+'</span><span>'+esc($('awardType').selectedOptions[0]?.textContent||'All awards')+'</span></div>'+
  '<section class="detailSection"><h3>Award mix</h3>'+renderAwardCounts(counts)+'</section>'+
  '<div class="detailTwoCol"><section class="detailSection"><h3>Top awarding agencies</h3>'+renderMoneyList(details.topAgencies)+'</section>'+
  '<section class="detailSection"><h3>Top recipients</h3>'+renderMoneyList(details.topRecipients)+'</section></div>'+
  '<section class="detailSection contractorDetailSection"><h3>Private companies & contractors</h3><p class="detailSectionNote">USAspending business recipients with spending reported in this county under the selected award filter.</p>'+renderMoneyList(details.topPrivateContractors)+'</section>'+
  '<section class="detailSection"><h3>Largest awards performed here</h3>'+renderAwardTable(details.largestAwards)+'</section>'+
  '<p class="agencySourceNote">Live source: USAspending.gov · place of performance. County figures reflect where the funded work or activity is reported as taking place, which can differ from a recipient\'s headquarters or mailing address.</p>';
}
function modalLoading(){
 return '<div class="detailLoading"><span></span><p>Loading recipients, award counts, geography and award records from USAspending…</p></div>';
}
function beginModalLoad(){
 detailGeneration++;
 modalAbort?.abort();
 modalAbort=new AbortController();
 return {generation:detailGeneration,signal:modalAbort.signal};
}
async function openContractorModal(row){
 const modal=$('agencyModal'),body=$('agencyModalBody'),{generation,signal}=beginModalLoad();
 body.innerHTML='<div class="agencyModalIdentity contractorModalIdentity"><div class="agencyModalLogo contractorModalMark"><img id="contractorLogoImg" class="companyLogoImg companyLogoLarge" alt="" hidden><span id="contractorModalMono">'+esc(row.name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').slice(0,2).toUpperCase()||'CO')+'</span></div><div>'+
  '<span class="paneKicker">Private company / federal contractor</span><h2 id="agencyModalTitle">'+esc(row.name)+'</h2><p>'+esc(row.uei?'UEI '+row.uei:(row.code?'DUNS '+row.code:'USAspending business recipient'))+'</p></div></div>'+
  '<div class="agencyModalMetrics"><div class="agencyMetric"><span>Business obligations</span><strong>'+esc(formatMoney(row.amount))+'</strong></div>'+
  '<div class="agencyMetric"><span>Period</span><strong>'+esc(fiscalYear()==='all'?'FY2024–Present':'FY'+fiscalYear())+'</strong></div>'+
  '<div class="agencyMetric"><span>Recipient type</span><strong>Private business</strong></div></div>'+
  '<div id="agencyDetailData">'+modalLoading()+'</div>';
 const contractorLogoImg=$('contractorLogoImg'),contractorModalMono=$('contractorModalMono');
 if(contractorLogoImg&&window.CompanyLogos)window.CompanyLogos.attach(contractorLogoImg,row.name,contractorModalMono);
 modal.hidden=false;document.body.style.overflow='hidden';modal.querySelector('.agencyModalClose')?.focus();
 try{
  const details=await loadContractorDetails(row,signal);
  if(generation!==detailGeneration||modal.hidden)return;
  const counts=details.awardCounts||{},awardCount=totalAwardCount(counts);
  $('agencyDetailData').innerHTML=
   '<div class="detailSummaryLine"><span>'+awardCount.toLocaleString('en-US')+' awards in the selected filter</span><span>Private business recipient</span></div>'+
   '<section class="detailSection"><h3>Award mix</h3>'+renderAwardCounts(counts)+'</section>'+
   '<section class="detailSection"><h3>Federal agencies paying this company</h3>'+renderMoneyList(details.topAgencies)+'</section>'+
   '<section class="detailSection"><h3>Largest awards in selected filter</h3>'+renderAwardTable(details.largestAwards)+'</section>'+
   '<section class="detailSection contractorDetailSection"><h3>Largest contract awards</h3><p class="detailSectionNote">Contracts and IDVs only, regardless of the award-type filter above.</p>'+renderAwardTable(details.largestContractAwards)+'</section>'+
   '<p class="agencySourceNote">Live source: USAspending.gov. This recipient is included because USAspending classifies it as a business or sole proprietorship. The main totals follow the selected award filter; the final contract section is restricted to federal contracts and IDVs.</p>';
 }catch(e){
  if(e.name==='AbortError'||generation!==detailGeneration)return;
  $('agencyDetailData').innerHTML='<p class="detailError">Contractor spending data could not be loaded: '+esc(e.message)+'</p>';
 }
}
async function openAgencyModal(row){
 const modal=$('agencyModal'),body=$('agencyModalBody'),{generation,signal}=beginModalLoad();
 const children=row.type==='agency'?agencyRows.filter(x=>x.type==='subagency'&&(x.parentCode===row.code||x.parent===row.name)).slice(0,16):[];
 body.innerHTML='<div class="agencyModalIdentity"><div class="agencyModalLogo"><img id="agencyModalLogoImg" alt=""><span id="agencyModalMono" class="agencyMonogram" hidden></span></div><div>'+
  '<span class="paneKicker">'+esc(row.type==='agency'?'Department / independent agency':'Sub-agency')+'</span>'+
  '<h2 id="agencyModalTitle">'+esc(row.name)+'</h2><p>'+esc(row.parent||'Federal awarding organization')+'</p></div></div>'+
  '<div class="agencyModalMetrics"><div class="agencyMetric"><span>Award obligations</span><strong>'+esc(formatMoney(row.amount))+'</strong></div>'+
  '<div class="agencyMetric"><span>Period</span><strong>'+esc(fiscalYear()==='all'?'FY2024–Present':'FY'+fiscalYear())+'</strong></div>'+
  '<div class="agencyMetric"><span>Award filter</span><strong>'+esc($('awardType').selectedOptions[0]?.textContent||'All awards')+'</strong></div></div>'+
  '<div id="agencyDetailData">'+modalLoading()+'</div>';
 const img=$('agencyModalLogoImg'),mono=$('agencyModalMono');mono.textContent=(row.code||row.name.slice(0,3)).toUpperCase();attachLogo(img,row,mono);
 modal.hidden=false;document.body.style.overflow='hidden';modal.querySelector('.agencyModalClose')?.focus();
 try{
  const details=await loadAgencyDetails(row,signal);
  if(generation!==detailGeneration||modal.hidden)return;
  $('agencyDetailData').innerHTML=renderAgencyDetails(row,details,children);
 }catch(e){
  if(e.name==='AbortError'||generation!==detailGeneration)return;
  $('agencyDetailData').innerHTML='<p class="detailError">Detailed USAspending data could not be loaded: '+esc(e.message)+'</p>';
 }
}
async function openLocationModal(fips){
 const modal=$('agencyModal'),body=$('agencyModalBody'),{generation,signal}=beginModalLoad();
 const feature=countyFeatures.find(c=>String(c.id).padStart(5,'0')===fips),st=sabbr[sel.abbr];
 const locationName=countyName(feature);
 body.innerHTML='<div class="agencyModalIdentity locationModalIdentity"><div class="agencyModalLogo locationModalMark"><span>'+esc(sel.abbr)+'</span></div><div>'+
  '<span class="paneKicker">County place of performance</span><h2 id="agencyModalTitle">'+esc(locationName)+'</h2><p>'+esc(st?.name||sel.abbr)+' · '+esc(filterLabel())+'</p></div></div>'+
  '<div id="agencyDetailData">'+modalLoading()+'</div>';
 modal.hidden=false;document.body.style.overflow='hidden';modal.querySelector('.agencyModalClose')?.focus();
 try{
  const details=await loadLocationDetails(fips,signal);
  if(generation!==detailGeneration||modal.hidden)return;
  $('agencyDetailData').innerHTML=renderLocationDetails(fips,details);
 }catch(e){
  if(e.name==='AbortError'||generation!==detailGeneration)return;
  $('agencyDetailData').innerHTML='<p class="detailError">Detailed county spending data could not be loaded: '+esc(e.message)+'</p>';
 }
}
function closeAgencyModal(){
 detailGeneration++;
 modalAbort?.abort();
 modalAbort=null;
 $('agencyModal').hidden=true;document.body.style.overflow='';
}

async function refreshAll(){
 const generation=++loadGeneration;
 refreshController?.abort();
 const controller=new AbortController();refreshController=controller;
 stateTotals=new Map();countyTotals=new Map();agencyRows=[];
 if(contractorCacheKey!==filterKey()){contractorRows=[];contractorCacheKey='';}
 renderSelection();
 $('federalMapStatus').textContent='Loading '+filterLabel()+'…';
 if(agencyFilter==='contractors')$('agencyDirectory').innerHTML='<div class="agencyLoading">Loading private companies and federal contractors…</div>';
 else $('agencyDirectory').innerHTML='<div class="agencyLoading">Loading federal agencies…</div>';
 try{
  const tasks=[loadStateTotals(controller.signal),loadAgencies(controller.signal)];
  if(agencyFilter==='contractors')tasks.push(loadPrivateContractors(controller.signal));
  if(sel.abbr)tasks.push(loadCountyTotals(sel.abbr,controller.signal));
  await Promise.all(tasks);
  if(generation!==loadGeneration)return;
  $('federalMapStatus').textContent=filterLabel();
  renderDirectory();
  sel.abbr?renderState():renderUS();
 }catch(e){
  if(generation!==loadGeneration)return;
  $('federalMapStatus').textContent='Federal spending data unavailable: '+e.message;
  if(!agencyRows.length)$('agencyDirectory').innerHTML='<div class="agencyEmpty">Federal agency data could not be loaded.</div>';
  sel.abbr?renderState():renderUS();
 }
}

function bind(){
 $('federalBackBtn').addEventListener('click',resetMap);
 $('fiscalYear').addEventListener('change',()=>{contractorRows=[];contractorCacheKey='';refreshAll();});
 $('awardType').addEventListener('change',refreshAll);
 $('agencySearch').addEventListener('input',renderDirectory);
 for(const btn of document.querySelectorAll('[data-agency-filter]'))btn.addEventListener('click',async()=>{
  agencyFilter=btn.dataset.agencyFilter;
  document.querySelectorAll('[data-agency-filter]').forEach(x=>x.classList.toggle('active',x===btn));
  if(agencyFilter==='contractors'&&(!contractorRows.length||contractorCacheKey!==filterKey())){
   $('agencyDirectoryTitle').textContent='Private Companies & Contractors';
   $('agencyDirectory').innerHTML='<div class="agencyLoading">Loading private companies and federal contractors…</div>';
   const key=filterKey();
   try{await loadPrivateContractors();}catch(e){
    if(agencyFilter==='contractors'&&filterKey()===key)$('agencyDirectory').innerHTML='<div class="agencyEmpty">Contractor data unavailable: '+esc(e.message)+'</div>';return;
   }
  }
  renderDirectory();
 });
 document.querySelectorAll('[data-close-modal]').forEach(x=>x.addEventListener('click',closeAgencyModal));
 addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('agencyModal').hidden)closeAgencyModal();});
 let timer;addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>{sel.abbr?renderState():renderUS();},90);});
}
function init(){
 try{initGeo();bind();renderUS();refreshAll();}
 catch(e){$('federalMapStatus').textContent='Federal Spending could not initialize: '+e.message;}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();

window.POLITICS_FEDERAL_SPENDING={MIN_FISCAL_YEAR,FEDERAL_STATE_PALETTE,PRIVATE_CONTRACT_AWARD_CODES,logoCandidates};
})();
