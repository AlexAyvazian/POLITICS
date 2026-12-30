import {matchesClientSearch} from './lobbying-search.js';
import {normalizeLdaFilings,matchClientFilings} from './lobbying-detail.js?v=20261230integrity';

const CATEGORY_LABELS={
  'foreign-governments':'Foreign Governments',
  'corporations':'Corporations',
  'state-local-governments':'U.S. State & Local Governments',
  'special-interest-groups':'Special Interest Groups'
};
const GATEWAY='https://crimson-mud-d254.alxayvazian.workers.dev';

const intro=document.querySelector('.lobbyingIntro');
const grid=document.querySelector('.lobbyingChoiceGrid');
const panel=document.getElementById('lobbyingDataPanel');
const title=document.getElementById('lobbyingDataTitle');
const meta=document.getElementById('lobbyingDataMeta');
const search=document.getElementById('lobbyingClientSearch');
const list=document.getElementById('lobbyingClientList');
const back=document.getElementById('lobbyingBack');
const more=document.getElementById('lobbyingMore');
const modal=document.getElementById('lobbyingClientModal');
const modalBackdrop=document.getElementById('lobbyingModalBackdrop');
const modalPanel=document.getElementById('lobbyingModalPanel');
const modalClose=document.getElementById('lobbyingModalClose');
const modalTitle=document.getElementById('lobbyingModalTitle');
const modalMeta=document.getElementById('lobbyingModalMeta');
const modalBody=document.getElementById('lobbyingModalBody');

let data=null,dataJob=null;
let activeCategory=null;
let visibleRows=[],resultLimit=60;
let modalAbort=null;
let modalRequest=0;
let lastFocus=null;

const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const money=value=>Number.isFinite(Number(value))?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(value)):'';
const date=value=>{
 const d=new Date(value);
 return Number.isNaN(d.getTime())?String(value||''):d.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'});
};

async function loadData(){
 if(data)return data;
 if(!dataJob)dataJob=fetch('assets/data/lobbying-influence/2026.json',{cache:'no-cache',signal:AbortSignal.timeout(30000)}).then(async response=>{
  if(!response.ok)throw new Error('Lobbying data unavailable');
  data=await response.json();return data;
 }).catch(error=>{dataJob=null;throw error;});
 return dataJob;
}

function render(){
 const bucket=data?.categories?.[activeCategory];
 if(!bucket)return;
 const q=(search.value||'').trim();
 visibleRows=(bucket.clients||[]).filter(row=>matchesClientSearch(row,q));
 meta.textContent=`${bucket.clientCount.toLocaleString()} clients · ${bucket.filingCount.toLocaleString()} disclosure records · ${data.year} · Showing ${Math.min(resultLimit,visibleRows.length).toLocaleString()} of ${visibleRows.length.toLocaleString()} matches`;
 more.hidden=visibleRows.length<=resultLimit;
 if(!visibleRows.length){
  list.innerHTML='<p class="lobbyingEmpty">No matching clients.</p>';
  return;
 }
 list.innerHTML=visibleRows.slice(0,resultLimit).map((row,index)=>{
  const place=[row.state,row.country].filter(Boolean).join(' · ');
  const issues=(row.issues||[]).slice(0,5);
  const registrants=(row.registrants||[]).slice(0,3);
  const companyLogo=activeCategory==='corporations'?'<img class="companyLogoImg companyLogoInline lobbyingCompanyLogo" data-company-logo="'+esc(row.name)+'" alt="" hidden>':'';
  return `<article class="lobbyingClient" role="button" tabindex="0" aria-haspopup="dialog" data-client-index="${index}">
    <div class="lobbyingClientHead"><div class="companyLogoNameLine">${companyLogo}<div><h3>${esc(row.name)}</h3>${place?`<p>${esc(place)}</p>`:''}</div></div><strong>${Number(row.filingCount||0).toLocaleString()} records</strong></div>
    ${row.description?`<p class="lobbyingClientDescription">${esc(row.description)}</p>`:''}
    ${issues.length?`<div class="lobbyingTags">${issues.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`:''}
    ${registrants.length?`<p class="lobbyingClientRegistrant">Registrant${registrants.length>1?'s':''}: ${registrants.map(esc).join(' · ')}</p>`:''}
    <div class="lobbyingClientOpenHint">Open filing details <span aria-hidden="true">↗</span></div>
   </article>`;
 }).join('');
 if(activeCategory==='corporations'&&window.CompanyLogos){
  list.querySelectorAll('img[data-company-logo]').forEach(img=>window.CompanyLogos.attach(img,img.dataset.companyLogo));
 }
}

function renderLobbyists(lobbyists){
 if(!lobbyists.length)return '<p class="lobbyingModalMuted">No individual lobbyists were listed for this issue area.</p>';
 return '<div class="lobbyingLobbyistList">'+lobbyists.map(person=>`
  <div class="lobbyingLobbyist">
   <div class="lobbyingLobbyistName"><strong>${esc(person.name)}</strong>${person.isNew?'<span>NEW</span>':''}</div>
   ${person.coveredPosition?`<p><b>Disclosed former government position:</b> ${esc(person.coveredPosition)}</p>`:''}
  </div>`).join('')+'</div>';
}

function renderActivities(activities){
 if(!activities.length)return '<p class="lobbyingModalMuted">This filing did not return itemized lobbying activity.</p>';
 return '<div class="lobbyingActivityList">'+activities.map((activity,index)=>`
  <section class="lobbyingActivity">
   <div class="lobbyingActivityHead">
    <span>ISSUE ${index+1}</span>
    <strong>${esc(activity.issueName||activity.issueCode||'Lobbying issue')}</strong>
    ${activity.issueCode?`<em>${esc(activity.issueCode)}</em>`:''}
   </div>
   ${activity.description?`<div class="lobbyingActivityBlock"><h5>Specific lobbying issues</h5><p class="lobbyingIssueText">${esc(activity.description)}</p></div>`:''}
   ${activity.governmentEntities.length?`<div class="lobbyingActivityBlock"><h5>Houses of Congress / federal agencies contacted</h5><div class="lobbyingEntityTags">${activity.governmentEntities.map(x=>`<span>${esc(x)}</span>`).join('')}</div></div>`:''}
   <div class="lobbyingActivityBlock"><h5>Individuals who acted as lobbyists in this issue area</h5>${renderLobbyists(activity.lobbyists)}</div>
   ${activity.foreignEntityIssues?`<div class="lobbyingActivityBlock"><h5>Foreign entity interest disclosed for this issue</h5><p>${esc(activity.foreignEntityIssues)}</p></div>`:''}
  </section>`).join('')+'</div>';
}

function renderRelatedEntities(filing){
 const groups=[];
 if(filing.foreignEntities.length)groups.push('<section class="lobbyingRelated"><h4>Foreign entities disclosed</h4><p>'+filing.foreignEntities.map(x=>esc(x.name)+(x.country?' · '+esc(x.country):'')).join('<br>')+'</p></section>');
 if(filing.affiliatedOrganizations.length)groups.push('<section class="lobbyingRelated"><h4>Affiliated organizations disclosed</h4><p>'+filing.affiliatedOrganizations.map(x=>esc(x.name)+(x.country?' · '+esc(x.country):'')).join('<br>')+'</p></section>');
 return groups.join('');
}

function renderFilings(filings,row){
 if(!filings.length){
  modalBody.innerHTML='<div class="lobbyingModalError">No detailed 2026 filing records were returned for this exact client name and country. The summary index still reports '+Number(row.filingCount||0).toLocaleString()+' disclosure records.</div>';
  return;
 }
 modalBody.innerHTML=filings.map((filing,index)=>{
  const amount=filing.amount!==null?money(filing.amount):'Not reported as a dollar amount';
  const amountLabel=filing.amountType==='income'?'Reported lobbying income':filing.amountType==='expenses'?'Reported lobbying expenses':'Reported lobbying amount';
  const link=/^https:\/\/lda\.gov\/filings\/public\/filing\//.test(filing.documentUrl)?
   `<a class="lobbyingOfficialLink" href="${esc(filing.documentUrl)}" target="_blank" rel="noopener noreferrer">Open official LDA filing ↗</a>`:'';
  return `<article class="lobbyingFiling">
   <header class="lobbyingFilingHead">
    <div><span>FILING ${index+1}</span><h3>${esc(filing.filingPeriod||filing.filingType)}</h3><p>${esc(filing.filingType)}${filing.filedAt?' · Filed '+esc(date(filing.filedAt)):''}</p></div>
    <div class="lobbyingAmount"><span>${esc(amountLabel)}</span><strong>${esc(amount)}</strong></div>
   </header>
   <div class="lobbyingFilingIdentity"><span><b>Client:</b> ${esc(filing.client||row.name)}</span><span><b>Registrant:</b> ${esc(filing.registrant||'Not reported')}</span></div>
   ${renderActivities(filing.activities)}
   ${renderRelatedEntities(filing)}
   ${link}
  </article>`;
 }).join('');
}

async function openClientModal(row,trigger){
 lastFocus=trigger||document.activeElement;
 modal.hidden=false;
 document.body.classList.add('lobbyingModalOpen');
 modalTitle.textContent=row.name;
 modalMeta.textContent=`${Number(row.filingCount||0).toLocaleString()} indexed 2026 disclosure record${Number(row.filingCount||0)===1?'':'s'} · loading official filing details…`;
 modalBody.innerHTML='<div class="lobbyingModalLoading">Loading official LDA filing details…</div>';
 modalPanel.scrollTop=0;
 modalClose.focus();

 modalAbort?.abort();modalAbort=new AbortController();
 const signal=modalAbort.signal,requestId=++modalRequest;
 try{
  const candidates=[];let hasMore=false;
  for(let page=1;page<=5;page++){
   if(signal.aborted||requestId!==modalRequest)return;
   const params=new URLSearchParams({mode:'client',q:row.name,year:String(data?.year||2026),limit:'100',page:String(page)});
   const response=await fetch(GATEWAY+'/api/lda?'+params.toString(),{headers:{Accept:'application/json'},credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const payload=await response.json();
   candidates.push(...normalizeLdaFilings(payload));
   hasMore=Boolean((payload?.data||payload)?.next);
   if(!hasMore)break;
  }
  if(requestId!==modalRequest)return;
  const filings=matchClientFilings(candidates,row);
  modalMeta.textContent=filings.length.toLocaleString()+' exact client-and-country '+(data?.year||2026)+' filing'+(filings.length===1?'':'s')+
   ' returned · source: Lobbying Disclosure Act database'+(hasMore?' · Additional pages exist; results are partial.':'');
  renderFilings(filings,row);
  if(hasMore){
   const note=document.createElement('p');note.className='lobbyingModalMuted';note.textContent='This lookup checked up to five pages. Use the official LDA filing search to inspect any additional records.';
   modalBody.append(note);
  }
 }catch(error){
  if(requestId!==modalRequest)return;
  modalMeta.textContent='Official filing detail could not be loaded';
  modalBody.innerHTML='<div class="lobbyingModalError">The official LDA detail request failed. The client remains in the saved index, but the itemized filing data could not be retrieved right now.</div>';
 }
}

function closeClientModal(){
 modalRequest++;modalAbort?.abort();modalAbort=null;
 modal.hidden=true;
 document.body.classList.remove('lobbyingModalOpen');
 modalBody.innerHTML='';
 if(lastFocus&&typeof lastFocus.focus==='function')lastFocus.focus();
 lastFocus=null;
}

async function openCategory(category){
 if(!CATEGORY_LABELS[category])return;
 activeCategory=category;
 location.hash=category;
 intro.hidden=true;
 grid.hidden=true;
 panel.hidden=false;
 title.textContent=CATEGORY_LABELS[category];
 meta.textContent='Loading 2026 LDA client index…';
 list.innerHTML='';
 search.value='';resultLimit=60;more.hidden=true;
 try{
  await loadData();
  if(activeCategory!==category)return;
  if(!data.retrievedAt){
   meta.textContent='The first LDA index refresh is still being generated.';
   list.innerHTML='<p class="lobbyingEmpty">Data refresh pending.</p>';
   return;
  }
  render();
 }catch{
  if(activeCategory!==category)return;
  meta.textContent='Lobbying data could not be loaded.';
  list.innerHTML='<p class="lobbyingEmpty">Try again after the next data refresh.</p>';
 }
}

function closeCategory(){
 activeCategory=null;
 history.replaceState(null,'',location.pathname);
 panel.hidden=true;
 intro.hidden=false;
 grid.hidden=false;
 search.value='';
 closeClientModal();
}

document.querySelectorAll('[data-lobbying-category]').forEach(link=>{
 link.addEventListener('click',event=>{
  event.preventDefault();
  openCategory(link.dataset.lobbyingCategory);
 });
});
list.addEventListener('click',event=>{
 const card=event.target.closest('.lobbyingClient[role="button"]');
 if(!card||!list.contains(card))return;
 const row=visibleRows[Number(card.dataset.clientIndex)];
 if(row)openClientModal(row,card);
});
list.addEventListener('keydown',event=>{
 if(event.key!=='Enter'&&event.key!==' ')return;
 const card=event.target.closest('.lobbyingClient[role="button"]');
 if(!card||!list.contains(card))return;
 event.preventDefault();
 const row=visibleRows[Number(card.dataset.clientIndex)];
 if(row)openClientModal(row,card);
});
modalClose.addEventListener('click',closeClientModal);
modalBackdrop.addEventListener('click',closeClientModal);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!modal.hidden)closeClientModal();});
search.addEventListener('input',()=>{resultLimit=60;render();});
more.addEventListener('click',()=>{resultLimit+=60;render();});
back.addEventListener('click',closeCategory);
const initial=location.hash.slice(1);
if(CATEGORY_LABELS[initial])openCategory(initial);
