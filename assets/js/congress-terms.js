/* A boundary change is not proof that a particular member is seated.
 * The 119th ends at noon in Washington, not midnight in the viewer's zone.
 * https://www.archives.gov/founding-docs/amendments-11-27 (Amendment XX) */
(function(root){
'use strict';
const end119=Date.parse('2027-01-03T17:00:00Z');
function past119(now=Date.now()){return now>=end119;}
function roster119(data){
 const day=data?.asOf||data?.retrievedAt?.slice(0,10);
 // A date-only Jan 3 feed cannot distinguish the two Congresses.
 if(!data?.states||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'2025-01-03'||day>='2027-01-03'||
    !Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||
    (data.congress!=null&&data.congress!==119))return false;
 return Object.values(data.states).every(group=>[group?.house,group?.senators].every(list=>
  list==null||Array.isArray(list)&&list.every(p=>p&&(!p.start||p.start<=day)&&(!p.end||day<p.end))));
}
root.POLITICS_TERMS=Object.freeze({past119,roster119});
})(window);
