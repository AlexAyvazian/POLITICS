import {matchesClientSearch,displayText} from './lobbying-search.js?v=20270102details';
import {normalizeLdaFilings,matchClientFilings,clientQuery} from './lobbying-detail.js?v=20270102lda';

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

const lda=window.POLITICS_LDA;
const yearSelect=document.getElementById('lobbyingYear');
// The prior year's fourth quarter is filed in January. Start with the
// populated directory during Q1 unless a link requests a specific year.
const preferred=Number(new URLSearchParams(location.search).get('year'));
lda.years(yearSelect,2026,preferred||Math.max(2026,lda.current-(new Date().getUTCMonth()<3?1:0)));
let data=null,categoryRequest=0;
let activeCategory=null;
let visibleRows=[],resultLimit=60;
let modalAbort=null;
let modalRequest=0;
let lastFocus=null;

const esc=value=>displayText(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const money=value=>Number.isFinite(Number(value))?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(value)):'';
const date=value=>{
 const d=new Date(value);
 return Number.isNaN(d.getTime())?String(value||''):d.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'});
};

function render(){
 const bucket=data?.categories?.[activeCategory];
 if(!bucket)return;
 if(!bucket.clients.length){
  meta.textContent=data.year+' · LDA.gov index as of '+date(data.retrievedAt);
  list.innerHTML='<p class="lobbyingEmpty">'+(!data.totalFilings
   ?'No '+data.year+' reports were in the latest index yet. Late reports for '+(data.year-1)+' appear under that filing year.'
   :'No '+data.year+' filings were indexed in this category yet.')+'</p>';
  return;
 }
 const q=(search.value||'').trim();
 visibleRows=(bucket.clients||[]).filter(row=>matchesClientSearch(row,q));
 meta.textContent=`${bucket.clientCount.toLocaleString()} clients · ${bucket.filingCount.toLocaleString()} disclosure records · Updated ${date(data.retrievedAt)} · Showing ${Math.min(resultLimit,visibleRows.length).toLocaleString()} of ${visibleRows.length.toLocaleString()} matches`;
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
  modalBody.innerHTML='<div class="lobbyingModalError">No detailed '+data.year+' filing records were returned for this exact client name and country. The summary index still reports '+Number(row.filingCount||0).toLocaleString()+' disclosure records.</div>';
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
 const snapshot=data,year=data.year;
 document.getElementById('lobbyingModalYear').textContent=String(year);
 modalTitle.textContent=displayText(row.name);
 modalMeta.textContent=`${Number(row.filingCount||0).toLocaleString()} indexed ${year} disclosure record${Number(row.filingCount||0)===1?'':'s'} · loading official filing details…`;
 modalBody.innerHTML='<div class="lobbyingModalLoading">Loading official LDA filing details…</div>';
 modalPanel.scrollTop=0;
 modalClose.focus();

 modalAbort?.abort();modalAbort=new AbortController();
 const signal=modalAbort.signal,requestId=++modalRequest;
 const saved=Number.isInteger(snapshot.detailParts);
 const q=clientQuery(row.name),matches=new Map();
 let page=1,checked=0,hasMore=false;
 const current=()=>requestId===modalRequest&&!signal.aborted;
 function collect(rows){
  for(const filing of matchClientFilings(normalizeLdaFilings({results:rows}),row)){
   matches.set(filing.filingUuid,filing);
  }
 }
 function display(failed=false){
  if(!current())return;
  const filings=[...matches.values()];
  const short=filings.length<row.filingCount;
  modalMeta.textContent=filings.length.toLocaleString()+' exact client-and-country '+year+' filing'+(filings.length===1?'':'s')+
   ' returned · source: Lobbying Disclosure Act database'+(saved?' · Saved '+date(snapshot.retrievedAt):'')+
   (short?' · Fewer than the '+row.filingCount+' indexed records. Results are partial.':'');
  if(filings.length||!failed)renderFilings(filings,row);
  else modalBody.replaceChildren();
  if(failed){
   const note=document.createElement('p');note.className='lobbyingModalError';
   note.textContent=filings.length?'The next page could not be verified. Showing the filings retrieved so far.':'Official filing detail could not be loaded. The saved index is still available.';
   modalBody.prepend(note);
  }
  if((hasMore||failed)&&page<=5000){
   const button=document.createElement('button');
   button.type='button';button.className='lobbyingMore';
   button.textContent=failed?'Retry filing lookup':'Check more filings for this client';
   button.addEventListener('click',()=>{button.disabled=true;loadBatch();},{once:true});
   modalBody.prepend(button);
  }
 }
 async function loadBatch(){
  if(!current())return;
  try{
   if(saved){
    for await(const rows of lda.parts(snapshot,signal,row.detailBlocks))collect(rows);
   }else{
    if(!q)throw Error('No supported client query');
    // A client name fragment may return hundreds of other entities. Bound
    // automatic work, but allow the reader to continue from the last page.
    const end=Math.min(page+5,5000);
    while(page<=end&&current()){
     const params=new URLSearchParams({mode:'client',q,year:String(year),limit:'25',page:String(page)});
     const response=await fetch(GATEWAY+'/api/lda?'+params.toString(),{headers:{Accept:'application/json'},credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
     if(!response.ok)throw Error('HTTP '+response.status);
     const payload=(await response.json())?.data;
     if(!current())return;
     const rows=payload?.results;
     if(!Array.isArray(rows)||!Number.isInteger(payload.count)||payload.count<rows.length||
        rows.some(r=>Number(r?.filing_year)!==year||!r.filing_uuid)||(!rows.length&&payload.count))throw Error('Incomplete LDA response');
     collect(rows);
     checked+=rows.length;page++;
     hasMore=Boolean(payload.next);
     if(!hasMore||matches.size>=row.filingCount)break;
     modalMeta.textContent=matches.size+' exact matches · Checked '+checked+' of '+payload.count+' possible '+year+' filings…';
    }
   }
   display();
  }catch{display(true);}
 }
 return loadBatch();
}

function closeClientModal(){
 modalRequest++;modalAbort?.abort();modalAbort=null;
 modal.hidden=true;
 document.body.classList.remove('lobbyingModalOpen');
 modalBody.innerHTML='';
 if(lastFocus&&typeof lastFocus.focus==='function')lastFocus.focus();
 lastFocus=null;
}

async function openCategory(category,keepQuery=false){
 if(!Object.hasOwn(CATEGORY_LABELS,category))return;
 const request=++categoryRequest,year=Number(yearSelect.value);
 if(!modal.hidden)closeClientModal();
 activeCategory=category;
 data=null;visibleRows=[];
 intro.hidden=true;grid.hidden=true;panel.hidden=false;
 title.textContent=CATEGORY_LABELS[category];
 document.getElementById('lobbyingYearHeading').textContent=String(year);
 meta.textContent='Loading '+year+' LDA client index…';
 list.replaceChildren();
 if(!keepQuery)search.value='';
 resultLimit=60;more.hidden=true;search.disabled=true;
 try{
  const next=await lda.index(year);
  if(request!==categoryRequest)return;
  data=next;
  search.disabled=!data.categories[category].clientCount;
  render();
 }catch{
  if(request!==categoryRequest)return;
  meta.textContent='The '+year+' index is unavailable. No totals can be inferred.';
  list.innerHTML='<p class="lobbyingEmpty">Choose another filing year or try again later.</p>';
 }
}

function route(){
 const requested=Number(new URLSearchParams(location.search).get('year'));
 if(Number.isInteger(requested)&&requested>=2026&&requested<=lda.current)yearSelect.value=String(requested);
 const category=location.hash.slice(1);
 if(Object.hasOwn(CATEGORY_LABELS,category)){openCategory(category);return;}
 categoryRequest++;data=null;activeCategory=null;visibleRows=[];
 panel.hidden=true;intro.hidden=false;grid.hidden=false;
 search.value='';closeClientModal();
}

function go(category,replace=false){
 const url=new URL(location.href);
 url.searchParams.set('year',yearSelect.value);
 url.hash=category;
 history[replace?'replaceState':'pushState'](null,'',url);
 if(category)openCategory(category,replace);
 else route();
}
yearSelect.addEventListener('change',()=>go(activeCategory,true));
window.addEventListener('popstate',route);

document.querySelectorAll('[data-lobbying-category]').forEach(link=>{
 link.addEventListener('click',event=>{
  event.preventDefault();
  go(link.dataset.lobbyingCategory);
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
back.addEventListener('click',()=>go(''));
route();
