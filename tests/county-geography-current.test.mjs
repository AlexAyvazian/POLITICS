import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const c={window:{}};
vm.runInNewContext(read('assets/vendor/us-atlas-counties-albers-10m.js'),c);
vm.runInNewContext(read('assets/js/geo-model.js'),c);
const t=c.window.US_ATLAS;
const byId=Object.fromEntries(t.objects.counties.geometries.map(g=>[String(g.id).padStart(5,'0'),g]));
test('all official domestic county equivalents are represented, including updated CT and AK geography',()=>{
 assert.equal(Object.keys(byId).length,3144);
 for(const fips of ['02063','02066','09110','09120','09130','09140','09150','09160','09170','09180','09190']){
  const g=byId[fips];assert.ok(g?.arcs?.length,fips);
 }
 for(const fips of ['02261','09001','09003','09005','09007','09009','09011','09013','09015'])assert.equal(byId[fips],undefined);
 assert.equal(t.objects.legacyCounties.geometries.length,9);
});
test('county-equivalent labels preserve official Census naming instead of appending County',()=>{
 const name=c.window.GEO_UTIL.countyName;
 for(const [id,want] of [['06019','Fresno County'],['22071','Orleans Parish'],['02020','Anchorage Municipality'],['09110','Capitol Planning Region'],['51600','Fairfax city'],['11001','District of Columbia']])assert.equal(name(byId[id]),want,id);
});
test('historic election map can use the geometry matching the actual reported FIPS geography',()=>{
 const model=c.window.GEO_UTIL, current=t.objects.counties.geometries,legacy=t.objects.legacyCounties.geometries;
 const historical=model.countiesForElection(current,legacy,'09',{'09001':{},'09003':{}});
 assert.equal(historical.length,8);
 assert.ok(historical.every(f=>String(f.id).startsWith('090')));
 const recent=model.countiesForElection(current,legacy,'09',{'09110':{},'09120':{}});
 assert.equal(recent.length,9);
 assert.ok(recent.every(f=>String(f.id).startsWith('091')));
});
