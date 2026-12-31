import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const scope={window:{}};
for(const module of ['congress-terms','congressional-model','congressional-political-model'])
 vm.runInNewContext(read('assets/js/'+module+'.js'),scope);
const model=scope.window.CONGRESSIONAL_POLITICAL_MODEL,geo=scope.window.CONGRESSIONAL_MODEL;
const fixtures=[
 ['MA','25','stateHouse',150],['MA','25','stateSenate',35],['NH','33','stateHouse',150],
 ['VT','50','stateHouse',100],['VT','50','stateSenate',14],['ID','16','stateHouse',30]
];
for(const [state,fips,layer,min] of fixtures){
 test(state+' '+layer+' uses full district labels without reusing a lawmaker in multiple polygons',()=>{
  const roster=JSON.parse(read('assets/data/legislators/'+state.toLowerCase()+'.json'));
  const doc=JSON.parse(read('assets/data/congressional/'+layer+'/'+fips+'.geojson'));
  const seen=new Set();
  let n=0;
  for(const {properties:p} of doc.features){
   const code=geo.districtCode(p,layer);
   if(!code)continue;
   const matches=model.stateMembers(roster,layer,code,p.BASENAME);
   if(matches.length)n++;
   for(const member of matches){
    assert.ok(!seen.has(member.id),member.name);
    assert.equal(member.role,layer==='stateHouse'?'Representative':'Senator');
    if(state==='ID')assert.ok([Number(code)+'A',Number(code)+'B'].includes(member.district));
    else assert.equal(model.districtKey(member.district),model.districtKey(p.BASENAME));
    seen.add(member.id);
   }
  }
  assert.ok(n>=min,'Unexpected roster coverage: '+n);
 });
}
test('lettered House subdistricts are only grouped in Idaho',()=>{
 const people=['1A','1B','10A','10B'].map(district=>({district,role:'Representative'}));
 assert.equal(model.stateMembers({state:'ID',people},'stateHouse','001','1').length,2);
 assert.equal(model.stateMembers({state:'MN',people},'stateHouse','001','1').length,0);
 assert.equal(model.stateMembers({state:'MN',people},'stateHouse','01A','1A').length,1);
 assert.equal(model.stateMembers({state:'ID',people},'stateSenate','001','1').length,0);
});
test('same seat number in two named districts never creates a cross-county match',()=>{
 const people=['Belknap 1','Belknap 10','Cheshire 1'].map(district=>({district,role:'Representative'}));
 const nh={state:'NH',people};
 assert.deepEqual(Array.from(model.stateMembers(nh,'stateHouse','001','Belknap 01'),p=>p.district),['Belknap 1']);
 assert.equal(model.stateMembers(nh,'stateHouse','001','Belknap 11').length,0);
 assert.equal(model.stateMembers(nh,'stateHouse','ZZZ','State House Districts not defined').length,0);
});
test('map links preserve and display lettered, padded and hyphenated district codes',()=>{
 const js=read('assets/js/congressional-map.js');
 const ctx={layer:'stateHouse',digits:()=>3,model:geo};
 vm.runInNewContext(js.slice(js.indexOf('function districtLabel'),js.indexOf('const houseRaceId')),ctx);
 for(const [input,id] of [['A-1','A-1'],['01A','1A'],['00B','B'],['D01','D01'],['add','ADD'],['5','005']]){
  assert.equal(ctx.routeCode(input),id);
  assert.notEqual(model.districtMarker('stateHouse',id),'?');
 }
 for(const id of ['ZZZ','',null,'00012','<b>'])assert.equal(ctx.routeCode(id),null);
 assert.equal(ctx.districtLabel('A-1','Addison-1'),'Addison-1');
 assert.equal(ctx.districtLabel('001','1st Barnstable'),'1st Barnstable');
});
test('rapid same-state navigation renders the last selected named district when the roster arrives',async()=>{
 const listeners={},panel={innerHTML:''},window={...scope.window,addEventListener:(k,f)=>listeners[k]=f};
 let release;
 const wait=new Promise(r=>release=r);
 const roster={state:'NH',totalPeople:10,people:Array.from({length:10},(_,i)=>({name:'Person '+(i+1),role:'Representative',district:'Belknap '+(i+1)}))};
 const fetch=async u=>{if(u.includes('legislators/'))await wait;return {ok:true,json:async()=>u.includes('legislators/')?roster:{states:{}}}};
 vm.runInNewContext(read('assets/js/congressional-political.js'),{window,document:{getElementById:()=>panel},fetch,AbortSignal,console});
 const choose=n=>listeners['congressional-atlas:selection']({detail:{scope:'district',state:'NH',layer:'stateHouse',district:'00'+n,districtName:'Belknap 0'+n}});
 choose(1);choose(2);release();await new Promise(resolve=>setImmediate(resolve));
 assert.match(panel.innerHTML,/Person 2/);assert.doesNotMatch(panel.innerHTML,/Person 1|Loading cached/);
});
