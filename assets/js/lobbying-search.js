const CLIENT_SEARCH_ALIASES={
 'AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE':['AIPAC']
};

// Some public descriptions contain an encoded zero-width space or a
// literal ampersand entity. Decode only these artifacts, never HTML.
export function displayText(value){
 return String(value??'').replace(/&#226;€‹|\u200b/g,'').replace(/&amp;/gi,'&');
}

export function matchesClientSearch(row,query){
 const q=String(query||'').trim().toLowerCase();
 if(!q)return true;
 const aliases=CLIENT_SEARCH_ALIASES[String(row?.name||'').toUpperCase()]||[];
 return [
  row?.name,row?.description,row?.state,row?.country,
  ...(row?.issues||[]),...(row?.registrants||[]),...aliases
 ].some(value=>displayText(value).toLowerCase().includes(q));
}
