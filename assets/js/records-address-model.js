/* Use only the requested Census geography and a single, consistent match. */
(function(root){
'use strict';
function district(payload,state){
 const matches=payload?.result?.addressMatches;
 if(!Array.isArray(matches)||matches.length!==1)return null;
 const geo=matches[0]?.geographies;
 if(!geo||!Array.isArray(geo.States)||geo.States.length!==1)return null;
 const region=geo.States[0];
 if(!region||region.STUSAB!==state)return null;
 const districts=geo['119th Congressional Districts'];
 if(!Array.isArray(districts)||districts.length!==1)return null;
 const row=districts[0];
 if(!row||(row.CDSESSN!=null&&String(row.CDSESSN)!=='119'))return null;
 // ACS2025_Current supplies a four-digit GEOID, including leading zeroes,
 // rather than CD119. Cross-check the prefix and any explicit district.
 const known=root.GEO_STATES?.find(s=>s.abbr===state)?.fips;
 const prefixes=[known,region.STATE,region.GEOID,row.STATE].filter(x=>x!=null).map(String);
 if(prefixes.some(x=>!/^\d{2}$/.test(x)||x!==prefixes[0]))return null;
 let raw=String(row.CD119??'');
 if(row.GEOID!=null){
  const id=String(row.GEOID);
  if(!/^\d{4}$/.test(id)||(prefixes.length&&id.slice(0,2)!==prefixes[0]))return null;
  if(row.CD119!=null&&raw!==id.slice(2))return null;
  if(!raw){
   if(!(known||region.STATE||region.GEOID))return null;
   raw=id.slice(2);
  }
 }
 if(!/^\d{2}$/.test(raw))return null;
 const number=Number(raw);
 if(state==='DC')return number===98?0:null;
 if(['AK','DE','ND','SD','VT','WY'].includes(state))return number===0?0:null;
 return number>=1&&number<=52?number:null;
}
root.POLITICS_ADDRESS_MODEL=Object.freeze({district});
})(typeof window!=='undefined'?window:globalThis);
