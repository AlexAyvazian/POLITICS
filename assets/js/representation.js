/* Read the site's saved state rosters. Do not infer a district from a county. */
(function(root){
'use strict';
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const normalize=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const compare=new Intl.Collator('en-US',{numeric:true,sensitivity:'base'}).compare;
function filter(people,query,role){
 const q=normalize(query),district=q.match(/^(?:district )?0*(\d+[a-z]?)$/);
 const terms=q.split(/\s+/);
 return people.filter(p=>{
  if(role&&p.role!==role)return false;
  if(district)return normalize(p.district).replace(/^0+(?=\d)/,'')===district[1];
  const text=normalize([p.name,p.party,p.role,'District',p.district].join(' '));
  return terms.every(t=>/^\d+$/.test(t)?text.split(' ').includes(t):text.includes(t));
 }).sort((a,b)=>compare(a.role,b.role)||compare(a.district,b.district)||compare(a.name,b.name));
}
function person(p){
 const text=esc(p.name);
 let name=text;
 try{
  const url=new URL(p.url);
  if(url.protocol==='https:'&&!url.username&&!url.password)
   name='<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+text+' ↗</a>';
 }catch{}
 return '<div class="countyFact"><span>'+esc([p.role,p.district?'District '+p.district:'',p.party].filter(Boolean).join(' · '))+
  '</span><strong>'+name+'</strong></div>';
}
function render(roster,state,stateMode){
 if(!roster||roster.state!==state.abbr||!roster.people?.length||state.abbr==='DC')return '';
 const people=roster.people;
 const roles=[...new Set(people.map(x=>x.role))].sort(compare);
 const date=String(roster.retrievedAt||'').slice(0,10);
 return '<section class="countyMetricSection countyRoster" data-roster="'+esc(state.abbr)+'">'+
  '<h3 class="countyFactsTitle">'+esc(state.name)+' state legislators</h3>'+
  '<p class="categoryNote">'+(stateMode?'Statewide roster. ':'Statewide roster, not a list of lawmakers assigned to this county. ')+
  'Open States / Plural · '+esc(date||'Date unavailable')+'.</p>'+
  '<div class="rosterFilters"><input type="search" aria-label="Filter state legislators by name, district or party" placeholder="Name, district or party" maxlength="90" autocomplete="off">'+
  (roles.length>1?'<select aria-label="State legislative role"><option value="">All roles</option>'+
   roles.map(r=>'<option value="'+esc(r)+'">'+esc(r)+'</option>').join('')+'</select>':'')+'</div>'+
  '<p role="status" class="categoryNote" data-count></p><div class="countyFactGrid" data-results></div>'+
  '<div class="rosterPages" hidden><button type="button" data-step="-1">Previous</button>'+
  '<span></span><button type="button" data-step="1">Next</button></div>'+
  '<p class="countyFactSource"><a href="https://data.openstates.org/people/current/'+state.abbr.toLowerCase()+'.csv" target="_blank" rel="noopener noreferrer">State roster CSV ↗</a></p></section>';
}
function wire(node,roster){
 if(!node||!roster||node.dataset.roster!==roster.state)return;
 const input=node.querySelector('input'),role=node.querySelector('select'),nav=node.querySelector('.rosterPages');
 const buttons=nav.querySelectorAll('button'),list=node.querySelector('[data-results]');
 const size=8;
 let page=0,matching=[];
 function draw(){
  const from=page*size,to=Math.min(from+size,matching.length);
  list.innerHTML=matching.slice(from,to).map(person).join('');
  node.querySelector('[data-count]').textContent=matching.length?
   (from+1)+'–'+to+' of '+matching.length+' matching records · '+roster.people.length+' statewide':'No matching legislators. Try a different name, district or party.';
  nav.hidden=matching.length<=size;
  nav.querySelector('span').textContent=(page+1)+' / '+Math.ceil(matching.length/size);
  buttons[0].disabled=!page;buttons[1].disabled=to===matching.length;
 }
 function update(){page=0;matching=filter(roster.people,input.value,role?.value);draw();}
 input.addEventListener('input',update);role?.addEventListener('change',update);
 for(const button of buttons)button.addEventListener('click',()=>{
  if(button.disabled)return;
  page+=Number(button.dataset.step);draw();
  const first=list.querySelector('.countyFact');
  if(first){first.tabIndex=-1;first.focus({preventScroll:true});first.scrollIntoView({block:'nearest'});}
 });
 update();
}
root.POLITICS_REPRESENTATION=Object.freeze({filter,render,wire,person});
})(typeof window==='undefined'?globalThis:window);
