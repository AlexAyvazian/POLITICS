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
 const q=(search.value||'').trim().toLowerCase();
 const rows=(bucket.clients||[]).filter(row=>{
  if(!q)return true;
  return [row.name,row.description,row.state,row.country,...(row.issues||[]),...(row.registrants||[])]
   .some(value=>String(value||'').toLowerCase().includes(q));
 });
 meta.textContent=`${bucket.clientCount.toLocaleString()} clients · ${bucket.filingCount.toLocaleString()} disclosure records · ${data.year}`;
 if(!rows.length){
  list.innerHTML='<p class="lobbyingEmpty">No matching clients.</p>';
  return;
 }
 list.innerHTML=rows.map(row=>{
  const place=[row.state,row.country].filter(Boolean).join(' · ');
  const issues=(row.issues||[]).slice(0,5);
  const registrants=(row.registrants||[]).slice(0,3);
  return `<article class="lobbyingClient">
    <div class="lobbyingClientHead"><div><h3>${esc(row.name)}</h3>${place?`<p>${esc(place)}</p>`:''}</div><strong>${Number(row.filingCount||0).toLocaleString()} records</strong></div>
    ${row.description?`<p class="lobbyingClientDescription">${esc(row.description)}</p>`:''}
    ${issues.length?`<div class="lobbyingTags">${issues.map(x=>`<span>${esc(x)}</span>`).join('')}</div>`:''}
    ${registrants.length?`<p class="lobbyingClientRegistrant">Registrant${registrants.length>1?'s':''}: ${registrants.map(esc).join(' · ')}</p>`:''}
    ${row.latestFilingUrl?`<a class="lobbyingFilingLink" href="${esc(row.latestFilingUrl)}" target="_blank" rel="noopener noreferrer">Latest filing</a>`:''}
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
search.addEventListener('input',render);
back.addEventListener('click',closeCategory);
const initial=location.hash.slice(1);
if(CATEGORY_LABELS[initial])openCategory(initial);
