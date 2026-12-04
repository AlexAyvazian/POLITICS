import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const exists=p=>existsSync(new URL('../'+p,import.meta.url));

test('Issue Stances embeds the actual Galiyaara WebGL corridor, not a recreated carousel',()=>{
 const html=read('issues.html'),js=read('assets/js/issue-stances.js');
 const original=read('galiyaara/js/gallery.js');
 assert.match(html,/<canvas[^>]+id="stage"/);
 assert.match(js,/import\s*\{\s*createGallery\s*\}\s*from\s*['"].*galiyaara\/js\/gallery\.js/);
 assert.match(js,/createGallery\(/);
 assert.match(original,/new THREE\.WebGLRenderer/);
 assert.match(original,/new THREE\.InstancedMesh/);
 assert.match(original,/const pickables = \[\]/);
 assert.doesNotMatch(html,/id="issueGallery"/);
 assert.doesNotMatch(html,/issuesGalleryCard/);
 assert.match(html,/class="unifiedTopNav"/);
 assert.match(html,/href="issues\.html" aria-current="page"/);
});

test('Original Galiyaara Three.js distribution is self-hosted and unchanged',()=>{
 const code=read('galiyaara/vendor/three.module.min.js');
 const core=read('galiyaara/vendor/three.core.min.js');
 assert.match(code,/Copyright 2010-2025 Three\.js Authors/);
 assert.match(code,/from"\.\/three\.core\.min\.js"/);
 assert.match(core,/MIT/);
 assert.ok(exists('galiyaara/vendor/THREE-LICENSE'));
});

test('Only actual wallpaper uploads are used as 3D wall textures',async()=>{
 const manifest=await import('../assets/js/issue-stances-wallpapers.js');
 const urls=manifest.WALLPAPER_IMAGES;
 assert.equal(urls.length,33,'all 33 numbered wallpaper assets should be available to the hallway');
 assert.equal(new Set(urls).size,33);
 for(const p of urls)assert.ok(exists(p),'Missing wallpaper: '+p);
 const corridor=read('galiyaara/js/gallery.js');
 assert.match(corridor,/options\.wallpapers/);
 assert.match(corridor,/new THREE\.TextureLoader/);
 assert.match(corridor,/new THREE\.PlaneGeometry/);
});

test('Issue sheet overlays the original corridor and only reports actual sourced stances',()=>{
 const html=read('issues.html'),js=read('assets/js/issue-stances.js');
 assert.match(html,/id="issueSheet"/);
 assert.match(js,/normalizeIssueSheet/);
 assert.match(js,/onFocus/);
 assert.match(js,/onPass/);
 assert.doesNotMatch(html,/Quick Record|Top donor sectors|Fundraising summary|Leadership PAC/i);
 assert.doesNotMatch(js,/Quick Record|Top donor sectors|Fundraising summary|Leadership PAC/i);
});

test('no portraits are invented and verified Congress members may reuse existing official photo source',()=>{
 const js=read('assets/js/issue-stances.js');
 assert.match(js,/https:\/\/unitedstates\.github\.io\/images\/congress\/225x275\//);
 assert.doesNotMatch(js,/pravatar\.cc|randomuser\.me|unsplash\.com\/.*person/);
});


test('Issue Stances renders a second terminal window with galaxies and nebulae opposite the solar system',()=>{
 const corridor=read('galiyaara/js/gallery.js');
 assert.match(corridor,/function buildEntranceWindowDeepSpace/);
 assert.match(corridor,/Entrance-window galaxies and nebulae/);
 assert.match(corridor,/const FRONT_Z = 7/,'camera should stop far enough from the entrance window to keep its perimeter visible');
 assert.match(corridor,/const FRONT_WINDOW_Z = 13/,'entrance window stays at the architectural end of the corridor');
 assert.match(corridor,/const createTerminalWindow = \(z, rotationY = 0, fullWall = false\) =>/,'terminal window builder should support a full-wall entrance opening');
 assert.match(corridor,/const windowWidth = fullWall \? HALF_W \* 2 - \.08 : 6\.5/,'entrance galaxy window should fill almost the entire corridor end wall');
 assert.match(corridor,/const windowBottom = fullWall \? \.04 : \.55/,'full-wall galaxy opening should start essentially at the floor');
 assert.match(corridor,/const windowTop = fullWall \? wallHeight - \.04 : 6\.65/,'full-wall galaxy opening should extend essentially to the ceiling');
 assert.match(corridor,/createTerminalWindow\(FRONT_WINDOW_Z, Math\.PI, true\)/,'entrance must use the full-wall terminal window mode');
 assert.match(corridor,/dust\.material\.opacity = clamp\(\(FRONT_Z - eye\.z\) \* \.12, 0, \.5\)/,'corridor dust should fade away near the galaxy window instead of reading as stars on the walls and floor');
 assert.match(corridor,/deepSpace\.group\.position\.set\(0, 3\.55, FRONT_WINDOW_Z \+ 16\)/);
 assert.match(corridor,/deepSpace\.update\(time \* 0\.001\)/);
});


test('galaxy terminal window hides sprite edges and space cannot leak around the frame',()=>{
 const corridor=read('galiyaara/js/gallery.js');
 const nebula=corridor.slice(corridor.indexOf('function nebulaCloudTex'),corridor.indexOf('function spiralGalaxyTex'));
 assert.doesNotMatch(nebula,/const dust =|fillRect\(rand\(\) \* w, rand\(\) \* h/,'nebula sprites must not contain full-canvas star dust that reveals their rectangular bounds');
 assert.match(corridor,/function buildDeepSpaceStarfield/,'deep-space stars should be geometry, not a rectangular sprite texture');
 assert.match(corridor,/const radius = lowPower \? 150 : 190/,'deep-space stars should live on a distant spherical shell rather than a finite rectangular slab');
 assert.match(corridor,/const azimuth = \(rand\(\) - \.5\) \* Math\.PI/,'starfield should be distributed angularly across the forward hemisphere');
 assert.match(corridor,/sizeAttenuation:false/,'distant stars should keep a stable apparent size as the camera moves');
 assert.doesNotMatch(corridor,/positions\[i3\] = \(rand\(\) - \.5\) \* \(13 \+ depth \* \.38\)/,'rectangular star slab must not return');
 assert.match(corridor,/deepSpace\.group\.position\.set\(0, 3\.55, FRONT_WINDOW_Z \+ 2\)/,'deep-space anchor should sit just beyond the glass while its contents remain optically distant');
 assert.match(corridor,/const terminalMaskWidth = 42/,'terminal wall must mask space outside the actual window opening');
 assert.match(corridor,/const frameThickness = fullWall \? 0\.04 : 0\.06/,'full-wall entrance frame should be especially thin and perimeter-only');
 assert.doesNotMatch(corridor,/\[-windowWidth \/ 2, 0, windowWidth \/ 2\]/,'center vertical mullion must not split the deep-space view');
 assert.doesNotMatch(corridor,/\[windowBottom, windowY, windowTop\]/,'center horizontal mullion must not split the deep-space view');
 assert.match(corridor,/x:-2\.35, y:\.48, z:3\.6/,'primary galaxy should sit off-center instead of being bisected by the window frame');
 assert.match(corridor,/const windowFrame = new THREE\.MeshStandardMaterial/,'window frame uses its own softer material instead of glowing corridor stone');
});
