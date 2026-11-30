/**
 * Corridor layout: political parties are on opposite walls, all candidates
 * are present, and independent/other parties occupy a distinct final section.
 * Geometry stays in the original Galiyaara renderer.
 */
export function classifyParty(party){
 const value=String(party||'').trim().toLowerCase().replace(/[_\s]+/g,' ');
 const dem=/(?:^|[^a-z])dem(?:$|[^a-z])|democrat|democratic|democratic-farmer-labor|dfl\b/.test(value);
 const rep=/(?:^|[^a-z])rep(?:$|[^a-z])|republican|(?:^|[^a-z])gop(?:$|[^a-z])/.test(value);
 if(dem&&rep)return 'other';
 if(dem)return 'democratic';
 if(rep)return 'republican';
 return 'other';
}

/**
 * Office sections are contiguous along the hall. Within each section Democrats
 * remain on the left wall, Republicans on the right, and shorter party rosters
 * are spread across the section so both walls stay visually populated.
 */
function officeSection(person){
 const value=String(person?.office||'').toLowerCase().replace(/[-_]+/g,' ');
 if(/\bpresident\b/.test(value))return 'president';
 if(/\bgovernor\b/.test(value))return 'governor';
 if(/\bsenat(?:e|or)\b/.test(value))return 'senate';
 if(/\b(?:house|representative|delegate|resident commissioner)\b/.test(value))return 'house';
 return 'other';
}
const SECTION_ORDER=['president','governor','senate','house','other'];

export function arrangeCorridor(people){
 const input=(Array.isArray(people)?people:[]).filter(person=>person&&person.slug);
 const positions=[];
 let offset=0;
 for(const section of SECTION_ORDER){
  const rows=input.filter(person=>officeSection(person)===section);
  if(!rows.length)continue;
  const democrats=[],republicans=[],others=[];
  for(const person of rows){
   const wing=classifyParty(person.party);
   if(wing==='democratic')democrats.push(person);
   else if(wing==='republican')republicans.push(person);
   else others.push(person);
  }
  const mainBays=Math.max(democrats.length,republicans.length);
  const spreadParty=(partyRows,side,wing)=>{
   if(!partyRows.length)return;
   if(partyRows.length===1){
    positions.push({...partyRows[0],side,bay:offset+Math.floor(Math.max(0,mainBays-1)/2),wing,section});
    return;
   }
   const span=Math.max(0,mainBays-1);
   partyRows.forEach((person,i)=>{
    const bay=offset+Math.round(i*span/(partyRows.length-1));
    positions.push({...person,side,bay,wing,section});
   });
  };
  spreadParty(democrats,-1,'democratic');
  spreadParty(republicans,1,'republican');
  for(let i=0;i<others.length;i++){
   positions.push({...others[i],side:i%2?-1:1,bay:offset+mainBays+Math.floor(i/2),wing:'other',section});
  }
  offset+=mainBays+Math.ceil(others.length/2);
 }
 positions.sort((a,b)=>a.bay-b.bay||a.side-b.side);
 return positions;
}
