import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('all subtab navigation remains reachable without relying on a hidden horizontal scrollbar',()=>{
  const records=read('assets/css/records-editorial.css');
  const spending=read('assets/css/federal-spending.css');
  const map=read('assets/css/map.css');
  assert.match(records,/\.recordsProfileTabs\s*\{[^}]*flex-wrap:\s*wrap/s);
  assert.match(spending,/\.federalIntelTabs\s*\{[^}]*flex-wrap:\s*wrap/s);
  assert.match(map,/#view-map \.countyDataTabs\s*\{[^}]*flex-wrap:\s*wrap/s);
});
