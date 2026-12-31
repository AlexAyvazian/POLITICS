/* POLITICS state/county map, independent of the Directory database. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const states=window.GEO_STATES, topo=window.US_ATLAS, model=window.GEO_UTIL;
const svg=d3.select('#mapSvg'),tooltip=d3.select('#tooltip');
const colors=window.GEO_COLORS;
const GATEWAY='https://crimson-mud-d254.alxayvazian.workers.dev';
let fccBroadbandSnapshotPromise=null;
const sfips=Object.fromEntries(states.map(s=>[s.fips,s]));
const sabbr=Object.fromEntries(states.map(s=>[s.abbr,s]));
const sel={abbr:null,fips:null};
const counties=new Map(), byState=new Map(), stateShapes=new Map();
let stateFeatures=[],countyFeatures=[],width=0,height=0,busy=false;
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function initGeo(){
  stateFeatures=topojson.feature(topo,topo.objects.states).features;
  countyFeatures=topojson.feature(topo,topo.objects.counties).features;
  for(const c of countyFeatures){
    const fips=String(c.id).padStart(5,'0'),prefix=fips.slice(0,2);
    counties.set(fips,c);
    if(!byState.has(prefix))byState.set(prefix,[]);
    byState.get(prefix).push(c);
  }
  for(const s of stateFeatures){
    const abbr=sfips[String(s.id).padStart(2,'0')]?.abbr;
    if(abbr)stateShapes.set(abbr,s);
  }
}
function resize(){
  const shell=document.querySelector('#view-map .mapShell');
  width=shell.clientWidth;height=shell.clientHeight;svg.attr('viewBox',[0,0,width,height]);
}
function showTip(e,html){
  tooltip.style('display','block').style('left',Math.max(8,Math.min(e.clientX+14,innerWidth-270))+'px')
    .style('top',Math.max(8,Math.min(e.clientY+14,innerHeight-100))+'px').html(html);
}
function hideTip(){tooltip.style('display','none');}
function usLayout(){
  const [[x0,y0],[x1,y1]]=d3.geoPath().bounds({type:'FeatureCollection',features:stateFeatures});
  const k=Math.min((width-56)/(x1-x0),(height-56)/(y1-y0));
  return {k,tx:width/2-k*(x0+x1)/2,ty:height/2-k*(y0+y1)/2};
}
function chrome(){
  const state=sabbr[sel.abbr],county=counties.get(sel.fips);
  $('crumb').hidden=!state;
  if(state)$('crumbText').textContent=state.name+(county?' › '+model.countyName(county):'');
  $('backBtn').hidden=!state;
  $('modeBadge').textContent=state?state.name+(county?' · County':' · State averages'):'U.S. map';
  $('navStats').textContent=stateFeatures.length+' regions · '+countyFeatures.length.toLocaleString()+' county boundaries';
  try{history.replaceState(null,'',model.makeHash(sel));}catch(e){}
}
function render(opts={}){
  resize();
  if(width<=0||height<=0)return;
  svg.selectAll('*').remove();
  if(sel.abbr)renderState(opts);else renderUS(opts);
  chrome();renderCard();
}
function renderUS(opts){
  $('mapLabel').textContent='';
  $('legend').hidden=true;
  const L=usLayout(),path=d3.geoPath();
  const g=svg.append('g').attr('class','usLayer'+(opts.fade?' fadeIn':''))
    .attr('transform','translate('+L.tx+','+L.ty+') scale('+L.k+')');
  g.selectAll('path').data(stateFeatures).join('path')
    .attr('class','state hasData').attr('d',path)
    .style('--geo-fill',d=>colors.state(String(d.id).padStart(2,'0')).fill)
    .style('--geo-hover',d=>colors.state(String(d.id).padStart(2,'0')).hover)
    .style('--geo-dark',d=>colors.state(String(d.id).padStart(2,'0')).dark)
    .style('--geo-glow',d=>colors.state(String(d.id).padStart(2,'0')).glow)
    .attr('role','button').attr('tabindex',0)
    .attr('aria-label',d=>d.properties.name+' state map')
    .on('mousemove',(e,d)=>{
      const fips=String(d.id).padStart(2,'0');
      showTip(e,'<b>'+esc(d.properties.name)+'</b><br>'+(byState.get(fips)||[]).length+' county boundaries');
    })
    .on('mouseleave',hideTip)
    .on('click',(e,d)=>{
      const s=sfips[String(d.id).padStart(2,'0')];
      if(s)zoomState(d,s.abbr,L);
    })
    .on('keydown',(e,d)=>{
      if(e.key==='Enter'||e.key===' '){
        e.preventDefault();
        const s=sfips[String(d.id).padStart(2,'0')];
        if(s)zoomState(d,s.abbr,L);
      }
    });
}
function zoomState(feature,abbr,L){
  if(busy)return;
  busy=true;hideTip();
  const [[x0,y0],[x1,y1]]=d3.geoPath().bounds(feature);
  const w=Math.max(1,(x1-x0)*L.k),h=Math.max(1,(y1-y0)*L.k);
  const k=L.k*.82*Math.min(width/w,height/h);
  const tx=width/2-k*(x0+x1)/2,ty=height/2-k*(y0+y1)/2;
  const id=String(feature.id).padStart(2,'0');
  const g=svg.select('g.usLayer');
  g.selectAll('path').filter(d=>String(d.id).padStart(2,'0')!==id).transition().duration(600).style('opacity',0);
  g.transition().duration(650).ease(d3.easeCubicInOut)
    .attr('transform','translate('+tx+','+ty+') scale('+k+')')
    .on('end',()=>{busy=false;selectState(abbr);});
}
function renderState(opts){
  const state=sabbr[sel.abbr];
  if(!state){sel.abbr=null;render(opts);return;}
  const features=byState.get(state.fips)||[],outline=stateShapes.get(state.abbr);
  $('mapLabel').textContent=state.name+' · state averages; select any county for local figures';
  $('legend').hidden=true;
  const pad=24,shape={type:'FeatureCollection',features:outline?[outline]:features};
  const proj=d3.geoIdentity().reflectY(false).fitSize([Math.max(1,width-pad*2),Math.max(1,height-pad*2)],shape);
  const path=d3.geoPath(proj);
  const parentColor=colors.state(state.fips);
  const g=svg.append('g').attr('class','countyLayer'+(opts.fade?' fadeIn':''))
    .attr('transform','translate('+pad+','+pad+')');
  g.selectAll('path').data(features).join('path').attr('d',path)
    .attr('class',d=>'county'+(String(d.id).padStart(5,'0')===sel.fips?' active':''))
    .style('--geo-fill',d=>colors.county(state.fips,String(d.id).padStart(5,'0')).fill)
    .style('--geo-hover',d=>colors.county(state.fips,String(d.id).padStart(5,'0')).hover)
    .style('--geo-dark',parentColor.dark).style('--geo-glow',parentColor.glow)
    .attr('role','button').attr('tabindex',0).attr('aria-label',d=>model.countyName(d))
    .on('mousemove',(e,d)=>showTip(e,'<b>'+esc(model.countyName(d))+'</b><br>'+esc(state.name)+' · FIPS '+String(d.id).padStart(5,'0')))
    .on('mouseleave',hideTip)
    .on('click',(e,d)=>selectCounty(String(d.id).padStart(5,'0')))
    .on('keydown',(e,d)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectCounty(String(d.id).padStart(5,'0'));}});
  // Only real geography paths receive selection effects; there is no rectangular overlay.
  if(outline){
    const border=g.append('g').attr('class','stateSelectedBoundary').attr('aria-hidden','true')
      .style('pointer-events','none').style('--geo-dark',parentColor.dark).style('--geo-glow',parentColor.glow);
    border.append('path').datum(outline).attr('d',path).attr('class','stateOutlineBase');
    if(!sel.fips)border.append('path').datum(outline).attr('d',path).attr('class','stateLightTrace').attr('pathLength',1000);
  }
  if(sel.fips){
    const selectedFeature=counties.get(sel.fips),accent=colors.county(state.fips,sel.fips);
    if(selectedFeature){
      // Illuminate the county's interior without tracing, widening, or glowing its boundary.
      const light=g.append('g').attr('class','countySelectedIllumination')
        .attr('aria-hidden','true').style('pointer-events','none');
      const gradient=light.append('defs').append('radialGradient')
        .attr('id','selectedCountyInnerGlow').attr('cx','47%').attr('cy','42%').attr('r','72%');
      gradient.append('stop').attr('offset','0%').attr('stop-color',accent.glow).attr('stop-opacity',0.62);
      gradient.append('stop').attr('offset','58%').attr('stop-color',accent.glow).attr('stop-opacity',0.24);
      gradient.append('stop').attr('offset','100%').attr('stop-color',accent.glow).attr('stop-opacity',0);
      light.append('path').datum(selectedFeature).attr('d',path).attr('class','countyInnerLight')
        .attr('fill','url(#selectedCountyInnerGlow)').attr('stroke','none');
    }
  }
}


const CATEGORY_TITLES={
 housing:'Housing & affordability',
 jobs:'Jobs & wages',
 income:'Income & inequality',
 healthcare:'Healthcare access',
 education:'Education',
 families:'Families & demographics',
 infrastructure:'Infrastructure'
};
const CATEGORIES=Object.keys(CATEGORY_TITLES);
const CORE_FIELDS=[
 ['population','Population','count'],
 ['medianHouseholdIncome','Median household income','currency'],
 ['povertyRate','Poverty rate','percent'],
 ['medianGrossRent','Median gross monthly rent','currency']
];
function formatAtlasDate(value){
 const d=new Date(String(value||'')+'T00:00:00Z');
 return Number.isNaN(d.valueOf())?String(value||'Unknown date'):d.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
}
function metricFormat(value,unit){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return 'Unavailable';
 if(unit==='currency')return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(value);
 if(unit==='count')return new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(value);
 if(unit==='percent')return value.toLocaleString('en-US',{maximumFractionDigits:1})+'%';
 if(unit==='ratio')return value.toFixed(3);
 return value.toLocaleString('en-US',{maximumFractionDigits:1});
}
function metricGrid(values){
 return '<div class="countyFactGrid">'+values.map(([label,value,unit])=>
  '<div class="countyFact"><span>'+esc(label)+'</span><strong>'+esc(metricFormat(value,unit))+'</strong></div>').join('')+'</div>';
}
/* Open States is statewide, and contains partial samples until scheduled
 * national ingestion succeeds; never treat entries as county incumbents. */
function renderOpenStates(data,state,stateMode){
 if(state.abbr==='DC')return '';
 const ds=data?.openstates?.[state.abbr],roster=data?.legislators?.[state.abbr];
 const local=window.POLITICS_REPRESENTATION?.render(roster,state,stateMode)||'';
 const status=data?.rosterStatus?.[state.abbr];
 if(!local&&!ds&&!status)return '';
 const fallback=status==='error'?'<p class="categoryNote">The state roster did not load. <button type="button" class="rosterRetry">Retry roster</button></p>':
  status==='loading'?'<p class="categoryNote">Loading the saved state roster…</p>':'';
 if(!ds)return local||fallback;
 const title='<h3 class="countyFactsTitle">'+(local?'State bills':'State legislators &amp; bills')+' · Open States</h3>';
 const source='<a href="https://docs.openstates.org/api-v3/" target="_blank" rel="noopener noreferrer">Open States API and coverage</a>';
 const role=(p)=>[p.role,p.district?'District '+p.district:'',p.party].filter(Boolean).join(' · ');
 const people=(local?[]:ds.people||[]).map(p=>
  '<div class="countyFact"><span>'+esc(role(p)||'State legislator')+
  '</span><strong>'+esc(p.name)+'</strong></div>').join('');
 const bills=(ds.bills||[]).map(b=>{
  const allowed=/^https:\/\/(?:open\.pluralpolicy\.com|openstates\.org)\//.test(b.url||'');
  const text=esc(b.identifier||'Bill')+' · '+esc(b.title||'No title');
  const link=allowed?'<a href="'+esc(b.url)+'" target="_blank" rel="noopener noreferrer">'+text+'</a>':text;
  return '<div class="countyFact"><span>'+esc(b.action||'Action not reported')+
   (b.actionDate?' · '+esc(b.actionDate):'')+'</span><strong>'+link+'</strong></div>';
 }).join('');
 const context=stateMode?'':'Statewide records, not actions by county government. ';
 if(!people&&!bills)return local||fallback;
 return (local||fallback)+'<section class="countyMetricSection" aria-label="Open States legislation">'+title+
  (people?'<h4 class="countyFactsTitle">State lawmakers (sample)</h4><div class="countyFactGrid">'+people+'</div>':'')+
  (bills?'<h4 class="countyFactsTitle">Bills and recent actions (sample)</h4><div class="countyFactGrid">'+bills+'</div>':'')+
  '<p class="countyFactSource">'+esc(context)+'Partial API snapshot, not a complete session or voting history. Downloaded '+
  esc(ds.retrievedAt||'unknown')+'. '+source+'.</p></section>';
}
/* Congress.gov's 119th Congress House roll-call feed contains official
 * individual member votes on legislation; it is not a Senate vote database. */
function renderHouseVotes(data,state,stateMode){
 const ds=data?.houseVotes;
 const title='<h3 class="countyFactsTitle">House roll-call votes · Congress.gov</h3>';
 const source='<a href="https://api.congress.gov/" target="_blank" rel="noopener noreferrer">Official Congress.gov API</a>';
 if(!ds?.votes?.length)return '';
 const chunks=ds.votes.map(v=>{
  const stateVotes=Array.isArray(v.stateVotes?.[state.abbr])?v.stateVotes[state.abbr]:[];
  const n=Number(v.voteNumber);
  if(!Number.isInteger(n)||n<1)return '';
  const identity=(v.legislationType&&v.legislationNumber?v.legislationType+' '+v.legislationNumber:'House roll call')+
   ' · Vote '+n;
  const year=String(v.date||'').slice(0,4);
  const official=/^202[56]$/.test(year)?'https://clerk.house.gov/Votes/'+year+n:'https://clerk.house.gov/Votes';
  const row=x=>'<div class="countyFact"><span>'+
   esc(x.name||'U.S. representative')+' · '+esc(x.party||'')+
   '</span><strong>'+esc(x.cast||'Vote unavailable')+'</strong></div>';
  const people=stateVotes.slice(0,6).map(row).join('');
  return '<div class="countyMetricSection"><div class="countyFactsTitle"><a href="'+
   official+'" target="_blank" rel="noopener noreferrer">'+esc(identity)+'</a></div>'+
   '<p class="categoryNote">'+esc(v.question||v.result||'Recorded vote')+' · '+esc(v.date||'Date not reported')+'</p>'+
   (people?'<div class="countyFactGrid">'+people+'</div>':'<p class="categoryNote">No individual member votes for this state in this sample.</p>')+
   extraRecords('Show remaining '+(stateVotes.length-6)+' recorded positions',stateVotes.slice(6),row,'vote-'+year+'-'+n)+'</div>';
 }).filter(Boolean).join('');
 return '<section class="countyMetricSection" aria-label="U.S. House roll calls">'+title+chunks+
  '<p class="countyFactSource">'+(stateMode?'':'These are House members from the state, not a county-specific congressional district. ')+
  'Official recorded House legislative votes only; this does not include Senate votes or all House roll calls. Last downloaded '+
  esc(ds.retrievedAt||'unknown')+'. '+source+'.</p></section>';
}

/* NCSL published state political control. This is as-of state-level data only,
 * not a county government claim or an election forecast. */
function renderStatePoliticalControl(state,stateMode){
 const src=window.POLITICS_NCSL;
 const row=src?.states?.[state.abbr];
 const title='<h3 class="countyFactsTitle">Who controls state government? · NCSL</h3>';
 if(!row)return state.abbr==='DC'?
  '<p class="categoryNote">Washington, D.C. has no state governor or bicameral state legislature.</p>':'';
 const party=code=>({D:'Democratic',R:'Republican',S:'Divided / split','N/A':'Not applicable',
  Nonpartisan:'Nonpartisan'}[code]||'Not classified');
 const seatText=c=>'Democratic '+c.dem+' · Republican '+c.rep+
  (c.other?' · Other '+c.other:'')+(c.vacant?' · Vacant '+c.vacant:'');
 const groups=[
  ['Governor party',party(row.governor)],
  ['Legislature',party(row.legislature)],
  ['Overall state control',party(row.stateControl)],
  ...(state.abbr==='NE'?[['Unicameral Legislature',seatText(row.senate)]]:[
   ['State House / Assembly',seatText(row.house)],
   ['State Senate',seatText(row.senate)]])
 ];
 const grid='<div class="countyFactGrid">'+groups.map(([label,val])=>
  '<div class="countyFact"><span>'+esc(label)+'</span><strong>'+esc(val)+'</strong></div>').join('')+'</div>';
 const context=stateMode?'Statewide political composition, not a measure of policy outcomes.':
  'State-level control; does not determine which party governs this county.';
 return '<section class="countyMetricSection" aria-label="State political control">'+title+grid+
  '<p class="countyFactSource">'+esc(context)+' NCSL snapshot updated '+esc(src.asOf)+
  '; control can change after this date. Numerical majorities may differ from coalition arrangements. '+
  '<a href="'+esc(src.sourceUrl)+'" target="_blank" rel="noopener noreferrer">NCSL source</a>.</p></section>';
}
/* Bill Commons data are cached by state in existing D1; never attach a bill or
 * statewide legislature to a specific county or claim the list is exhaustive. */
function renderBillCommons(data,state,stateMode){
 const snapshot=data?.bills?.[state.abbr],status=data?.billStatus?.[state.abbr];
 const title='<h3 class="countyFactsTitle">State legislation · Bill Commons</h3>';
 const source='<a href="https://billcommons.org/docs/api" target="_blank" rel="noopener noreferrer">Bill Commons data and coverage</a>';
 if(!Array.isArray(snapshot?.items)||!snapshot.items.length)return '';
 const items=snapshot.items.slice(0,12).map(b=>{
  const url='https://api.billcommons.org/api/v1/bills/'+encodeURIComponent(b.id||'');
  return '<div class="countyFact"><span>'+esc(b.identifier||'Bill')+' · '+esc(b.status||'Status not reported')+
   '</span><strong><a href="'+url+'" target="_blank" rel="noopener noreferrer">'+esc(b.title||'Untitled')+
   '</a></strong></div>';
 }).join('');
 const context=stateMode?'':'These are state legislative records, not actions by county government. ';
 return '<section class="countyMetricSection" aria-label="State legislative bills">'+title+
  '<div class="countyFactGrid">'+items+'</div>'+
  '<p class="countyFactSource">'+esc(context)+'Sample of '+snapshot.items.length+
  ' indexed bills, not the complete session or confirmed latest actions. '+
  'Last downloaded '+esc(snapshot.retrievedAt||'unknown')+
  '; upstream freshness is not guaranteed. '+source+'.</p></section>';
}

/* Keyless indicators are stored in the same D1-backed cache as Census.
 * CDC PLACES rates are model estimates, never a happiness index or a county ranking. */
function renderCdcPlaces(data,scope,selected){
 const ds=data?.places;
 const title='<h3 class="countyFactsTitle">Health &amp; well-being · CDC PLACES</h3>';
 if(!ds?.fields||!ds?.counties)return '';
 const stateMode=scope==='state';
 const row=stateMode?Object.fromEntries(Object.keys(ds.fields).map(k=>
  [k,window.POLITICS_GEO_STATS.countyAverage(ds,selected,k)])):(ds.counties[selected]||{});
 const metrics=Object.entries(ds.fields).map(([key,meta])=>[
  (stateMode?'Average county ':'')+String(meta.label||key),row[key],meta.unit||'percent'
 ]);
 const note=stateMode?'Equal-weight averages of available county model estimates; not official statewide rates.':
  'Modeled county estimates, not direct survey results for this county.';
 return '<section class="countyMetricSection" aria-label="CDC PLACES health and well-being">'+title+
  metricGrid(metrics)+'<p class="countyFactSource">'+esc(note)+
  ' CDC PLACES 2025 release (mostly 2023 BRFSS data). Not a happiness index or measure of policy effects. '+
  '<a href="https://data.cdc.gov/d/i46a-9kgh" target="_blank" rel="noopener noreferrer">CDC source</a>.</p></section>';
}
function renderCmsPartB(data,state,stateMode,base){
 const ds=data?.cmsPartB,row=ds?.states?.[state.abbr];
 if(!row||typeof row.publishedProviderRows!=='number')
  return '<p class="categoryNote">State Medicare Part B provider-activity context has not been stored yet.</p>';
 let population=0,countiesUsed=0;
 for(const [fips,item] of Object.entries(base?.counties||{})){
  if(!fips.startsWith(state.fips)||typeof item?.population!=='number'||item.population<0)continue;
  population+=item.population;countiesUsed++;
 }
 const rate=population>0?row.publishedProviderRows/population*100000:null;
 const metrics=[['Published Medicare Part B rendering-provider records',row.publishedProviderRows,'count']];
 if(Number.isFinite(rate))metrics.push(['Published provider records per 100k residents',Math.round(rate*10)/10,'decimal']);
 const scope=stateMode?'Statewide Medicare Part B provider-activity context.':
  'Statewide context for '+state.name+' — not a county estimate.';
 return '<section class="countyMetricSection cmsPartBSection" aria-label="CMS Medicare Part B provider activity">'+
  '<h3 class="countyFactsTitle">Medicare Part B provider activity · statewide context</h3>'+
  '<p class="categoryNote">'+esc(scope)+'</p>'+metricGrid(metrics)+
  '<p class="countyFactSource">CMS Medicare Physician &amp; Other Practitioners — by Provider · '+esc(String(ds.reportingYear||2024))+
  '. The count is published provider-level records with Medicare Part B activity; it is not all licensed clinicians, not all Medicare-enrolled providers, not a count of providers accepting new patients, and not guaranteed access. '+
  'CMS redacts physician data elements representing fewer than 11 beneficiaries, so displayed counts cover the remaining published provider records. '+
  (Number.isFinite(rate)?'The per-100k figure divides the published provider-row count by the Census ACS county populations summed across '+esc(state.name)+' ('+countiesUsed+' counties/jurisdictions represented). ':'')+
  '<a href="'+esc(ds.sourceUrl||'https://data.cms.gov/provider-summary-by-type-of-service/medicare-physician-other-practitioners/medicare-physician-other-practitioners-by-provider')+'" target="_blank" rel="noopener noreferrer">Official CMS source</a>.</p></section>';
}
function extraRecords(label,rows,render,key){
 if(!rows.length)return '';
 return '<details class="countyRosterExtra" data-extra="'+esc(key)+'"><summary>'+esc(label)+'</summary>'+
  '<div class="countyFactGrid">'+rows.map(render).join('')+'</div></details>';
}
function renderCongressionalDelegation(data,state,stateMode){
 const ds=data?.congress,entry=ds?.states?.[state.abbr];
 const title='<h3 class="countyFactsTitle">Congressional delegation · political representation</h3>';
 if(!entry)return '';
 const route='records.html#state='+encodeURIComponent(state.abbr);
 const inTerm=window.POLITICS_TERMS.roster119(ds);
 const archived=ds.archived||(inTerm&&window.POLITICS_TERMS.past119());
 const card=(member,role)=>{
  const id=/^[A-Z][0-9]{6}$/.test(member.bioguide||'')?member.bioguide:null;
  const name=esc(member.name);
  const bio=id?'<a href="https://bioguide.congress.gov/search/bio/'+id+'" target="_blank" rel="noopener noreferrer">'+name+'</a>':name;
  const record=id&&inTerm?'<a class="countyRecordLink" href="'+route+'&amp;member='+id+'&amp;tab=votes" aria-label="Voting record for '+name+'">119th votes &amp; disclosures →</a>':'';
  return '<div class="countyFact"><span>'+esc(role)+' · '+esc(member.party||'Party not listed')+'</span><strong>'+bio+'</strong>'+record+'</div>';
 };
 const senators=(entry.senators||[]).map(m=>card(m,'U.S. senator')).join('')||
  '<p class="categoryNote">'+(state.abbr==='DC'?'D.C. does not elect voting U.S. senators.':'No senators listed for this state in this snapshot.')+'</p>';
 const house=entry.house||[];
 const partyCounts=new Map();
 for(const member of house){
  const party=member.party||'Not listed';
  partyCounts.set(party,(partyCounts.get(party)||0)+1);
 }
 const breakdown=Array.from(partyCounts,([p,n])=>esc(p)+': '+n).join(' · ');
 const row=m=>card(m,state.abbr==='DC'?'U.S. House · Delegate':m.district===0?'U.S. House · At large':
  'U.S. House · '+(m.district==null?'District not reported':'District '+m.district));
 const shown=stateMode?8:0;
 const members=(shown?'<div class="countyFactGrid">'+house.slice(0,shown).map(row).join('')+'</div>':'')+
  extraRecords(stateMode?'Show remaining '+(house.length-shown)+' House members':
   'Browse the statewide U.S. House list ('+house.length+')',house.slice(shown),row,'house');
 const scopeNote=stateMode?'This delegation does not determine state-government control.':
  'U.S. senators represent the entire state. House districts may cross county borders; no county-specific U.S. House member is inferred.';
 return '<section class="countyMetricSection" aria-label="Political representation">'+title+
  '<div class="countyFactGrid">'+senators+'</div>'+
  '<p class="categoryNote">U.S. House delegation: '+house.length+' listed'+
  (breakdown?' ('+breakdown+')':'')+'.</p>'+members+
  '<a class="countyRecordLink" href="'+route+'">Look up a House district · 119th or 120th Congress →</a>'+
  '<p class="countyFactSource">'+scopeNote+(archived?' Archived 119th roster as of ':' Roster as of ')+esc(ds.asOf||'last collection')+
  ', not election winners. <a href="https://github.com/unitedstates/congress-legislators" target="_blank" rel="noopener noreferrer">Source and methodology</a>.</p></section>';
}

/* One concise collection notice replaces several tall, empty source sections.
 * None of these providers should be represented as loaded before cached data exists. */
function renderDataCollectionStatus(data,state){
 const missing=[];
 if(state.abbr!=='DC'&&!data?.openstates?.[state.abbr])missing.push('Open States bills');
 if(!data?.houseVotes?.votes?.length)missing.push('House votes');
 if(state.abbr!=='DC'&&!data?.bills?.[state.abbr]?.items?.length)missing.push('Bill Commons');
 if(!data?.congress?.states?.[state.abbr])missing.push('Congressional delegation');
 if(!missing.length)return '';
 return '<p class="categoryNote dataStatusNote">Data still collecting: '+
  esc(missing.join(', '))+'. Available information above is shown without waiting for these sources.</p>';
}

function categorySections(data,scope,selected,categories=CATEGORIES){
 const groups=[],pending=[];
 const averages=scope==='state'?window.POLITICS_GEO_STATS.getStateAverages(data,selected):null;
 for(const category of categories){
  const ds=data?.categories?.[category];
  if(!ds?.counties||!ds?.fields){
   pending.push(CATEGORY_TITLES[category]);
   continue;
  }
  const row=scope==='state'?averages?.[category]:ds.counties[selected];
  const metrics=Object.entries(ds.fields).map(([key,meta])=>{
   const label=meta?.label||key,unit=meta?.unit||'decimal';
   return [scope==='state'?'Average county '+label.charAt(0).toLowerCase()+label.slice(1):label,row?.[key],unit];
  });
  if(!metrics.some(([,value])=>typeof value==='number'&&Number.isFinite(value)&&value>=0)){
   pending.push(CATEGORY_TITLES[category]);
   continue;
  }
  groups.push('<section class="countyMetricSection" aria-label="'+esc(CATEGORY_TITLES[category])+'">'+
   '<h3 class="countyFactsTitle">'+esc(CATEGORY_TITLES[category])+'</h3>'+
   metricGrid(metrics)+'</section>');
 }
 return groups.join('')+(pending.length?
  '<p class="categoryNote">No stored figures yet for: '+pending.map(esc).join(', ')+'.</p>':'');
}
const COUNTY_DATA_TABS=[
 ['overview','Overview'],
 ['housing','Housing'],
 ['economy','Jobs & Economy'],
 ['health','Health & Well-Being'],
 ['community','Education & Families'],
 ['infrastructure','Infrastructure & Environment'],
 ['federal','Federal Money'],
 ['representation','Representation']
];
let lastCardSelection=null,activeCountyTab='overview',lastRenderedTab=null;
function countyTabs(){
 return '<div class="countyDataTabs" role="tablist" aria-label="Explore local data">'+COUNTY_DATA_TABS.map(([key,label])=>
  '<button type="button" class="countyDataTab" role="tab" data-county-tab="'+key+'" aria-selected="'+(activeCountyTab===key)+'">'+esc(label)+'</button>'
 ).join('')+'</div>';
}
function stateElectricityPanel(data,state){
 const row=data?.states?.states?.[state.abbr];
 if(!row)return '<p class="categoryNote">State electricity-price data has not been stored yet.</p>';
 return '<section class="countyMetricSection"><h3 class="countyFactsTitle">State electricity price · EIA</h3>'+
  metricGrid([['Residential electricity price',row.residentialElectricityCentsKwh,'decimal']])+
  '<p class="countyFactSource">U.S. Energy Information Administration · '+esc(row.period||'latest reporting month')+
  ' · cents per kWh. This is a statewide measure, not a county estimate.</p></section>';
}
function renderHousingFinance(data,state,stateMode){
 const ds=data?.housingFinance,row=ds?.states?.[state.abbr];
 if(!row?.hmda||!row?.cfpb)
  return '<p class="categoryNote">State housing-finance context has not been stored yet.</p>';
 const hmda=row.hmda,cfpb=row.cfpb;
 const placeNote=stateMode?'Statewide mortgage and consumer-finance context.':
  'Statewide context for '+state.name+' — not a county estimate.';
 const metrics=[
  ['HMDA loan originations',hmda.originatedCount,'count'],
  ['HMDA application denials',hmda.deniedCount,'count'],
  ['Denial share · originated + denied only',hmda.denialShareOriginatedPlusDeniedPct,'percent'],
  ['CFPB mortgage complaints · 24 months',cfpb.complaintCount,'count'],
  ['Company responses marked timely',cfpb.timelyResponsePct,'percent']
 ];
 const issue=cfpb.topIssue?.name?'<div class="countyFact"><span>Most common published complaint issue</span><strong>'+
  esc(cfpb.topIssue.name)+'</strong><small>'+Number(cfpb.topIssue.count||0).toLocaleString('en-US')+' complaints in this state/window</small></div>':'';
 const company=cfpb.topCompany?.name?'<div class="countyFact"><span>Most published complaints by company</span><strong>'+
  esc(cfpb.topCompany.name)+'</strong><small>'+Number(cfpb.topCompany.count||0).toLocaleString('en-US')+' complaints in this state/window · complaint volume does not establish wrongdoing</small></div>':'';
 const response=cfpb.topCompanyResponse?.name?'<div class="countyFact"><span>Most common company-response category</span><strong>'+
  esc(cfpb.topCompanyResponse.name)+'</strong><small>'+Number(cfpb.topCompanyResponse.count||0).toLocaleString('en-US')+' complaints in this state/window</small></div>':'';
 const period=ds.cfpbPeriod?.start&&ds.cfpbPeriod?.end?
  formatAtlasDate(ds.cfpbPeriod.start)+' – '+formatAtlasDate(ds.cfpbPeriod.end):'latest stored 24-month window';
 return '<section class="countyMetricSection housingFinanceSection" aria-label="State mortgage and consumer finance context">'+
  '<h3 class="countyFactsTitle">Mortgage & consumer pressure · statewide context</h3>'+
  '<p class="categoryNote">'+esc(placeNote)+'</p>'+metricGrid(metrics)+
  (issue||company||response?'<div class="countyFactGrid">'+issue+company+response+'</div>':'')+
  '<p class="countyFactSource"><strong>HMDA:</strong> '+esc(String(ds.hmdaYear||2025))+
  ' application actions. The displayed denial share uses only originated and denied actions; it is not a full approval rate because approved-not-accepted, withdrawn, incomplete and other actions are excluded. '+
  '<a href="'+esc(ds.hmdaSourceUrl||'https://ffiec.cfpb.gov/data-browser/')+'" target="_blank" rel="noopener noreferrer">HMDA source</a>.<br>'+
  '<strong>CFPB:</strong> published mortgage-related complaints received '+esc(period)+
  '. Complaints are not a statistical sample and are not representative of all consumers\' experiences; complaint volume can also reflect population, customer base and market share. '+
  '<a href="'+esc(ds.cfpbSourceUrl||'https://www.consumerfinance.gov/data-research/consumer-complaints/')+'" target="_blank" rel="noopener noreferrer">CFPB source</a>.</p></section>';
}
function renderFdicBankingAccess(data,base,state,stateMode,selected){
 const ds=data?.fdicBanking;
 if(!ds?.counties)return '<p class="categoryNote">Current FDIC banking-office data has not been stored yet.</p>';
 if(stateMode){
  const rows=Object.entries(ds.counties).filter(([fips])=>fips.startsWith(state.fips));
  const offices=rows.reduce((sum,[,row])=>sum+(Number(row.officeCount)||0),0);
  return '<section class="countyMetricSection fdicBankingSection" aria-label="FDIC insured banking office presence">'+
   '<h3 class="countyFactsTitle">Local banking access · FDIC-insured offices</h3>'+
   '<p class="categoryNote">'+offices.toLocaleString('en-US')+' FDIC-insured physical banking offices are recorded across '+rows.length.toLocaleString('en-US')+
   ' counties/jurisdictions in '+esc(state.name)+'. Select a county for local institution and office detail.</p></section>';
 }
 const row=ds.counties[selected];
 if(!row){
  return '<section class="countyMetricSection fdicBankingSection" aria-label="FDIC insured banking office presence">'+
   '<h3 class="countyFactsTitle">Local banking access · FDIC-insured offices</h3>'+
   '<p class="categoryNote">No current FDIC-insured physical office is stored for this county. This is not proof that residents have no banking access; credit unions, online-only institutions, ATMs, nonbank lenders and other financial-service channels are outside this dataset.</p></section>';
 }
 const population=Number(base?.counties?.[selected]?.population);
 const rate=population>0?row.officeCount/population*100000:null;
 const metrics=[
  ['FDIC-insured banking offices',row.officeCount,'count'],
  ['Distinct insured institutions with a local office',row.institutionCount,'count'],
  ['Full-service brick-and-mortar offices',row.fullServiceBrickMortar,'count']
 ];
 if(Number.isFinite(rate))metrics.push(['Offices per 100k residents',Math.round(rate*10)/10,'decimal']);
 return '<section class="countyMetricSection fdicBankingSection" aria-label="FDIC insured banking office presence">'+
  '<h3 class="countyFactsTitle">Local banking access · FDIC-insured offices</h3>'+
  metricGrid(metrics)+
  '<p class="countyFactSource">FDIC BankFind Suite current office locations · data as of '+esc(ds.dataAsOf||'latest published run')+
  '. This measures <strong>physical FDIC-insured banking presence</strong>. It excludes credit unions, online-only institutions, nonbank lenders and other financial-service channels, and <strong>does not measure account affordability, lending approval, lending fairness, service quality or digital access</strong>. '+
  '<a href="'+esc(ds.sourceUrl||'https://banks.data.fdic.gov/bankfind-suite/bankfind')+'" target="_blank" rel="noopener noreferrer">Official FDIC source</a>.</p></section>';
}

function renderBlsLaborMarket(data,stateMode,selected){
 const ds=data?.bls;
 if(!ds?.counties)return '<p class="categoryNote">Current BLS county labor-market data has not been stored yet.</p>';
 if(stateMode)return '<section class="countyMetricSection"><h3 class="countyFactsTitle">Current county labor market · BLS LAUS</h3><p class="categoryNote">Select a county to see the latest monthly Local Area Unemployment Statistics. County LAUS values are not seasonally adjusted; statewide BLS series are kept separate rather than averaging county rates.</p></section>';
 const row=ds.counties?.[selected];
 if(!row||typeof row.unemploymentRatePct!=='number')
  return '<p class="categoryNote">No current BLS LAUS observation is stored for this county.</p>';
 return '<section class="countyMetricSection blsLaborSection" aria-label="BLS county labor market">'+
  '<h3 class="countyFactsTitle">Current labor market · U.S. Bureau of Labor Statistics</h3>'+
  metricGrid([
   ['Unemployment rate',row.unemploymentRatePct,'percent'],
   ['Labor force',row.laborForce,'count'],
   ['Employed residents',row.employed,'count'],
   ['Unemployed residents',row.unemployed,'count']
  ])+
  '<p class="countyFactSource">BLS Local Area Unemployment Statistics · '+esc(row.period||ds.period||'observation month not provided')+
  ' · '+esc(ds.seasonalAdjustment||'Not seasonally adjusted')+
  ' · estimates by place of residence. This monthly labor-market series is different from the Census ACS five-year unemployment estimate above. '+
  '<a href="'+esc(ds.sourceUrl||'https://www.bls.gov/lau/tables.htm')+'" target="_blank" rel="noopener noreferrer">Official BLS source</a>.</p></section>';
}
function renderBeaIncome(data,stateMode,selected){
 const ds=data?.bea;
 if(!ds?.counties)return '<p class="categoryNote">BEA county personal-income data has not been stored yet.</p>';
 const row=stateMode?ds.states?.[selected]:ds.counties?.[selected];
 if(!row||typeof row.perCapitaPersonalIncome!=='number')
  return '<p class="categoryNote">No published BEA per-capita personal-income figure matches this '+(stateMode?'state':'county or county-equivalent')+'. Some BEA combined areas have no separate county value; no value is estimated or assigned from another geography.</p>';
 return '<section class="countyMetricSection beaIncomeSection" aria-label="BEA county personal income">'+
  '<h3 class="countyFactsTitle">Annual personal income · U.S. Bureau of Economic Analysis</h3>'+
  metricGrid([[stateMode?'State per capita personal income':'Per capita personal income',row.perCapitaPersonalIncome,'currency']])+
  '<p class="countyFactSource">BEA CAINC1 · '+esc(String(ds.year||'latest published year'))+
  ' · current dollars. '+(stateMode?'Official statewide value, not an average of counties. ':'Exact published geography; combined areas are not apportioned. ')+'BEA personal income includes wages, proprietors’ income, dividends, interest, rents, and government benefits and is assigned to where people live. This is a different concept and vintage from the Census ACS income measures above. '+
  '<a href="'+esc(ds.sourceUrl||'https://www.bea.gov/data/income-saving/personal-income-by-county')+'" target="_blank" rel="noopener noreferrer">Official BEA source</a>.</p></section>';
}
function renderFredEconomicContext(){
 const buttons=[
  ['UNRATE','U.S. unemployment'],
  ['CPIAUCSL','CPI'],
  ['FEDFUNDS','Fed funds rate'],
  ['MORTGAGE30US','30-year mortgage'],
  ['PAYEMS','Nonfarm payrolls']
 ].map(([series,label])=>'<button type="button" data-fred-series="'+series+'">'+label+'</button>').join('');
 return '<section class="countyMetricSection fredEconomicSection" aria-label="National economic context from FRED">'+
  '<h3 class="countyFactsTitle">National economic context · Federal Reserve FRED</h3>'+
  '<p class="categoryNote">Use these national indicators for context alongside local BLS, BEA and Census figures. They are <strong>not a county estimate</strong> and are not used to replace local data.</p>'+
  '<div class="liveDataActions">'+buttons+'</div>'+
  '<div class="liveEnvironmentResult" data-fred-result aria-live="polite"><p class="categoryNote">Choose a national series to load its most recent observations.</p></div>'+
  '</section>';
}
function renderFredEconomicLive(payload,series){
 const rows=Array.isArray(payload?.data?.observations)?payload.data.observations.filter(row=>row?.value!=='.').slice(0,8):[];
 const labels={UNRATE:'U.S. unemployment rate',CPIAUCSL:'Consumer Price Index',FEDFUNDS:'Federal funds rate',MORTGAGE30US:'30-year fixed mortgage rate',PAYEMS:'Total nonfarm payrolls'};
 if(!rows.length)return '<p class="categoryNote">FRED returned no usable observations for '+esc(labels[series]||series)+'.</p>';
 const cards=rows.slice(0,6).map(row=>liveObservationCard(String(row.date||'Observation'),String(row.value??'Unavailable'),labels[series]||series)).join('');
 return '<h4 class="countyFactsTitle">'+esc(labels[series]||series)+'</h4><div class="countyFactGrid">'+cards+'</div>'+
  '<p class="countyFactSource">Federal Reserve Bank of St. Louis FRED · national series '+esc(series)+'. <strong>This is national context, not a county-level measurement.</strong> '+
  '<a href="https://fred.stlouisfed.org/series/'+encodeURIComponent(series)+'" target="_blank" rel="noopener noreferrer">Official FRED series ↗</a>.</p>';
}
function wireFredEconomicContext(){
 const section=document.querySelector('#countyFacts .fredEconomicSection');if(!section)return;
 const result=section.querySelector('[data-fred-result]');
 let generation=0;
 section.querySelectorAll('[data-fred-series]').forEach(button=>button.addEventListener('click',async()=>{
  const turn=++generation,series=button.dataset.fredSeries;
  if(result)result.innerHTML='<p class="categoryNote">Loading '+esc(button.textContent)+'…</p>';
  try{
   const payload=await fetchLiveEnvironment('/api/fred?series='+encodeURIComponent(series)+'&limit=12');
   if(result?.isConnected&&turn===generation)result.innerHTML=renderFredEconomicLive(payload,series);
  }catch(error){
   if(result?.isConnected&&turn===generation)result.innerHTML='<p class="categoryNote">FRED could not be loaded right now: '+esc(error?.message||'request failed')+'</p>';
  }
 }));
}

function renderEpaCountyAirQuality(data,state,stateMode,selected){
 const ds=data?.epaAirQuality;
 if(!ds?.counties)return '<p class="categoryNote">EPA county air-monitoring statistics have not been stored yet.</p>';
 if(stateMode){
  const monitored=Object.keys(ds.counties).filter(fips=>fips.startsWith(state.fips)).length;
  return '<section class="countyMetricSection epaAirQualitySection" aria-label="EPA county air monitoring coverage">'+
   '<h3 class="countyFactsTitle">Air quality monitoring · U.S. EPA</h3>'+
   '<p class="categoryNote">'+monitored.toLocaleString('en-US')+' counties in '+esc(state.name)+
   ' have a 2025 row in EPA’s county monitoring workbook. Select a county to inspect the published monitoring statistics. EPA says these values are not intended to numerically rank counties.</p></section>';
 }
 const row=ds.counties[selected];
 if(!row){
  return '<section class="countyMetricSection epaAirQualitySection" aria-label="EPA county air monitoring coverage">'+
   '<h3 class="countyFactsTitle">Air quality monitoring · U.S. EPA</h3>'+
   '<p class="categoryNote">There is no 2025 EPA county monitoring row for this county in the stored official workbook. This is <strong>not a zero pollution value</strong> and does not mean the county had clean air or no pollution; EPA’s table only reports counties with usable monitoring statistics.</p></section>';
 }
 const metrics=[
  ['Ozone · 8-hour (ppb)',row.ozone8hPpb,'decimal'],
  ['PM2.5 · weighted annual mean (µg/m³)',row.pm25AnnualUgM3,'decimal'],
  ['PM2.5 · 24-hour (µg/m³)',row.pm25DailyUgM3,'decimal'],
  ['PM10 · 24-hour (µg/m³)',row.pm10DailyUgM3,'decimal'],
  ['NO₂ · 1-hour (ppb)',row.no2OneHourPpb,'decimal'],
  ['NO₂ · annual mean (ppb)',row.no2AnnualMeanPpb,'decimal'],
  ['CO · 8-hour (ppm)',row.co8hPpm,'decimal'],
  ['Lead · 3-month (µg/m³)',row.lead3MonthUgM3,'decimal'],
  ['SO₂ · 1-hour (ppb)',row.so2OneHourPpb,'decimal']
 ].filter(([,value])=>typeof value==='number'&&Number.isFinite(value));
 return '<section class="countyMetricSection epaAirQualitySection" aria-label="EPA county air monitoring statistics">'+
  '<h3 class="countyFactsTitle">Air quality monitoring · U.S. EPA</h3>'+
  metricGrid(metrics)+
  '<p class="countyFactSource">EPA Air Quality Statistics by County · 2025 · AQS data as of '+esc(ds.dataAsOf||'June 22, 2026')+'. The workbook reports the <strong>highest values among monitoring sites</strong> in each county and includes exceptional-events data. EPA says the summary is <strong>not intended to numerically rank counties</strong>; measurements represent conditions near monitoring sites and <strong>may not represent county-wide air quality</strong>. “ND” values remain missing rather than being converted to zero. '+
  '<a href="'+esc(ds.sourceUrl||'https://www.epa.gov/air-trends/air-quality-cities-and-counties')+'" target="_blank" rel="noopener noreferrer">Official EPA source</a>.</p></section>';
}

function renderLiveEnvironmentTools(stateMode){
 const countyControls=stateMode?
  '<p class="categoryNote">Select a county to query NOAA county climate observations or USGS county monitoring sites. FCC release metadata and AirNow ZIP lookup remain available here.</p>':
  '<div class="liveDataActions"><button type="button" data-live-source="noaa">Load NOAA climate observations</button><button type="button" data-live-source="usgs">Load USGS streamflow observations</button><button type="button" data-live-source="fcc">Load FCC broadband availability</button></div>';
 const fccOnly=stateMode?'<div class="liveDataActions"><button type="button" data-live-source="fcc">Load FCC broadband availability</button></div>':'';
 return '<section class="countyMetricSection liveEnvironmentSection" aria-label="Live environment and infrastructure data">'+
  '<h3 class="countyFactsTitle">Live Environment & Infrastructure</h3>'+
  '<p class="categoryNote">NOAA, USGS and AirNow run only when you ask. FCC county broadband availability comes from the daily stored National Broadband Map snapshot, so selecting a county never triggers an FCC upstream request.</p>'+
  countyControls+fccOnly+
  '<form class="liveAirNowForm" data-airnow-form><label><span>Current AirNow by ZIP</span><input type="text" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" placeholder="ZIP code" aria-label="ZIP code for AirNow current observations"></label><button type="submit">Load current AQI</button></form>'+
  '<div class="liveEnvironmentResult" data-live-result aria-live="polite"><p class="categoryNote">Choose a live source above. AirNow reports nearby reporting-area observations; NOAA and USGS results are station or monitoring-site records, not countywide conditions.</p></div>'+
  '</section>';
}
function liveObservationCard(label,value,meta=''){
 return '<div class="countyFact"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong>'+(meta?'<small>'+esc(meta)+'</small>':'')+'</div>';
}
function renderNoaaLive(payload){
 const rows=Array.isArray(payload?.data?.results)?payload.data.results:[];
 if(!rows.length)return '<p class="categoryNote">NOAA returned no recent GHCN-Daily observations for this county and window. That is not evidence that no weather occurred; station coverage and reporting vary.</p>';
 const names={TMAX:'Daily maximum temperature',TMIN:'Daily minimum temperature',PRCP:'Daily precipitation'};
 const units={TMAX:'°F',TMIN:'°F',PRCP:'in'};
 const cards=rows.slice(0,10).map(row=>{
  const type=String(row?.datatype||'Observation');
  const value=Number(row?.value);
  return liveObservationCard(names[type]||type,Number.isFinite(value)?value.toLocaleString('en-US',{maximumFractionDigits:2})+' '+(units[type]||''):String(row?.value??'Unavailable'),
   [String(row?.date||'').slice(0,10),row?.station].filter(Boolean).join(' · '));
 }).join('');
 return '<h4 class="countyFactsTitle">NOAA NCEI · recent station observations</h4><div class="countyFactGrid">'+cards+
  '</div><p class="countyFactSource">GHCN-Daily observations from stations associated with this county. These are <strong>station-level observations, not a countywide temperature or precipitation estimate</strong>. Recent records can be preliminary or incomplete. <a href="https://www.ncei.noaa.gov/cdo-web/" target="_blank" rel="noopener noreferrer">NOAA Climate Data Online</a>.</p>';
}
function renderUsgsLive(payload){
 const rows=Array.isArray(payload?.data?.features)?payload.data.features:[];
 if(!rows.length)return '<p class="categoryNote">USGS returned no recent daily-mean streamflow observations for monitoring sites tagged to this county. That does not mean the county has no streams or water monitoring.</p>';
 const cards=rows.slice(0,10).map(feature=>{
  const p=feature?.properties||{},value=Number(p.value);
  const label=p.monitoring_location_name||p.monitoring_location_id||'USGS monitoring site';
  return liveObservationCard(label,Number.isFinite(value)?value.toLocaleString('en-US',{maximumFractionDigits:2})+' '+(p.unit_of_measure||''):String(p.value??'Unavailable'),
   [p.time,p.approval_status,p.monitoring_location_id].filter(Boolean).join(' · '));
 }).join('');
 return '<h4 class="countyFactsTitle">USGS Water · current streamflow observations</h4><div class="countyFactGrid">'+cards+
  '</div><p class="countyFactSource">Latest continuous discharge observations (parameter 00060) from USGS monitoring sites associated with this county. These are <strong>monitoring-site measurements, not a countywide water-supply, flood-risk, or drought score</strong>. <a href="https://waterdata.usgs.gov/" target="_blank" rel="noopener noreferrer">USGS Water Data</a>.</p>';
}
function renderAirNowLive(payload){
 const rows=Array.isArray(payload?.data)?payload.data:[];
 if(!rows.length)return '<p class="categoryNote">AirNow returned no current observation for that ZIP within the configured search distance. Try a nearby ZIP if appropriate.</p>';
 const cards=rows.slice(0,8).map(row=>{
  const aqi=Number(row?.AQI),category=row?.Category?.Name||'Category unavailable';
  return liveObservationCard((row?.ParameterName||'Air quality')+' · '+(row?.ReportingArea||'reporting area'),
   Number.isFinite(aqi)?'AQI '+aqi.toLocaleString('en-US'):'AQI unavailable',
   [category,row?.DateObserved,row?.HourObserved!==undefined?String(row.HourObserved).padStart(2,'0')+':00':'',row?.StateCode].filter(Boolean).join(' · '));
 }).join('');
 return '<h4 class="countyFactsTitle">AirNow · current reporting-area observations</h4><div class="countyFactGrid">'+cards+
  '</div><p class="countyFactSource">AirNow observations are preliminary and tied to a reporting area near the ZIP entered. They are <strong>not a countywide annual air-quality measure</strong> and should not be compared directly with the stored EPA annual county statistics above. <a href="https://www.airnow.gov/" target="_blank" rel="noopener noreferrer">AirNow</a>.</p>';
}
function renderFccLive(payload,geoid=''){
 const rich=payload?.data?.county,release=payload?.data?.release,providers=Array.isArray(payload?.data?.providers)?payload.data.providers:[];
 if(rich){
  const coverage=rich.residentialCoveragePct||{};
  const items=[
   ['FCC units in area',rich.totalUnits,'count'],
   ['≥ 25/3 Mbps · all terrestrial',coverage['25_3'],'percent'],
   ['≥ 100/20 Mbps · all terrestrial',coverage['100_20'],'percent'],
   ['≥ 250/25 Mbps · all terrestrial',coverage['250_25'],'percent'],
   ['≥ 1000/100 Mbps · all terrestrial',coverage['1000_100'],'percent'],
   ['Urban units ≥ 100/20 Mbps',rich.urbanResidential100_20Pct,'percent'],
   ['Rural units ≥ 100/20 Mbps',rich.ruralResidential100_20Pct,'percent']
  ].filter(([,value])=>value!==null&&value!==undefined&&value!=='');
  const providerCards=providers.slice(0,8).map(row=>liveObservationCard(
   row.name,
   typeof row.residentialCoveragePct==='number'?row.residentialCoveragePct.toFixed(1)+'%':'Unavailable',
   'Provider-reported residential availability'
  )).join('');
  const date=release?.date||'latest release';
  const parts=String(date).split('-'),version=(parts[1]==='06'?'jun':'dec')+(parts[0]||'2026');
  const areaUrl=/^\d{5}$/.test(String(geoid||''))?
   'https://broadbandmap.fcc.gov/area-summary/fixed?version='+encodeURIComponent(version)+'&geoid='+encodeURIComponent(geoid)+'&type=county':
   'https://broadbandmap.fcc.gov/area-summary/fixed?version='+encodeURIComponent(version);
  return '<h4 class="countyFactsTitle">FCC National Broadband Map · '+esc(rich.name||'county summary')+'</h4>'+
   metricGrid(items)+
   (providerCards?'<h4 class="countyFactsTitle">Top provider-reported residential availability</h4><div class="countyFactGrid">'+providerCards+'</div>':'')+
   '<p class="countyFactSource">FCC National Broadband Map · data as of '+esc(date)+'. Fixed residential percentages above use the FCC Area Summary’s <strong>All Terrestrial</strong> technology group (technology codes 1, 2, 3, 6 and 7). The displayed speed tiers are the FCC map’s published thresholds. <strong>Availability is provider-reported and does not measure actual speed, reliability, affordability, adoption, or customer experience.</strong> Provider percentages can overlap because more than one provider can report service to the same units. '+
   '<a href="'+areaUrl+'" target="_blank" rel="noopener noreferrer">Open this county in the official FCC Area Summary ↗</a>.</p>';
 }
 const raw=payload?.data;
 const rows=Array.isArray(raw)?raw:Array.isArray(raw?.data)?raw.data:[];
 const availability=rows.filter(row=>String(row?.data_type||row?.dataType||'').toLowerCase().includes('availability'));
 const dated=(availability.length?availability:rows).filter(row=>row?.as_of_date||row?.asOfDate)
  .sort((a,b)=>String(b.as_of_date||b.asOfDate).localeCompare(String(a.as_of_date||a.asOfDate)));
 const latest=dated[0],date=latest&&(latest.as_of_date||latest.asOfDate);
 if(!date)return '<p class="categoryNote">The FCC connection responded, but no availability release date could be identified in the returned metadata.</p>';
 const parts=String(date).slice(0,10).split('-'),version=(parts[1]==='06'?'jun':'dec')+(parts[0]||'2026');
 const county=/^\d{5}$/.test(String(geoid||''));
 const areaUrl=county?'https://broadbandmap.fcc.gov/area-summary/fixed?version='+encodeURIComponent(version)+'&geoid='+encodeURIComponent(geoid)+'&type=county':
  'https://broadbandmap.fcc.gov/area-summary/fixed?version='+encodeURIComponent(version);
 return '<h4 class="countyFactsTitle">FCC National Broadband Map · latest availability release</h4>'+
  '<div class="countyFactGrid">'+liveObservationCard('Availability data as of',String(date).slice(0,10),'National Broadband Map release metadata')+'</div>'+
  '<p class="countyFactSource">This is <strong>release metadata</strong>, not a county broadband percentage. Select a county to load the FCC Area Summary’s actual county coverage metrics. FCC availability describes where providers report service is available; <strong>availability does not measure actual network performance, affordability, adoption, or service quality</strong>. '+
  '<a href="'+areaUrl+'" target="_blank" rel="noopener noreferrer">'+(county?'Open this county in the official FCC Area Summary':'Open FCC Area Summary')+' ↗</a>.</p>';
}
async function fetchLiveEnvironment(path){
 const response=await fetch(GATEWAY+path,{headers:{Accept:'application/json'},credentials:'omit',signal:AbortSignal.timeout(18000)});
 let payload={};
 try{payload=await response.json();}catch(_){}
 if(!response.ok)throw Error(payload?.error||'Live source HTTP '+response.status);
 return payload;
}
async function fetchFccBroadbandSnapshot(){
 if(!fccBroadbandSnapshotPromise)fccBroadbandSnapshotPromise=fetch('assets/data/county/fcc-broadband-availability.json',{
  headers:{Accept:'application/json'},credentials:'same-origin',cache:'no-cache'
 }).then(async response=>{
  if(!response.ok)throw Error('Stored FCC snapshot HTTP '+response.status);
  const payload=await response.json();
  if(payload?.source!=='FCC National Broadband Map'||!payload?.counties)throw Error('Stored FCC snapshot is invalid');
  return payload;
 }).catch(error=>{fccBroadbandSnapshotPromise=null;throw error;});
 return fccBroadbandSnapshotPromise;
}
function wireLiveEnvironment(state,stateMode,selected){
 const section=document.querySelector('#countyFacts .liveEnvironmentSection');
 if(!section)return;
 const result=section.querySelector('[data-live-result]');
 let generation=0;
 const write=(html,turn)=>{if(result?.isConnected&&turn===generation)result.innerHTML=html;};
 const load=async(source,path,renderer)=>{
  const turn=++generation;
  write('<p class="categoryNote">Loading '+esc(source)+'…</p>',turn);
  try{write(renderer(await fetchLiveEnvironment(path)),turn);}
  catch(error){write('<p class="categoryNote">'+esc(source)+' could not be loaded right now: '+esc(error?.message||'request failed')+'</p>',turn);}
 };
 section.querySelector('[data-live-source="noaa"]')?.addEventListener('click',()=>load('NOAA','/api/noaa?county='+encodeURIComponent(selected)+'&days=30&limit=20',renderNoaaLive));
 section.querySelector('[data-live-source="usgs"]')?.addEventListener('click',()=>load('USGS','/api/usgs?county='+encodeURIComponent(selected)+'&limit=20',renderUsgsLive));
 section.querySelector('[data-live-source="fcc"]')?.addEventListener('click',async()=>{
  const county=/^\d{5}$/.test(String(selected||''));
  if(!county){
   load('FCC broadband metadata','/api/fcc_broadband',payload=>renderFccLive(payload,selected));
   return;
  }
  const turn=++generation;
  write('<p class="categoryNote">Loading stored FCC county broadband availability…</p>',turn);
  try{
   const snapshot=await fetchFccBroadbandSnapshot(),row=snapshot?.counties?.[selected];
   if(!row)throw Error('No stored FCC county row is available for this geography');
   write(renderFccLive({data:{
    release:{date:snapshot.releaseDate,label:snapshot.releaseLabel,processUuid:snapshot.processUuid},
    county:{geoid:selected,...row},
    providers:[]
   }},selected),turn);
  }catch(error){
   write('<p class="categoryNote">FCC county broadband availability could not be loaded right now: '+esc(error?.message||'request failed')+'</p>',turn);
  }
 });
 section.querySelector('[data-airnow-form]')?.addEventListener('submit',event=>{
  event.preventDefault();
  const input=event.currentTarget.querySelector('input'),zip=String(input?.value||'').trim();
  if(!/^\d{5}$/.test(zip)){write('<p class="categoryNote">Enter a five-digit ZIP code for the AirNow lookup.</p>',++generation);return;}
  load('AirNow','/api/airnow?zip='+encodeURIComponent(zip),renderAirNowLive);
 });
}

function renderFederalMoney(data,state,stateMode,selected){
 const ds=data?.federalMoney;
 if(!ds?.counties||!ds?.states)return '<p class="categoryNote">Federal spending data is still loading or has not been refreshed yet.</p>';
 const row=stateMode?ds.states?.[state.fips]:ds.counties?.[selected];
 if(!row||typeof row.obligations!=='number')return '<p class="categoryNote">No stored USAspending county obligation figure is available for this geography.</p>';
 const heading=stateMode?'Federal prime award obligations in '+state.name:'Federal prime award obligations in this county';
 const period=(ds.period?.start&&ds.period?.end)?formatAtlasDate(ds.period.start)+' – '+formatAtlasDate(ds.period.end):'latest stored 24-month window';
 const metrics=[['Federal prime award obligations',row.obligations,'currency']];
 if(stateMode&&Number.isFinite(row.countyCount))metrics.push(['Counties represented in state total',row.countyCount,'count']);
 return '<section class="countyMetricSection federalMoneySection" aria-label="Federal award obligations">'+
  '<h3 class="countyFactsTitle">'+esc(heading)+' · USAspending.gov</h3>'+
  metricGrid(metrics)+
  '<p class="countyFactSource">Place of performance · '+esc(period)+'. These are federal prime award obligations (government commitments), not household income, not a household benefit, and not a measure of total local economic impact. '+
  '<a href="'+esc(ds.sourceUrl||'https://www.usaspending.gov/')+'" target="_blank" rel="noopener noreferrer">USAspending source</a>.</p></section>';
}
function countyTabBody(tab,data,base,state,county,stateMode,selected){
 if(tab==='representation'){
  const pieces=[
   renderStatePoliticalControl(state,stateMode),
   renderCongressionalDelegation(data,state,stateMode),
   renderOpenStates(data,state,stateMode),
   renderHouseVotes(data,state,stateMode),
   renderBillCommons(data,state,stateMode),
   renderDataCollectionStatus(data,state)
  ].filter(Boolean);
  return pieces.join('')||'<p class="categoryNote">Representation data is still collecting for this state.</p>';
 }
 if(tab==='housing')return categorySections(data,stateMode?'state':'county',selected,['housing'])+
  renderHousingFinance(data,state,stateMode)+renderFdicBankingAccess(data,base,state,stateMode,selected);
 if(tab==='economy')return categorySections(data,stateMode?'state':'county',selected,['jobs','income'])+
  renderBlsLaborMarket(data,stateMode,selected)+renderBeaIncome(data,stateMode,selected)+renderFredEconomicContext();
 if(tab==='health')return categorySections(data,stateMode?'state':'county',selected,['healthcare'])+
  renderCdcPlaces(data,stateMode?'state':'county',selected)+renderCmsPartB(data,state,stateMode,base);
 if(tab==='community')return categorySections(data,stateMode?'state':'county',selected,['education','families']);
 if(tab==='infrastructure')return categorySections(data,stateMode?'state':'county',selected,['infrastructure'])+
  stateElectricityPanel(data,state)+renderEpaCountyAirQuality(data,state,stateMode,selected)+renderLiveEnvironmentTools(stateMode);
 if(tab==='federal')return renderFederalMoney(data,state,stateMode,selected);
 const control=renderStatePoliticalControl(state,stateMode);
 if(stateMode){
  const avg=window.POLITICS_GEO_STATS.getStateAverages(data,state.fips).overview;
  const vals=[
   ['Average county population',avg.avgCountyPopulation,'count'],
   ['Average county median household income',avg.avgCountyMedianHouseholdIncome,'currency'],
   ['Average county poverty rate',avg.avgCountyPovertyRate,'percent'],
   ['Average county median gross rent',avg.avgCountyMedianGrossRent,'currency']
  ];
  return control+
   '<p class="categoryNote">Equal-weight arithmetic averages of county figures—not population-weighted statewide estimates.</p>'+
   '<div class="countyFactsTitle">Statewide view · County averages</div>'+metricGrid(vals)+
   '<p class="countyFactSource">Census ACS '+esc(String(base.year||2024))+
   ' five-year estimates (2020–2024). Use the tabs above to inspect the underlying policy categories.</p>';
 }
 const row=base.counties[selected];
 if(!row)return control+'<p class="categoryNote">This county is not in the current stored Census snapshot.</p>';
 return control+'<div class="countyFactsTitle">County conditions</div>'+
  metricGrid(CORE_FIELDS.map(([key,label,unit])=>[label,row[key],unit]))+
  '<p class="countyFactSource">Source: U.S. Census ACS '+esc(String(base.year||2024))+' five-year estimates (2020–2024). '+
  '<a href="'+esc(base.sourceUrl||'https://api.census.gov/data/2024/acs/acs5')+'" target="_blank" rel="noopener noreferrer">Official data</a>.</p>';
}
function renderCard(){
 const card=$('selectedCard'),county=counties.get(sel.fips),state=sabbr[sel.abbr];
 if(!state){lastCardSelection=null;lastRenderedTab=null;card.hidden=true;return;}
 const selectionKey=sel.abbr+'|'+(sel.fips||'');
 const selectionChanged=selectionKey!==lastCardSelection;
 const priorScroll=card.scrollTop;
 const liveSelector=activeCountyTab==='economy'?'.fredEconomicSection':activeCountyTab==='infrastructure'?'.liveEnvironmentSection':null;
 const previousLive=!selectionChanged&&lastRenderedTab===activeCountyTab&&liveSelector?card.querySelector(liveSelector):null;
 const focusedTab=card.contains(document.activeElement)?document.activeElement?.dataset?.countyTab:null;
 const sameRepresentation=!selectionChanged&&activeCountyTab==='representation'&&lastRenderedTab===activeCountyTab;
 const priorRoster=sameRepresentation?card.querySelector('.countyRoster'):null;
 const focus=priorRoster?.contains(document.activeElement)?document.activeElement:null;
 const openLists=sameRepresentation?new Set(Array.from(card.querySelectorAll('details[data-extra][open]'),e=>e.dataset.extra)):new Set();
 if(selectionChanged){
  activeCountyTab='overview';
  window.POLITICS_COUNTY_CACHE?.loadOpenStates?.(state.abbr);
  window.POLITICS_COUNTY_CACHE?.loadBills?.(state.abbr);
 }
 lastCardSelection=selectionKey;
 const data=window.POLITICS_COUNTY_CACHE?.get();
 const base=data?.core||null;
 const stateMode=!county;
 const selected=stateMode?state.fips:sel.fips;
 const restoreCardScroll=()=>{card.scrollTop=selectionChanged?0:priorScroll;if(focusedTab)card.querySelector('[data-county-tab="'+focusedTab+'"]')?.focus({preventScroll:true});};
 card.hidden=false;
 card.innerHTML='<button class="cardClose" type="button" aria-label="'+(stateMode?'Return to U.S. map':'Return to state averages')+'">×</button>'+
  '<div class="countyName">'+esc(stateMode?state.name:model.countyName(county))+'</div>'+
  '<div class="cardSub">'+(stateMode?'State-level overview · Selected state boundary':esc(state.name)+' · FIPS '+esc(sel.fips))+'</div>'+
  countyTabs()+
  '<div id="countyFacts" class="countyFacts" role="tabpanel" aria-live="polite"></div>';
 card.querySelector('.cardClose').onclick=()=>stateMode?goHome():(sel.fips=null,render());
 card.querySelectorAll('[data-county-tab]').forEach(button=>button.addEventListener('click',()=>{
  activeCountyTab=button.dataset.countyTab;
  if(activeCountyTab==='representation')window.POLITICS_COUNTY_CACHE?.loadLegislators?.(state.abbr);
  renderCard();card.scrollTop=0;
 }));
 const target=$('countyFacts');
 if(!base?.counties&&!['representation','federal'].includes(activeCountyTab)){
  target.innerHTML='<p class="categoryNote">'+(window.POLITICS_COUNTY_CACHE?.status==='error'?
   'Saved Census statistics could not be loaded.':'Loading stored public data…')+'</p>';
  restoreCardScroll();return;
 }
 target.innerHTML=countyTabBody(activeCountyTab,data,base,state,county,stateMode,selected);
 lastRenderedTab=activeCountyTab;
 if(activeCountyTab==='representation'){
  const current=target.querySelector('.countyRoster');
  if(current&&priorRoster&&priorRoster.dataset.roster===state.abbr){
   current.replaceWith(priorRoster);focus?.focus({preventScroll:true});
  }else window.POLITICS_REPRESENTATION?.wire(current,data?.legislators?.[state.abbr]);
  for(const e of target.querySelectorAll('details[data-extra]'))if(openLists.has(e.dataset.extra))e.open=true;
  target.querySelector('.rosterRetry')?.addEventListener('click',()=>{
   window.POLITICS_COUNTY_CACHE?.loadLegislators?.(state.abbr);renderCard();
  });
 }
 if(previousLive&&liveSelector&&target.querySelector(liveSelector))target.querySelector(liveSelector).replaceWith(previousLive);
 else if(activeCountyTab==='infrastructure')wireLiveEnvironment(state,stateMode,selected);
 else if(activeCountyTab==='economy')wireFredEconomicContext();
 restoreCardScroll();
}

function selectState(abbr){
  if(!sabbr[abbr])return;
  busy=false;sel.abbr=abbr;sel.fips=null;hideTip();render({fade:true});
}
function selectCounty(fips){
  if(!counties.has(fips))return;
  const state=sfips[fips.slice(0,2)];
  if(!state)return;
  busy=false;sel.abbr=state.abbr;sel.fips=fips;hideTip();render();
}
function goHome(){busy=false;sel.abbr=null;sel.fips=null;hideTip();render({fade:true});}
function renderSearch(){
  const box=$('mapResults'),q=$('mapSearch').value;
  const hits=model.search(q,states,countyFeatures,sfips);
  box._hits=hits;box.hidden=q.trim().length<2;
  box.innerHTML=hits.length?hits.map((h,i)=>
    '<button type="button" class="listItem" data-index="'+i+'"><b>'+esc(h.type==='state'?h.name:(h.fullName||h.name+' County'))+'</b>'+
    '<span class="pill">'+(h.type==='state'?'State':esc(h.stateName)+' · '+h.fips)+'</span></button>'
  ).join(''):'<div class="muted" style="padding:12px">No matching states or counties</div>';
}
$('mapSearch').addEventListener('input',renderSearch);
$('mapSearch').addEventListener('keydown',e=>{
  if(e.key==='Escape')$('mapResults').hidden=true;
  if(e.key==='Enter')$('mapResults').querySelector('.listItem')?.click();
});
$('mapResults').addEventListener('click',e=>{
  const btn=e.target.closest('[data-index]');
  if(!btn)return;
  const hit=$('mapResults')._hits[Number(btn.dataset.index)];
  $('mapResults').hidden=true;$('mapSearch').value='';
  if(hit.type==='state')selectState(hit.abbr);else selectCounty(hit.fips);
});
$('backBtn').onclick=goHome;
$('crumbClear').onclick=goHome;
document.addEventListener('click',e=>{if(!e.target.closest('.mapToolbar'))$('mapResults').hidden=true;});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sel.fips){sel.fips=null;render();}});
document.addEventListener('mousemove',e=>{const glow=$('cursorGlow');glow.style.left=e.clientX+'px';glow.style.top=e.clientY+'px';});
window.addEventListener('resize',()=>{if(!busy)render();});
window.addEventListener('hashchange',()=>{
  const next=model.parseHash(location.hash,states,counties);
  sel.abbr=next.abbr;sel.fips=next.fips;busy=false;render();
});
try{
  initGeo();$('loading').hidden=true;
  const initial=model.parseHash(location.hash,states,counties);
  sel.abbr=initial.abbr;sel.fips=initial.fips;
  render();
  window.__politicsMap={sel,selectState,selectCounty,goHome,search:q=>model.search(q,states,countyFeatures,sfips)};
  window.addEventListener('politics-county-snapshot-ready',()=>{if(sel.abbr)renderCard();});

}catch(err){
  $('loading').textContent='Unable to load map geometry';
  $('mapLabel').textContent=err.message;
  console.error(err);
}
})();
