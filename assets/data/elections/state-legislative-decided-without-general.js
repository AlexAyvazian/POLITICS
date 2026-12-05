/* Legislative seats decided without a November general-election vote.
 * These records fill real election outcomes omitted by general-election-only datasets.
 * No vote totals are invented for canceled/unopposed contests.
 */
(function(root){
'use strict';
const history=root.POLITICS_STATE_LEGISLATIVE_HISTORY||(root.POLITICS_STATE_LEGISLATIVE_HISTORY={asOf:'2026-12-04',source:'Supplemental verified election decisions',states:{}});
const current=root.POLITICS_STATE_LEGISLATIVE_2026||(root.POLITICS_STATE_LEGISLATIVE_2026={asOf:'2026-12-04',states:{}});
const party=p=>p==='D'?'democratic':p==='R'?'republican':'other';
function rec({year,date,name,p,status='elected_unopposed',stage='canceled_general',source,sourceUrl,winnerVotes=null,totalVotes=null,winnerPct=null}){
 return {year,electionDate:date,status,special:false,seats:1,stage,outcome:'won',winner:name,winnerParty:party(p),winners:[name],mapParty:party(p),party:party(p),winnerVotes,totalVotes,winnerPct,source,sourceUrl};
}
function hist(state,layer,district,record){
 const s=history.states[state]||(history.states[state]={stateSenate:{},stateHouse:{}});
 const list=s[layer][district]||(s[layer][district]=[]);
 if(!list.some(x=>x.electionDate===record.electionDate&&x.winner===record.winner))list.push(record);
 list.sort((a,b)=>(Date.parse(b.electionDate||'')||0)-(Date.parse(a.electionDate||'')||0));
}
function cur(state,layer,district,record){
 const s=current.states[state]||(current.states[state]={stateSenate:{},stateHouse:{}});
 const old=s[layer][district];
 if(!old||(Date.parse(record.electionDate||'')||0)>=(Date.parse(old.electionDate||'')||0))s[layer][district]=record;
}

const FL='https://ballotpedia.org/Florida_State_Senate_elections,_2024';
hist('FL','stateSenate','15',rec({year:2024,date:'2024-11-05',name:'Geraldine Thompson',p:'D',source:'Ballotpedia · 2024 Florida State Senate election (general canceled; candidate elected)',sourceUrl:FL}));
hist('FL','stateSenate','17',rec({year:2024,date:'2024-11-05',name:'Carlos Guillermo Smith',p:'D',source:'Ballotpedia · 2024 Florida State Senate election (general canceled; candidate elected)',sourceUrl:FL}));

const HI='https://elections.hawaii.gov/2024-candidate-election-status/';
for(const [district,name] of [['1','Lorraine Rodero Inouye'],['4','Herbert M. “Tim” Richards III'],['24','Jarrett Keohokalole']])
 hist('HI','stateSenate',district,rec({year:2024,date:'2024-08-10',name,p:'D',status:'elected_after_primary',stage:'unopposed_general_deemed_elected_after_primary',source:'Hawaii Office of Elections · 2024 Candidate Election Status',sourceUrl:HI}));

const LAS='https://ballotpedia.org/Louisiana_State_Senate_elections,_2023';
const laSenate=[
 ['3','Joseph Bouie','D'],['4','Jimmy Harris','D'],['5','Royce Duplessis','D'],['7','Gary Carter Jr.','D'],
 ['10','Kirk Talbot','R'],['11','Patrick McMath','R'],['14','Cleo Fields','D'],['15','Regina Ashford Barrow','D'],
 ['16','Franklin Foil','R'],['17','Caleb Kleinpeter','R'],['18','Eddie Lambert','R'],['23','Jean-Paul Coussan','R'],
 ['24','Gerald Boudreaux','D'],['26','Bob Hensgens','R'],['27','Jeremy Stine','R'],['28','Heather Cloud','R'],
 ['29','Jay Luneau','D'],['30','Mike Reese','R'],['32','Glen Womack','R'],['35','Jay Morris','R']
];
for(const [district,name,p] of laSenate)
 hist('LA','stateSenate',district,rec({year:2023,date:'2023-10-14',name,p,status:'elected_unopposed',stage:'primary_canceled_candidate_elected',source:'Ballotpedia · 2023 Louisiana State Senate primary (primary canceled; candidate elected)',sourceUrl:LAS}));

const LAH='https://ballotpedia.org/Louisiana_House_of_Representatives_elections,_2023';
const laHouse=[
 ['3','Tammy Phelps','D'],['5','Dennis Bamburg Jr.','R'],['8','Raymond Crews','R'],['10','Wayne McMahen','R'],
 ['11','Rashid Young','D'],['12','Christopher Turner','R'],['13','Jack McFarland','R'],['14','Michael Echols','R'],
 ['16','Adrian Fisher','D'],['17','Pat Moore','D'],['22','Gabe Firment','R'],['27','Mike Johnson','R'],
 ['29','Edmond Jordan','D'],['32','R. Dewith Carrier','R'],['33','Les Farnum','R'],['35','Brett Geymann','R'],
 ['36','Phillip Tarver','R'],['37','Troy Romero','R'],['38','Rhonda Butler','R'],['41','Phillip DeVillier','R'],
 ['46','Chad Boyer','R'],['47','Ryan Bourriaque','R'],['51','Beryl Amedée','R'],['52','Jerome Zeringue','R'],
 ['54','Joseph Orgeron','R'],['55','Bryan Fontenot','R'],['56','Beth Billings','R'],['58','Ken Brass','D'],
 ['59','Tony Bacala','R'],['60','Chad Brown','D'],['61','Denise Marcelle','D'],['67','Larry Selders','D'],
 ['69','Paula Davis','R'],['77','Mark Wright','R'],['78','John Illg Jr.','R'],['79','Debbie Villio','R'],
 ['80','Polly Thomas','R'],['82','Laurie Schlegel','R'],['84','Timothy Kerner Sr.','R'],['86','Nicholas Muscarello Jr.','R'],
 ['93','Alonzo Knox','D'],['96','Marcus Bryant','D'],['97','Matthew Willard','D'],['98','Aimee Adatto Freeman','D'],
 ['99','Candace Newell','D'],['100','Jason Hughes','D'],['101','Vanessa Caston LaFleur','D'],['102','Delisha Boyd','D']
];
for(const [district,name,p] of laHouse)
 hist('LA','stateHouse',district,rec({year:2023,date:'2023-10-14',name,p,status:'elected_unopposed',stage:'primary_canceled_candidate_elected',source:'Ballotpedia · 2023 Louisiana House primary (primary canceled; candidate elected)',sourceUrl:LAH}));

const OKS='https://ballotpedia.org/Oklahoma_State_Senate_elections,_2024';
const okSenate=[
 ['1','Micheal Bergstrom','R'],['5','George Burns','R'],['9','Avery Carl Frix','R'],['11','Regina Goodwin','D'],
 ['13','Jonathan Wingard','R'],['19','Roland Pederson','R'],['23','Lonnie Paxton','R'],['27','Casey Murdock','R'],
 ['29','Julie Daniels','R'],['31','Spencer Kern','R'],['41','Adam Pugh','R'],['45','Paul Rosino','R']
];
for(const [district,name,p] of okSenate)
 hist('OK','stateSenate',district,rec({year:2024,date:'2024-06-18',name,p,status:'decided_at_primary',stage:'primary_decided_seat_general_canceled',source:'Ballotpedia · 2024 Oklahoma State Senate primary/general cancellation',sourceUrl:OKS}));

cur('OK','stateHouse','21',rec({year:2026,date:'2026-06-16',name:'Cody Maynard',p:'R',status:'elected_unopposed',stage:'primary_canceled_candidate_elected',source:'Ballotpedia · Oklahoma House District 21, 2026',sourceUrl:'https://ballotpedia.org/Oklahoma_House_of_Representatives_District_21'}));
cur('OK','stateHouse','97',rec({year:2026,date:'2026-06-16',name:'Aletia Haynes Timmons',p:'D',status:'certified',stage:'primary_decided_seat_general_canceled',source:'Ballotpedia · Oklahoma House District 97, 2026 Democratic primary',sourceUrl:'https://ballotpedia.org/Oklahoma_House_of_Representatives_District_97',winnerVotes:3872,totalVotes:4525,winnerPct:85.6}));
})(typeof window!=='undefined'?window:globalThis);
