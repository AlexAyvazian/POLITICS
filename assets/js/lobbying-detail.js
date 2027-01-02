const text=value=>String(value??'').replace(/\s+/g,' ').trim();
const narrative=value=>String(value??'').trim();

function lobbyistName(entry){
 const person=entry?.lobbyist&&typeof entry.lobbyist==='object'?entry.lobbyist:entry||{};
 return [person.prefix_display||person.prefix,person.first_name,person.middle_name,person.last_name,person.suffix_display||person.suffix]
  .map(text).filter(Boolean).join(' ');
}

function entityName(item){
 if(typeof item==='string')return text(item);
 return text(item?.name||item?.government_entity_name||item?.government_entity?.name);
}

export function normalizeLdaFilings(payload){
 const root=payload?.data&&typeof payload.data==='object'?payload.data:payload;
 const rows=Array.isArray(root?.results)?root.results:[];
 return rows.map(row=>{
  const income=row?.income!==null&&row?.income!==undefined&&row?.income!==''?Number(row.income):null;
  const expenses=row?.expenses!==null&&row?.expenses!==undefined&&row?.expenses!==''?Number(row.expenses):null;
  const hasIncome=Number.isFinite(income);
  const hasExpenses=Number.isFinite(expenses);
  return {
   filingUuid:text(row?.filing_uuid),
   filingType:text(row?.filing_type_display||row?.filing_type||'LDA filing'),
   filingPeriod:text(row?.filing_period_display||row?.filing_period||row?.filing_year),
   filedAt:text(row?.dt_posted),
   documentUrl:text(row?.filing_document_url),
   amount:hasIncome?income:hasExpenses?expenses:null,
   amountType:hasIncome?'income':hasExpenses?'expenses':null,
   registrant:text(row?.registrant?.name),
   client:text(row?.client?.name),
   clientId:row?.client?.id??null,
   clientCountry:text(row?.client?.country||row?.client?.country_display).toUpperCase(),
   activities:(Array.isArray(row?.lobbying_activities)?row.lobbying_activities:[]).map(activity=>({
    issueCode:text(activity?.general_issue_code),
    issueName:text(activity?.general_issue_code_display||activity?.general_issue_code||'Lobbying issue'),
    description:narrative(activity?.description),
    foreignEntityIssues:narrative(activity?.foreign_entity_issues),
    governmentEntities:(Array.isArray(activity?.government_entities)?activity.government_entities:[])
      .map(entityName).filter(Boolean),
    lobbyists:(Array.isArray(activity?.lobbyists)?activity.lobbyists:[]).map(entry=>({
     name:lobbyistName(entry),
     coveredPosition:text(entry?.covered_position),
     isNew:entry?.new===true
    })).filter(item=>item.name)
   })),
   foreignEntities:(Array.isArray(row?.foreign_entities)?row.foreign_entities:[]).map(item=>({
    name:text(item?.name||item?.foreign_entity?.name),
    country:text(item?.country_display||item?.country||item?.foreign_entity?.country_display||item?.foreign_entity?.country)
   })).filter(item=>item.name),
   affiliatedOrganizations:(Array.isArray(row?.affiliated_organizations)?row.affiliated_organizations:[]).map(item=>({
    name:text(item?.name||item?.affiliated_organization?.name),
    country:text(item?.country_display||item?.country||item?.affiliated_organization?.country_display||item?.affiliated_organization?.country)
   })).filter(item=>item.name)
  };
 });
}

// Matches the official index grouping (normalized client name + country),
// not the representative client ID: one client can have multiple registrations.
const groupName=value=>text(value).normalize('NFKD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export function matchClientFilings(filings,row){
 const name=groupName(row?.name),country=text(row?.country).toUpperCase(),seen=new Set();
 if(!name)return [];
 return filings.filter(filing=>{
  if(groupName(filing.client)!==name||text(filing.clientCountry).toUpperCase()!==country||!filing.filingUuid||seen.has(filing.filingUuid))return false;
  seen.add(filing.filingUuid);return true;
 });
}

// The live gateway only accepts a 70-character search fragment. Always
// compare candidates with the original, unabridged name and country.
export function clientQuery(name){
 return (text(name).split(/[^\p{L}\p{N}\s,.'()\-]+/u)
  .map(s=>s.trim().slice(0,70).trim()).filter(s=>/[\p{L}\p{N}]/u.test(s))
  .sort((a,b)=>b.length-a.length)[0]||'').trim();
}
