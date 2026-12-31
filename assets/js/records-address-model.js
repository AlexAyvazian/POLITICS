/* Use only the requested Census geography and a single, consistent match. */
(function(root){
'use strict';
// 2020 apportionment applies to both terms. Keep in sync with the House
// geography manifest; a valid four-digit GEOID alone can name a nonexistent seat.
const seats=Object.freeze({
 AL:7,AK:1,AZ:9,AR:4,CA:52,CO:8,CT:5,DE:1,FL:28,GA:14,
 HI:2,ID:2,IL:17,IN:9,IA:4,KS:4,KY:6,LA:6,ME:2,MD:8,
 MA:9,MI:13,MN:8,MS:4,MO:8,MT:2,NE:3,NV:4,NH:2,NJ:12,
 NM:3,NY:26,NC:14,ND:1,OH:15,OK:5,OR:6,PA:17,RI:2,SC:7,
 SD:1,TN:9,TX:38,UT:4,VT:1,VA:11,WA:10,WV:2,WI:8,WY:1
});
function district(payload,state,term=119){
 if(term!==119&&term!==120)return null;
 const matches=payload?.result?.addressMatches;
 if(!Array.isArray(matches)||matches.length!==1)return null;
 const geo=matches[0]?.geographies;
 if(!geo||!Array.isArray(geo.States)||geo.States.length!==1)return null;
 const region=geo.States[0];
 if(!region||region.STUSAB!==state)return null;
 const districts=geo[term===119?'119th Congressional Districts':'120th Congressional Districts'];
 if(!Array.isArray(districts)||districts.length!==1)return null;
 const row=districts[0];
 if(!row||(row.CDSESSN!=null&&String(row.CDSESSN)!==String(term)))return null;
 if(row[term===119?'CD120':'CD119']!=null)return null;
 // ACS2025_Current supplies a four-digit GEOID, including leading zeroes,
 // rather than CD119. Cross-check the prefix and any explicit district.
 const known=root.GEO_STATES?.find(s=>s.abbr===state)?.fips;
 const prefixes=[known,region.STATE,region.GEOID,row.STATE].filter(x=>x!=null).map(String);
 if(prefixes.some(x=>!/^\d{2}$/.test(x)||x!==prefixes[0]))return null;
 const field=row['CD'+term];
 let raw=String(field??'');
 if(row.GEOID!=null){
  const id=String(row.GEOID);
  if(!/^\d{4}$/.test(id)||(prefixes.length&&id.slice(0,2)!==prefixes[0]))return null;
  if(field!=null&&raw!==id.slice(2))return null;
  if(!raw){
   if(!(known||region.STATE||region.GEOID))return null;
   raw=id.slice(2);
  }
 }
 if(!/^\d{2}$/.test(raw))return null;
 const number=Number(raw);
 if(state==='DC')return number===98?0:null;
 if(seats[state]===1)return number===0?0:null;
 return number>=1&&number<=seats[state]?number:null;
}
root.POLITICS_ADDRESS_MODEL=Object.freeze({district});
})(typeof window!=='undefined'?window:globalThis);
