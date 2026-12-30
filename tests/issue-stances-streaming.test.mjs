import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('the full hallway retains every portrait but creates plaque textures only in the visible streaming window',()=>{
 const js=read('galiyaara/js/gallery.js');
 const construction=js.slice(js.indexOf('photos.forEach((photo'),js.indexOf('// --- Dust'));
 assert.doesNotMatch(construction,/plaqueTex\(photo.title/);
 assert.match(js,/function ensurePlaque\(a\)[\s\S]+?plaqueTex\(a.photo.title/);
 assert.match(js,/function release\(a\)[\s\S]+?plaque.*dispose\(/);
 assert.match(js,/intersectObjects\(pickables.filter\(/);
});
test('failed issue lookup keeps verified offline campaign sources and links accessible',()=>{
 const js=read('assets/js/issue-stances.js');
 assert.match(js,/AbortSignal.timeout/);
 assert.match(js,/renderIssueSheet\(person,\{\},'loading'\)/);
 assert.match(js,/renderIssueSheet\(person,\{\},'unavailable'\)/);
 assert.match(js,/for\(const policy of person.policyLinks/);
 assert.match(js,/if\(person.source\)content.append/);
});
