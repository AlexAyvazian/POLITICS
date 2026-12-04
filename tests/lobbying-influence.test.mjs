import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const pages=[
 'index.html','congressional.html','records.html','federal-spending.html',
 'lobbying-influence.html','foreign-influence.html','foreign-agents.html','issues.html'
];

test('Lobbying Influence is a top-level POLITICS destination in the unified shell',()=>{
 assert.ok(existsSync(new URL('../lobbying-influence.html',import.meta.url)));
 for(const page of pages){
  const html=read(page);
  const nav=html.match(/<nav class="unifiedTabs"[\s\S]*?<\/nav>/)?.[0]||'';
  assert.match(nav,/href="lobbying-influence\.html"/,page+' should link Lobbying Influence');
 }
 const page=read('lobbying-influence.html');
 assert.match(page,/href="lobbying-influence\.html" aria-current="page">Lobbying Influence<\/a>/);
 assert.equal((page.match(/aria-current="page"/g)||[]).length,1);
});

test('Lobbying Influence landing page exposes exactly four requested entry categories',()=>{
 const html=read('lobbying-influence.html');
 assert.match(html,/<h1>Lobbying Influence<\/h1>/);
 const categories=[
  ['foreign-governments','Foreign Governments'],
  ['corporations','Corporations'],
  ['state-local-governments','U.S. State &amp; Local Governments'],
  ['special-interest-groups','Special Interest Groups']
 ];
 for(const [slug,label] of categories){
  assert.match(html,new RegExp('data-lobbying-category="'+slug+'"'));
  assert.ok(html.includes(label),label+' should appear on the landing page');
 }
 assert.equal((html.match(/data-lobbying-category=/g)||[]).length,4);
});

test('Lobbying Influence landing page uses the shared outer shell and a responsive four-option grid',()=>{
 const html=read('lobbying-influence.html');
 const css=read('assets/css/lobbying-influence.css');
 assert.match(html,/assets\/css\/unified-nav\.css/);
 assert.match(html,/class="unifiedTopNav"/);
 assert.match(html,/class="lobbyingLanding"/);
 assert.match(html,/class="lobbyingChoiceGrid"/);
 assert.match(css,/\.lobbyingChoiceGrid\s*\{[^}]*grid-template-columns:\s*repeat\(2,minmax\(0,1fr\)\)/s);
 assert.match(css,/@media\(max-width:760px\)[\s\S]*\.lobbyingChoiceGrid\s*\{[^}]*grid-template-columns:1fr/s);
});
