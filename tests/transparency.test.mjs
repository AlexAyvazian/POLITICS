import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Transparency page documents enforceable disclosure mechanics and disclosure gaps',()=>{
 const html=read('transparency.html');
 assert.match(html,/<h1[^>]*>Transparency<\/h1>/);
 assert.match(html,/2 U\.S\.C\. § 1602/);
 assert.match(html,/policy or position of the United States Government/i);
 assert.match(html,/2 U\.S\.C\. § 1604/);
 assert.match(html,/does not require/i);
 assert.match(html,/individual senator/i);
 assert.match(html,/date of contact/i);
 assert.match(html,/substance of each contact/i);
 assert.match(html,/2 U\.S\.C\. § 1605/);
 assert.match(html,/verify and inquire/i);
 assert.match(html,/52 U\.S\.C\. § 30109/);
 assert.match(html,/120 days/i);
 assert.match(html,/Congress/i);
 assert.match(html,/FOIA/i);
});

test('Transparency page distinguishes raw-law facts from investigative hypotheses',()=>{
 const html=read('transparency.html');
 assert.match(html,/Confirmed by statute/i);
 assert.match(html,/Needs evidence/i);
 assert.match(html,/Not disclosed by statute/i);
 assert.doesNotMatch(html,/AIPAC violated/i);
 assert.doesNotMatch(html,/Schumer.*corrupt/i);
});
