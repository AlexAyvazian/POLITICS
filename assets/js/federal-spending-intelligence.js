/* POLITICS Federal Spending Intelligence — Treasury, USAspending, and SAM.gov. */
(function(){
'use strict';

const USA='https://api.usaspending.gov/api/v2/search/';
const TREASURY_MTS_URL='https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/mts/mts_table_1';
const GATEWAY='https://crimson-mud-d254.alxayvazian.workers.dev';
const AWARD_CODES={
 all:["02","03","04","05","06","07","08","09","10","11","-1","F001","F002","F003","F004","F005","F006","F007","F008","F009","F010","A","B","C","D","IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"],
 contracts:["A","B","C","D","IDV_A","IDV_B","IDV_B_A","IDV_B_B","IDV_B_C","IDV_C","IDV_D","IDV_E"],
 grants:["02","03","04","05","F001","F002"],
 direct_payments:["06","10","F006","F007"],
 loans:["07","08","F003","F004"],
 other:["09","11","-1","F005","F008","F009","F010"]
};
const PRIVATE_CONTRACT_AWARD_CODES=AWARD_CODES.contracts;
const RECIPIENT_TYPES=Object.freeze({
 business:'Businesses',
 nonprofit:'Nonprofits',
 higher_education:'Higher education',
 regional_and_state_government:'State governments',
 local_government:'Local governments',
 indian_native_american_tribal_government:'Tribal governments',
 authorities_and_commissions:'Authorities & commissions',
 hospital:'Hospitals',
 individuals:'Individuals'
});
const COMPETITION_GROUPS=[
 {label:'Competitive',codes:['A','D','E','F','CDO']},
 {label:'Noncompetitive',codes:['C','G','NDO']},
 {label:'Not available for competition',codes:['B']}
];
const $=id=>document.getElementById(id);
let loaded={overview:false,buying:false,procurement:false,recipients:false,sam:false};
let recipientPage=1,recipientRows=[],lastRecipientQuery='';

function esc(v){return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');}
function money(v){
 const n=Number(v);if(!Number.isFinite(n))return '—';
 const a=Math.abs(n),s=n<0?'-':'';
 if(a>=1e12)return s+'$'+(a/1e12).toFixed(a>=1e13?1:2)+'T';
 if(a>=1e9)return s+'$'+(a/1e9).toFixed(a>=1e10?1:2)+'B';
 if(a>=1e6)return s+'$'+(a/1e6).toFixed(a>=1e7?1:2)+'M';
 if(a>=1e3)return s+'$'+(a/1e3).toFixed(1)+'K';
 return s+'$'+Math.round(a).toLocaleString('en-US');
}
function fy(){return $('fiscalYear')?.value||'all';}
function awardType(){return $('awardType')?.value||'all';}
function period(){
 const today=new Date().toISOString().slice(0,10),v=fy();
 if(v==='all')return {start_date:'2023-10-01',end_date:today};
 const n=Number(v),end=n+'-09-30';
 return {start_date:(n-1)+'-10-01',end_date:end<today?end:today};
}
async function post(path,body){
 const r=await fetch(USA+path,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
 if(!r.ok)throw Error('USAspending '+r.status);
 return r.json();
}
function filters(extra={},codes=null){
 return {...extra,time_period:[period()],award_type_codes:codes||AWARD_CODES[awardType()]||AWARD_CODES.all};
}
function barRows(root,rows){
 if(!root)return;
 if(!rows?.length){root.innerHTML='<p class="detailEmpty">No matching data returned.</p>';return;}
 const max=Math.max(...rows.map(x=>Math.abs(Number(x.amount)||0)),1);
 root.innerHTML=rows.map(x=>'<div class="intelBarRow"><div class="intelBarLabel"><span>'+esc(x.label)+'</span><strong>'+money(x.amount)+'</strong></div><div class="intelBarTrack"><i style="width:'+Math.max(1,Math.abs(Number(x.amount)||0)/max*100).toFixed(1)+'%"></i></div>'+(x.meta?'<small>'+esc(x.meta)+'</small>':'')+'</div>').join('');
}
function currentFiscalYear(){
 const d=new Date(),y=d.getUTCFullYear(),m=d.getUTCMonth()+1;
 return m>=10?y+1:y;
}
async function treasuryReport(reportDate){
 const u=new URL(TREASURY_MTS_URL);
 if(reportDate)u.searchParams.set('filter','record_date:eq:'+reportDate);
 else u.searchParams.set('sort','-record_date');
 u.searchParams.set('page[size]','100');
 const r=await fetch(u,{headers:{Accept:'application/json'}});
 if(!r.ok)throw Error('Treasury Fiscal Data '+r.status);
 const j=await r.json(),rows=j.data||[];
 if(!reportDate&&rows.length){
  const latest=rows[0].record_date;
  return rows.filter(x=>x.record_date===latest);
 }
 return rows;
}
async function treasuryOutlayForFY(year){
 const cur=currentFiscalYear();
 const rows=await treasuryReport(year<cur?year+'-09-30':null);
 const header=rows.find(x=>x.classification_desc==='FY '+year);
 const ytd=header&&rows.find(x=>x.parent_id===header.classification_id&&x.classification_desc==='Year-to-Date');
 const amount=Number(ytd?.current_month_gross_outly_amt);
 if(!Number.isFinite(amount))throw Error('Treasury FY'+year+' outlay row unavailable');
 return {year,amount,date:ytd.record_date};
}
async function loadTreasuryOutlays(){
 const v=fy();
 if(v!=='all')return treasuryOutlayForFY(Number(v));
 const cur=currentFiscalYear(),years=[];
 for(let y=2024;y<=cur;y++)years.push(y);
 const parts=await Promise.all(years.map(treasuryOutlayForFY));
 return {year:'2024–'+cur,amount:parts.reduce((s,x)=>s+x.amount,0),date:parts.at(-1)?.date,parts};
}
async function loadOverview(){
 const status=$('nationalOverviewStatus');if(status)status.textContent='Loading Treasury and USAspending totals…';
 try{
  const [treasury,overTime,counts]=await Promise.all([
   loadTreasuryOutlays(),
   post('spending_over_time/',{group:'fiscal_year',filters:filters(),spending_level:'transactions'}),
   post('spending_by_award_count/',{filters:filters(),spending_level:'awards'})
  ]);
  const rows=overTime.results||[];
  const obligations=rows.reduce((s,x)=>s+(Number(x.aggregated_amount)||0),0);
  const outlayValues=rows.map(x=>x.total_outlays).filter(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v)));
  const outlays=outlayValues.reduce((s,v)=>s+Number(v),0);
  const countObj=counts.results||{};
  const count=['contracts','idvs','grants','direct_payments','loans','other'].reduce((s,k)=>s+(Number(countObj[k])||0),0);
  $('nationalTreasuryOutlays').textContent=money(treasury.amount);
  $('nationalTreasuryOutlaysNote').textContent='Treasury Monthly Treasury Statement · through '+(treasury.date||'latest report');
  $('nationalAwardObligations').textContent=money(obligations);
  $('nationalAwardOutlays').textContent=outlayValues.length?money(outlays):'Unavailable';
  $('nationalAwardCount').textContent=count.toLocaleString('en-US');
  const mix=[
   ['Contracts',rows.reduce((s,x)=>s+(Number(x.Contract_Obligations)||0),0)],
   ['IDVs',rows.reduce((s,x)=>s+(Number(x.Idv_Obligations)||0),0)],
   ['Grants',rows.reduce((s,x)=>s+(Number(x.Grant_Obligations)||0),0)],
   ['Direct payments',rows.reduce((s,x)=>s+(Number(x.Direct_Obligations)||0),0)],
   ['Loans',rows.reduce((s,x)=>s+(Number(x.Loan_Obligations)||0),0)],
   ['Other assistance',rows.reduce((s,x)=>s+(Number(x.Other_Obligations)||0),0)]
  ].map(([label,amount])=>({label,amount})).filter(x=>x.amount);
  barRows($('nationalAwardMix'),mix);
  if(status)status.textContent='Treasury outlays and USAspending award data are separate measures. Filters above apply to award data; Treasury follows the selected fiscal period.';
  loaded.overview=true;
 }catch(e){if(status)status.textContent='Overview data unavailable: '+e.message;}
}
async function category(path){
 const j=await post(path,{filters:filters({},PRIVATE_CONTRACT_AWARD_CODES),limit:15,page:1,spending_level:'transactions'});
 return (j.results||[]).map(x=>({label:(x.name||x.code||'Unknown')+(x.code?' · '+x.code:''),amount:Number(x.amount)||0})).filter(x=>x.amount);
}
async function loadBuying(){
 try{
  const [naics,psc]=await Promise.all([category('spending_by_category/naics/'),category('spending_by_category/psc/')]);
  barRows($('naicsSpending'),naics);barRows($('pscSpending'),psc);loaded.buying=true;
 }catch(e){$('naicsSpending').innerHTML=$('pscSpending').innerHTML='<p class="detailError">'+esc(e.message)+'</p>';}
}
async function competitionAmount(group){
 const j=await post('spending_over_time/',{group:'fiscal_year',filters:filters({extent_competed_type_codes:group.codes},PRIVATE_CONTRACT_AWARD_CODES),spending_level:'transactions'});
 return {label:group.label,amount:(j.results||[]).reduce((s,x)=>s+(Number(x.aggregated_amount)||0),0)};
}
async function loadProcurement(){
 try{
  const rows=await Promise.all(COMPETITION_GROUPS.map(competitionAmount));
  barRows($('competitionSpending'),rows);
  const total=rows.reduce((s,x)=>s+x.amount,0),competitive=rows[0]?.amount||0,non=rows[1]?.amount||0;
  $('procurementSummary').innerHTML='<strong>'+((competitive/total)*100||0).toFixed(1)+'%</strong> of classified contract obligations are in the competitive grouping.<br><strong>'+((non/total)*100||0).toFixed(1)+'%</strong> are in the noncompetitive grouping.<br><small>Competitive includes full/open, competed under SAP, follow-on competed actions and competitive delivery orders. Noncompetitive includes not-competed actions and noncompetitive delivery orders.</small>';
  loaded.procurement=true;
 }catch(e){$('procurementSummary').textContent='Procurement data unavailable: '+e.message;}
}
function recipientQueryKey(){return [fy(),awardType(),$('recipientType')?.value||'',($('recipientDirectorySearch')?.value||'').trim()].join('|');}
async function loadRecipientDirectory(reset=true){
 if(reset){recipientPage=1;recipientRows=[];}
 const type=$('recipientType')?.value||'',q=($('recipientDirectorySearch')?.value||'').trim();
 const f=filters();
 if(type)f.recipient_type_names=[type];
 if(q)f.recipient_search_text=[q];
 const j=await post('spending_by_category/recipient/',{filters:f,limit:50,page:recipientPage,spending_level:'transactions'});
 const rows=(j.results||[]).filter(x=>x?.name&&String(x.name).toUpperCase()!=='MULTIPLE RECIPIENTS');
 recipientRows.push(...rows);lastRecipientQuery=recipientQueryKey();
 const root=$('recipientDirectoryResults');
 root.innerHTML=recipientRows.map(x=>{
  const id=x.recipient_id||'',href=id?'https://www.usaspending.gov/recipient/'+encodeURIComponent(id)+'/latest':'';
  const body='<span><strong>'+esc(x.name)+'</strong><small>'+(x.uei?'UEI '+esc(x.uei):(x.code?'DUNS '+esc(x.code):'Recipient'))+'</small></span><b>'+money(x.amount)+'</b>';
  return href?'<a class="recipientDirectoryRow" href="'+href+'" target="_blank" rel="noopener noreferrer">'+body+'</a>':'<div class="recipientDirectoryRow">'+body+'</div>';
 }).join('')||'<p class="detailEmpty">No matching recipients.</p>';
 $('recipientDirectoryMore').hidden=!j.page_metadata?.hasNext;
 loaded.recipients=true;
}
async function loadSamOpportunities(){
 const q=($('samSearch')?.value||'').trim(),root=$('samOpportunityResults');
 root.innerHTML='<p class="intelStatus">Searching SAM.gov…</p>';
 try{
  const u=new URL(GATEWAY+'/api/sam-opportunities');if(q)u.searchParams.set('q',q);u.searchParams.set('limit','25');
  const r=await fetch(u,{headers:{Accept:'application/json'}});const j=await r.json();
  if(!r.ok)throw Error(j.error||'SAM.gov search unavailable');
  root.innerHTML=(j.data||[]).map(x=>'<a class="samOpportunityRow" href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer"><div><strong>'+esc(x.title)+'</strong><span>'+esc(x.organization||'Federal procurement')+(x.solicitationNumber?' · '+esc(x.solicitationNumber):'')+'</span><small>'+(x.modifiedDate?'Updated '+esc(x.modifiedDate.slice(0,10)):'')+(x.responseDate?' · Response '+esc(x.responseDate.slice(0,10)):'')+'</small></div><b>View →</b></a>').join('')||'<p class="detailEmpty">No active SAM.gov opportunities matched.</p>';
  loaded.sam=true;
 }catch(e){root.innerHTML='<p class="detailError">'+esc(e.message)+'</p>';}
}
async function loadTab(name){
 if(name==='overview')return loadOverview();
 if(name==='buying')return loadBuying();
 if(name==='procurement')return loadProcurement();
 if(name==='recipients')return loadRecipientDirectory(true);
 if(name==='sam')return loadSamOpportunities();
}
function activateTab(name){
 document.querySelectorAll('[data-intel-tab]').forEach(b=>b.classList.toggle('active',b.dataset.intelTab===name));
 document.querySelectorAll('[data-intel-panel]').forEach(p=>{const on=p.dataset.intelPanel===name;p.hidden=!on;p.classList.toggle('active',on);});
 if(!loaded[name])loadTab(name);
}
function invalidate(){
 loaded={overview:false,buying:false,procurement:false,recipients:false,sam:loaded.sam};
 recipientRows=[];recipientPage=1;
 const active=document.querySelector('[data-intel-tab].active')?.dataset.intelTab||'overview';
 loadTab(active);
}
function bind(){
 document.querySelectorAll('[data-intel-tab]').forEach(b=>b.addEventListener('click',()=>activateTab(b.dataset.intelTab)));
 $('fiscalYear')?.addEventListener('change',invalidate);
 $('awardType')?.addEventListener('change',invalidate);
 $('recipientDirectorySubmit')?.addEventListener('click',()=>loadRecipientDirectory(true));
 $('recipientDirectorySearch')?.addEventListener('keydown',e=>{if(e.key==='Enter')loadRecipientDirectory(true);});
 $('recipientType')?.addEventListener('change',()=>loadRecipientDirectory(true));
 $('recipientDirectoryMore')?.addEventListener('click',()=>{recipientPage++;loadRecipientDirectory(false);});
 $('samSearchSubmit')?.addEventListener('click',loadSamOpportunities);
 $('samSearch')?.addEventListener('keydown',e=>{if(e.key==='Enter')loadSamOpportunities();});
}
function init(){bind();activateTab('overview');}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.POLITICS_FEDERAL_INTELLIGENCE={TREASURY_MTS_URL,RECIPIENT_TYPES,PRIVATE_CONTRACT_AWARD_CODES,loadRecipientDirectory,loadSamOpportunities};
})();
