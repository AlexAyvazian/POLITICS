(function(){
'use strict';

const ENDPOINT='https://crimson-mud-d254.alxayvazian.workers.dev/api/company-logo';
const memory=new Map();
const attached=new WeakSet();

function normalized(name){return String(name||'').trim().toLowerCase().replace(/\s+/g,' ');}
function validUrl(value){try{return new URL(String(value||'')).protocol==='https:';}catch{return false;}}

async function lookup(name){
 const key=normalized(name);
 if(!key)return {found:false};
 if(memory.has(key))return memory.get(key);
 const task=(async()=>{
  try{
   const response=await fetch(ENDPOINT+'?name='+encodeURIComponent(String(name).trim()),{
    headers:{Accept:'application/json'},credentials:'omit'
   });
   if(!response.ok)return {found:false};
   const body=await response.json();
   return body?.found&&validUrl(body.logoUrl)?body:{found:false};
  }catch{return {found:false};}
 })();
 memory.set(key,task);
 return task;
}

function showFallback(img,fallback){
 img.classList.remove('companyLogoPending');
 img.hidden=true;
 img.removeAttribute('src');
 if(fallback)fallback.hidden=false;
}
async function resolve(img,name,fallback){
 const result=await lookup(name);
 if(!result.found){showFallback(img,fallback);return;}
 img.onerror=()=>showFallback(img,fallback);
 img.onload=()=>{
  img.classList.remove('companyLogoPending');
  img.hidden=false;
  if(fallback)fallback.hidden=true;
 };
 img.src=result.logoUrl;
}

const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const entry of entries){
  if(!entry.isIntersecting)continue;
  observer.unobserve(entry.target);
  const state=entry.target.__companyLogoState;
  if(state)resolve(entry.target,state.name,state.fallback);
 }
},{rootMargin:'600px 0px'}):null;

function attach(img,name,fallback=null){
 if(!img||attached.has(img))return img;
 const clean=String(name||'').trim();
 if(!clean)return img;
 attached.add(img);
 img.classList.add('companyLogoImg');
 img.alt='';
 img.loading='lazy';
 img.decoding='async';
 img.hidden=false;
 img.classList.add('companyLogoPending');
 if(fallback)fallback.hidden=false;
 img.__companyLogoState={name:clean,fallback};
 if(observer)observer.observe(img);else resolve(img,clean,fallback);
 return img;
}
function hydrate(root=document){
 root.querySelectorAll?.('img[data-company-logo]').forEach(img=>attach(img,img.dataset.companyLogo));
}
window.CompanyLogos=Object.freeze({attach,hydrate,lookup});
})();