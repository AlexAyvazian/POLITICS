import {matchesClientSearch} from './lobbying-search.js';

const CATEGORY_LABELS={
  'foreign-governments':'Foreign Governments',
  'corporations':'Corporations',
  'state-local-governments':'U.S. State & Local Governments',
  'special-interest-groups':'Special Interest Groups'
};

const intro=document.querySelector('.lobbyingIntro');
const grid=document.querySelector('.lobbyingChoiceGrid');
const panel=document.getElementById('lobbyingDataPanel');
const title=document.getElementById('lobbyingDataTitle');
const meta=document.getElementById('lobbyingDataMeta');
const search=document.getElementById('lobbyingClientSearch');
const list=document.getElementById('lobbyingClientList');
const back=document.getElementById('lobbyingBack');
let data=null;
let activeCategory=null;

const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

async function loadData(){
 if(data)return data;
 const response=await fetch('assets/data/lobbying-influence/2026.json',{cache:'no-store'});
 if(!response.ok)throw new Error('Lobbying data unavailable');
 data=await response.json();
 return data;
}

function render(){
 const bucket=data?.categories?.[activeCategory];
 if(!bucket)return;
 const q=(search.value||'').trim();
 const rows=(bucket.clients||[]).filter(row=>matchesClientSearch(row,q));
 meta.textContent=`${bucket.clientCount.toLocaleString()} clients · ${bucket.filingCount.toLocaleString()} disclosure records · ${data.year}`;
 if(!rows.length){
  list.innerHTML='<p class="lobbyingEmpty">No matching clients.</p>';
  return;
 }
 list.innerHTML=rows.map((row,index)=>{
  const place=[row.state,row.country].filter(Boolean).join(' · ');
  const issues=(row.issues||[]).slice(0,5);
  const registrants=(row.registrants||[]).slice(0,3);
  const allIssues=row.issues||[];
  const allRegistrants=row.registrants||[];
  const governmentEntities=row.governmentEntities||[];
  return `<article class="lobbyingClient" role="button" tabindex="0" aria-expanded="false" data-client-index="${index}">
    <div class="lobbyingClientHead"><div><h3>${esc(row.name)}</h3>${place?`<p>${esc(place)}</p>`:''}</div><strong>${Number(row.filingCount||0).toLocaleString()} records</strong></div>
    ${row.description?`<p class="lobbyingClientDescription">${esc(row.description)}</p>`:''}
    ${issues.length?`<div class="lobbyingTags">${issues.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`:''}
    ${registrants.length?`<p class="lobbyingClientRegistrant">Registrant${registrants.length>1?'s':''}: ${registrants.map(esc).join(' · ')}</p>`:''}
    <div class="lobbyingClientOpenHint">View details <span aria-hidden="true">↓</span></div>
    <div class="lobbyingClientDetails" hidden>
      <div class="lobbyingDetailGrid">
        <div><span>Disclosure records</span><strong>${Number(row.filingCount||0).toLocaleString()}</strong></div>
        ${row.latestFiled?`<div><span>Latest filing date</span><strong>${esc(row.latestFiled)}</strong></div>`:''}
        ${allRegistrants.length?`<div class="lobbyingDetailWide"><span>Registrant${allRegistrants.length>1?'s':''}</span><p>${allRegistrants.map(esc).join(' · ')}</p></div>`:''}
        <div class="lobbyingDetailWide"><span>Lobbying issue areas</span><p>${allIssues.length?allIssues.map(esc).join(' · '):'No issue-area labels were captured in the current aggregate.'}</p></div>
        <div class="lobbyingDetailWide"><span>Federal entities named in filings</span><p>${governmentEntities.length?governmentEntities.map(esc).join(' · '):'No federal entities were captured in the current aggregate.'}</p></div>
      </div>
      ${row.latestFilingUrl?`<a class="lobbyingFilingLink" href="${esc(row.latestFilingUrl)}" target="_blank" rel="noopener noreferrer">Open latest filing</a>`:''}
      <p class="lobbyingDetailSource">Source: official federal Lobbying Disclosure Act filing data used by this 2026 index.</p>
    </div>
   </article>`;
 }).join('');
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
 search.value='';
 try{
  await loadData();
  if(!data.retrievedAt){
   meta.textContent='The first LDA index refresh is still being generated.';
   list.innerHTML='<p class="lobbyingEmpty">Data refresh pending.</p>';
   return;
  }
  render();
 }catch{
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
}

document.querySelectorAll('[data-lobbying-category]').forEach(link=>{
 link.addEventListener('click',event=>{
  event.preventDefault();
  openCategory(link.dataset.lobbyingCategory);
 });
});
function toggleClientCard(card){
 const details=card?.querySelector('.lobbyingClientDetails');
 if(!details)return;
 const expanded=card.getAttribute('aria-expanded')==='true';
 card.setAttribute('aria-expanded',expanded?'false':'true');
 details.hidden=expanded;
 const hint=card.querySelector('.lobbyingClientOpenHint');
 if(hint)hint.innerHTML=expanded?'View details <span aria-hidden="true">↓</span>':'Hide details <span aria-hidden="true">↑</span>';
}

list.addEventListener('click',event=>{
 if(event.target.closest('a'))return;
 const card=event.target.closest('.lobbyingClient[role="button"]');
 if(card&&list.contains(card))toggleClientCard(card);
});
list.addEventListener('keydown',event=>{
 if(event.key!=='Enter'&&event.key!==' ')return;
 const card=event.target.closest('.lobbyingClient[role="button"]');
 if(!card||!list.contains(card))return;
 event.preventDefault();
 toggleClientCard(card);
});
search.addEventListener('input',render);
back.addEventListener('click',closeCategory);
const initial=location.hash.slice(1);
if(CATEGORY_LABELS[initial])openCategory(initial);
