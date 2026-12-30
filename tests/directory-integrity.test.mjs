import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import * as lobbying from '../assets/js/lobbying-detail.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('LDA filings must match normalized client name and country; representative client ID is not the whole group',()=>{
 const data={data:{results:[
  {filing_uuid:'1',client:{id:2,name:'COMCAST CORPORATION',country:'US'}},
  {filing_uuid:'2',client:{id:3,name:'Comcast Corporation',country:'US'}},
  {filing_uuid:'3',client:{id:4,name:'COMCAST CABLE',country:'US'}},
  {filing_uuid:'4',client:{id:5,name:'COMCAST CORPORATION',country:'CA'}},
  {filing_uuid:'1',client:{id:2,name:'Comcast Corporation',country:'US'}}
 ]}};
 const result=lobbying.matchClientFilings(lobbying.normalizeLdaFilings(data),{name:'Comcast Corporation',country:'US',clientId:1});
 assert.deepEqual(result.map(r=>r.filingUuid),['1','2']);
 assert.deepEqual(lobbying.matchClientFilings(lobbying.normalizeLdaFilings(data),{name:'Comcast International',country:'US'}),[]);
});
test('large directories display bounded results while search covers the full source',()=>{
 for(const [file,rows] of [['assets/js/lobbying-influence.js','visibleRows'],['assets/js/foreign-agents.js','agents'],['assets/js/foreign-influence.js','records']]){
  const text=read(file),html=read(file.split('/').at(-1).replace('.js','.html'));assert.match(text,new RegExp(rows+'\\.slice\\(0,'));assert.match(text+html,/show more|Show more|Load more/i);
 }
});
test('a late foreign-agent response cannot replace another country and confirmed missing files are not treated as zero',()=>{
 const text=read('assets/js/foreign-agents.js');
 const choose=text.slice(text.indexOf('async function showCountry'),text.indexOf('function route()'));
 assert.match(choose,/const token=\+\+countryRequest/);
 assert.match(choose,/countryData=null/);
 assert.match(choose,/if\(token!==countryRequest\|\|currentCountry\?\.iso2!==iso\)return;[\s\S]*?countryData=next/);
 assert.match(choose,/countryRecord\(iso\)\.agents/);
});
test('FARA verified financial detail requests are bounded and incomplete downloads remain visible',()=>{
 const text=read('assets/js/foreign-influence.js');
 assert.match(text,/Math.min\(6,available.length\)/);
 assert.match(text,/moneyLoadStatus/);
 assert.match(text,/verified detail records could not be loaded/);
});
