import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../assets/js/federal-spending.js',import.meta.url),'utf8');
test('unknown obligations are not rendered as a confirmed $0',()=>{
 const c=vm.createContext({});vm.runInContext(source.slice(source.indexOf('function formatMoney('),source.indexOf('function colorFor(')),c);
 assert.equal(c.formatMoney(null),'Unavailable');
 assert.equal(c.formatMoney(undefined),'Unavailable');
 assert.equal(c.formatMoney(''),'Unavailable');
 assert.equal(c.formatMoney(0),'$0');
 assert.equal(c.formatMoney(-10),'-$10');
 assert.doesNotMatch(source,/\b(?:countyTotals|stateTotals)\.get\([^)]*\)\|\|0/);
});
test('older county responses cannot replace the newer selected geography',async()=>{
 const requests=[];
 const c=vm.createContext({sel:{abbr:'CA'},sabbr:{CA:{fips:'06'},TX:{fips:'48'}},countyTotals:new Map(),countyRequestGeneration:0,
  fiscalYear:()=>2026,awardType:()=>'all',filterKey:()=> '2026|all',
  getSpending:args=>new Promise(resolve=>requests.push({args,resolve}))});
 vm.runInContext(source.slice(source.indexOf('async function loadCountyTotals('),source.indexOf('async function selectState(')),c);
 const a=c.loadCountyTotals('CA');c.sel.abbr='TX';const b=c.loadCountyTotals('TX');
 requests[1].resolve({results:[{shape_code:'48001',aggregated_amount:42}]});await b;
 requests[0].resolve({results:[{shape_code:'06019',aggregated_amount:900}]});await a;
 assert.equal(c.countyTotals.get('48001'),42);assert.equal(c.countyTotals.has('06019'),false);
});
