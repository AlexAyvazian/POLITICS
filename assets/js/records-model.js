/* Civic records: pure joins. Never infer a missing vote, affiliation, or donor. */
(function(root){
'use strict';
function members(roster){
 const list=[];
 for(const [state,entries] of Object.entries(roster?.states||{})){
  for(const p of entries?.house||[]){
   if(/^[A-Z][0-9]{6}$/.test(String(p.bioguide||'')))
    list.push({...p,state,chamber:'House'});
  }
  for(const p of entries?.senators||[]){
   if(/^[A-Z][0-9]{6}$/.test(String(p.bioguide||'')))
    list.push({...p,state,chamber:'Senate'});
  }
 }
 return list.sort((a,b)=>String(a.name).localeCompare(String(b.name)));
}
function states(items){
 return (Array.isArray(items)?items:[])
  .filter(x=>x&&typeof x.abbr==='string'&&x.name)
  .slice().sort((a,b)=>a.name.localeCompare(b.name));
}
function delegation(all,state){
 const selected=(Array.isArray(all)?all:[]).filter(p=>p.state===state);
 const senate=selected.filter(p=>p.chamber==='Senate').sort((a,b)=>a.name.localeCompare(b.name));
 const house=selected.filter(p=>p.chamber==='House').sort((a,b)=>Number(a.district)-Number(b.district)||a.name.localeCompare(b.name));
 return {senate,house};
}
function getMember(all,id){return all.find(m=>m.bioguide===id)||null;}
function senateCast(vote,member){
 if(!vote?.members||!member?.name||!member?.state)return null;
 const surname=String(member.name).trim().split(/\s+/).at(-1).replace(/[^\p{L}'-]/gu,'').toLowerCase();
 const matches=vote.members.filter(m=>String(m.state).toUpperCase()===member.state.toUpperCase()
  &&String(m.lastName||'').toLowerCase().replace(/[^\p{L}'-]/gu,'')===surname);
 return matches.length===1?matches[0].cast:null;
}
function memberVotes(snapshot,member){
 if(!Array.isArray(snapshot?.votes)||!member)return [];
 // The per-member static Voteview cache is keyed by Bioguide and already
 // records each actual cast. Reject a wrong member file, don't guess.
 if(snapshot.bioguide){
  return snapshot.bioguide===member.bioguide&&snapshot.chamber===member.chamber?
    snapshot.votes.filter(v=>typeof v.cast==='string'&&v.cast&&Number.isInteger(v.roll))
     .slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))||Number(b.roll)-Number(a.roll)):[];
 }
 const results=[];
 for(const record of snapshot.votes){
  const cast=member.chamber==='House'?record.members?.[member.bioguide]:member.chamber==='Senate'?senateCast(record,member):null;
  if(typeof cast==='string'&&cast)results.push({...record,cast});
 }
 return results.sort((a,b)=>Number(b.year)-Number(a.year)||Number(b.roll)-Number(a.roll));
}
function countVotes(votes){
 const counts={Yea:0,Nay:0,Present:0,'Not Voting':0};
 for(const x of votes)if(Object.hasOwn(counts,x.cast))counts[x.cast]++;
 return counts;
}
function voteDistribution(votes){
 const result={yes:0,no:0,other:0,absent:0,total:0};
 for(const vote of Array.isArray(votes)?votes:[]){
  const cast=vote?.cast;
  if(['Yea','Aye','Paired Yea','Announced Yea'].includes(cast))result.yes++;
  else if(['Nay','No','Paired Nay','Announced Nay'].includes(cast))result.no++;
  else if(cast==='Present')result.other++;
  else if(cast==='Not Voting')result.absent++;
  else continue;
  result.total++;
 }
 return result;
}
const billTypes=Object.freeze({
 HR:'house-bill',S:'senate-bill',HRES:'house-resolution',SRES:'senate-resolution',
 HJRES:'house-joint-resolution',SJRES:'senate-joint-resolution',
 HCONRES:'house-concurrent-resolution',SCONRES:'senate-concurrent-resolution'
});
function billId(value){
 const match=String(value??'').trim().toUpperCase().replace(/[.\s]/g,'').match(/^([A-Z]+)([1-9]\d{0,5})$/);
 return match&&Object.hasOwn(billTypes,match[1])?{type:match[1],number:match[2]}:null;
}
function publicBillUrl(bill){
 if(Number(bill?.congress)!==119||!/^\d+$/.test(String(bill?.number)))return null;
 const id=billId(String(bill.type)+bill.number);
 return id?'https://www.congress.gov/bill/119th-congress/'+billTypes[id.type]+'/'+id.number:null;
}
function billMentioned(text,label){
 const id=billId(label);
 if(!id)return false;
 // Match an entire designation in the disclosure, not HR 1 in HR 1047
 // or S. 1 inside H.Res. 1. Acronyms may contain periods and spaces.
 const pattern=id.type.split('').join('\\.?\\s*');
 return new RegExp('(?:^|[^A-Z0-9.])'+pattern+'\\.?\\s*'+id.number+'(?![A-Z0-9])','i').test(String(text||''));
}
function filterVotes(votes,query,measures={}){
 const q=String(query||'').trim().toLowerCase();
 if(!q)return votes;
 const id=billId(q);
 return votes.filter(v=>{
  const key=String(v.measure||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(id)return key===id.type+id.number;
  const context=measures[key];
  return [v.subject,v.question,v.measure,v.result,v.date,String(v.roll),v.cast,context?.title,context?.summary]
   .some(value=>String(value??'').toLowerCase().includes(q));
 });
}
function voteCsv(votes,member){
 function quote(value){
  let s=String(value??'');
  if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
 }
 const fields=['Bioguide','Member','Chamber','Date','Roll','Measure','Subject','Question','Position','Result','Source'];
 const records=votes.map(v=>[member.bioguide,member.name,member.chamber,v.date,v.roll,v.measure,v.subject,v.question,v.cast,v.result,v.url]);
 return [fields,...records].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
function committeeMatches(items,query){
 const clean=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const terms=clean(query).split(/\s+/);
 return items.filter(item=>{
  // Do not guess acronyms from initials: "AdvanSix Inc. Political
  // Action Committee" shares them with an unrelated named PAC.
  const alias=item.committeeId==='C00797670'?'AIPAC':'';
  const text=clean([item.name,item.committeeId,item.connectedOrganization,item.leadershipSponsor,item.sector,alias].join(' '));
  return terms.every(t=>t==='aipac'||/^c\d{8}$/.test(t)?text.split(' ').includes(t):text.includes(t));
 });
}
function profileEvidenceSummary({votes=[],votesAvailable=false,finance=null,travel=null}={}){
 const observed=votesAvailable&&Array.isArray(votes)?votes:null;
 const measures=new Set();
 for(const v of observed||[]){
  const key=String(v?.measure||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(key&&/[0-9]/.test(key))measures.add(key);
 }
 const validFinance=finance?.cycle===2026;
 const raised=validFinance&&typeof finance.raised==='number'&&Number.isFinite(finance.raised)&&finance.raised>=0?finance.raised:null;
 const candidateId=validFinance&&/^[HS][A-Z0-9]{8}$/.test(String(finance.candidateId||''))?finance.candidateId:null;
 const filings=Array.isArray(travel?.filings)?travel.filings.filter(x=>x&&[2025,2026].includes(x.reportedYear)):null;
 return {
  voteCount:observed?observed.length:null,
  measureCount:observed?measures.size:null,
  campaignReceipts:raised,
  candidateId,
  travelFilings:filings?filings.length:null
 };
}
root.POLITICS_RECORDS_MODEL=Object.freeze({profileEvidenceSummary,members,states,delegation,getMember,senateCast,memberVotes,countVotes,voteDistribution,filterVotes,billId,billMentioned,publicBillUrl,voteCsv,committeeMatches});
})(typeof window!=='undefined'?window:globalThis);
