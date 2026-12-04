const CLIENT_SEARCH_ALIASES={
 'AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE':['AIPAC']
};

export function matchesClientSearch(row,query){
 const q=String(query||'').trim().toLowerCase();
 if(!q)return true;
 const aliases=CLIENT_SEARCH_ALIASES[String(row?.name||'').toUpperCase()]||[];
 return [
  row?.name,row?.description,row?.state,row?.country,
  ...(row?.issues||[]),...(row?.registrants||[]),...aliases
 ].some(value=>String(value||'').toLowerCase().includes(q));
}
