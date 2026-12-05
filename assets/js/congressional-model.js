/* Congressional Atlas geographic and representative matching contracts.
 * Independent of the existing county map and county aggregation logic. */
(function(root){
'use strict';
const CENSUS='https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Legislative/MapServer/';
const LAYERS=Object.freeze({
 house:{id:0,label:'U.S. House districts',vintage:'120th Congress · 2026 boundaries',codeLength:2},
 stateSenate:{id:9,label:'State Senate districts',vintage:'2024 district boundaries',codeLength:3},
 stateHouse:{id:10,label:'State House / Assembly districts',vintage:'2024 district boundaries',codeLength:3}
});
function censusUrl(layer,stateFips){
 if(!LAYERS[layer]||!/^[0-9]{2}$/.test(String(stateFips))||String(stateFips)==='00')return null;
 const params={
  where:"STATE='"+stateFips+"'",outFields:'GEOID,BASENAME,STATE',
  outSR:'4326',geometryPrecision:'4',returnGeometry:'true',f:'geojson'
 };
 return CENSUS+LAYERS[layer].id+'/query?'+
  Object.entries(params).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');
}
function districtCode(props,layer){
 const size=LAYERS[layer]?.codeLength;
 if(!size)return null;
 const id=String(props?.GEOID||'');
 if(id.length!==size+2)return null;
 const suffix=id.slice(2);
 const basename=String(props?.BASENAME||'').trim();
 if(suffix==='ZZZ'||/not defined/i.test(basename))return null;
 if(/^[0-9]+$/.test(suffix))return suffix;
 if(['stateSenate','stateHouse'].includes(layer)&&/^[A-Za-z0-9-]+$/.test(suffix)){
  // Census encodes Alaska/MD-style alphanumeric districts with leading zero
  // padding, while Vermont uses the compact suffix itself (ADD, A-1, etc.).
  return suffix.replace(/^0+(?=[A-Za-z0-9])/,'')||suffix;
 }
 if(['stateSenate','stateHouse'].includes(layer)&&/^[A-Za-z0-9-]+$/.test(basename))return basename;
 return null;
}
function districtAliases(props,layer){
 const canonical=districtCode(props,layer),id=String(props?.GEOID||''),base=String(props?.BASENAME||'').trim();
 const suffix=id.length>2?id.slice(2):'';
 const semantic=base.toUpperCase().replace(/\s+/g,'_').replace(/_0+(\d+)$/,'_$1');
 return [...new Set([canonical,suffix,base,semantic].filter(Boolean))];
}
function liveTerm(person,asOf){
 const terms=person?.terms||[];
 return [...terms].reverse().find(x=>x?.start<=asOf&&(!x.end||asOf<x.end));
}
function federalMembers(people,state,type,district,asOf){
 if(!Array.isArray(people)||!/^[A-Z]{2}$/.test(state))return [];
 const chamber=type==='house'?'rep':'sen';
 return people.map(person=>{
  const term=liveTerm(person,asOf);
  if(!term||term.type!==chamber||term.state!==state)return null;
  if(type==='house'&&Number(term.district)!==Number(district))return null;
  return {name:person.name?.official_full||[person.name?.first,person.name?.last].filter(Boolean).join(' '),
   party:term.party||'Not listed',district:term.district??null,
   bioguide:person.id?.bioguide||'',start:term.start,end:term.end};
 }).filter(x=>x?.name);
}
function stateLawmakerMatches(people,layer,code){
 if(!Array.isArray(people)||!LAYERS[layer])return [];
 const wanted=Number(code);
 return people.filter(p=>{
  const role=p.current_role||{};
  const title=String(role.title||'').toLowerCase();
  const upper=role.org_classification==='upper'||/senator|senate/.test(title);
  const lower=role.org_classification==='lower'||/representative|assembly|delegate/.test(title);
  return Number(role.district)===wanted&&(layer==='stateSenate'?upper:lower);
 });
}

// GeoJSON follows RFC 7946 (CCW exterior), while D3's spherical geoPath
// considers clockwise rings to be the polygon interior. If left unchanged,
// each congressional district becomes a near-global filled rectangle.
// Ensure each exterior is clockwise and each hole counterclockwise.
// Never mutate the received Census coordinates or property records.
function signedRingArea(ring){
 if(!Array.isArray(ring)||ring.length<3)return 0;
 let sum=0;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  if(!Array.isArray(a)||!Array.isArray(b))return 0;
  sum+=a[0]*b[1]-b[0]*a[1];
 }
 return sum/2;
}
function rewindRing(ring,outer){
 if(!Array.isArray(ring))return ring;
 const area=signedRingArea(ring);
 // Negative shoelace area means clockwise in geographic lon/lat coordinates.
 return ((outer&&area>0)||(!outer&&area<0))?ring.slice().reverse():ring.slice();
}
function rewindPolygon(polygon){
 return polygon.map((ring,index)=>rewindRing(ring,index===0));
}
function rewindForD3(collection){
 if(collection?.type!=='FeatureCollection'||!Array.isArray(collection.features))return collection;
 return {...collection,features:collection.features.map(feature=>{
  const geometry=feature?.geometry;
  if(!geometry)return feature;
  let coords;
  if(geometry.type==='Polygon')coords=rewindPolygon(geometry.coordinates);
  else if(geometry.type==='MultiPolygon')coords=geometry.coordinates.map(rewindPolygon);
  else return feature;
  return {...feature,geometry:{...geometry,coordinates:coords}};
 })};
}


/* Hawaii district boundaries include far-flung Northwestern Hawaiian Islands.
 * Give those islands an honest separate inset while fitting the inhabited main
 * islands in the primary viewport. Never discard, alter, or merge boundaries.
 * The split is applied ONLY at rendering time to the existing cached GeoJSON.
 */
function splitHawaiiIslands(collection){
 const main=[],northwest=[];
 function append(target,feature,polygons){
  if(!polygons.length)return;
  target.push({...feature,geometry:polygons.length===1
   ?{type:'Polygon',coordinates:polygons[0]}
   :{type:'MultiPolygon',coordinates:polygons}});
 }
 for(const feature of collection.features||[]){
  const geo=feature.geometry;
  if(!geo||!['Polygon','MultiPolygon'].includes(geo.type))continue;
  const polys=geo.type==='Polygon'?[geo.coordinates]:geo.coordinates;
  const a=[],b=[];
  for(const polygon of polys){
   const outer=polygon[0];
   if(!Array.isArray(outer)||outer.length<3)continue;
   // Main populated island chain; Nihoa/Necker and western atolls go in inset.
   let minLongitude=Infinity,maxLatitude=-Infinity;
   for(const point of outer){minLongitude=Math.min(minLongitude,point[0]);maxLatitude=Math.max(maxLatitude,point[1]);}
   (minLongitude>-161.5&&maxLatitude<23?a:b).push(polygon);
  }
  append(main,feature,a);
  append(northwest,feature,b);
 }
 return {main:{type:'FeatureCollection',features:main},
         northwest:{type:'FeatureCollection',features:northwest}};
}

/* Keep one at-large district visually distinct from a blank/oversized square. */
function districtViewport(width,height,count){
 const w=Math.max(200,Number(width)||200),h=Math.max(200,Number(height)||200);
 // Single-district states are surrounded by more context; geography is not distorted.
 const x=count===1?.20:.075,y=count===1?.17:.085;
 return [[Math.round(w*x),Math.round(h*y)],[Math.round(w*(1-x)),Math.round(h*(1-y))]];
}
function electionDistrictKey(code){
 const raw=String(code??'').trim();
 if(/^\d+$/.test(raw))return String(Number(raw));
 return raw.toUpperCase();
}
function districtDisplayName(layer,code){
 if(layer==='house'&&String(code)==='00')return 'At-large';
 if(layer==='house'&&String(code)==='98')return 'At-large delegate';
 const raw=String(code??'').trim();
 if(/^[A-Za-z]+$/.test(raw))return 'District '+raw.toUpperCase();
 const value=Number(raw);
 return Number.isInteger(value)&&value>=0?'District '+value:'District';
}

root.CONGRESSIONAL_MODEL=Object.freeze({LAYERS,censusUrl,districtCode,districtAliases,electionDistrictKey,federalMembers,stateLawmakerMatches,rewindForD3,splitHawaiiIslands,districtViewport,districtDisplayName});
})(typeof window!=='undefined'?window:globalThis);
