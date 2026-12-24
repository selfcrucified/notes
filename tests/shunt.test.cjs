'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html'),sw=read('sw.js'),main=read('app/main-v16.js'),css=read('styles/shunt-v1.css'),rig=read('app/shunt-v1.js');
assert.match(html,/notes-build" content="3\.0\.25"/);
assert.match(html,/src="app\/main-v16\.js"/);
assert.match(sw,/BUILD="3\.0\.25",CACHE='notes-v325'/);
assert.doesNotMatch(main,/shunt-idle/);
for(const p of ['app/shunt-v1.js','styles/shunt-v1.css']){
 assert.ok(html.includes('"'+p+'"'));assert.ok(sw.includes('"'+p+'"'));
}
for(const name of ['shunt-hx-run.webp','shunt-hx-sit.webp']){
 const p='assets/shunt/'+name,b=fs.readFileSync(path.join(root,p));
 assert.ok(sw.includes('"'+p+'"'));assert.ok(rig.includes(p));
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');
 assert.ok(b.length<100000);
}
const {pose,RUN_TIME,TOTAL}=require('../app/shunt-v1.js');
for(const w of [320,390,430,768]){
 let last=-Infinity;
 for(let f=0;f<=Math.ceil(TOTAL*60);f++){
  const p=pose(f/60,w);
  assert.ok(p.runX>=last-1e-8);last=p.runX;
  assert.ok(p.sitX>=0&&p.sitX+p.sitW<w);
  assert.ok(p.fade>=0&&p.fade<=1);
  assert.ok(Math.abs((p.fade+p.sitAlpha)-1)<1e-9);
 }
 assert.equal(pose(0,w).sitAlpha,0);
 assert.equal(pose(TOTAL,w).fade,0);
 assert.equal(pose(TOTAL,w).sitAlpha,1);
 assert.equal(pose(TOTAL,w).runX,pose(RUN_TIME,w).runX);
}
assert.match(css,/pointer-events:none/);assert.match(css,/translateY\(-100%\)/);
assert.match(rig,/requestAnimationFrame\(render\)/);assert.match(rig,/prefers-reduced-motion/);assert.match(rig,/keyboardOpen/);
console.log('PASS Shunt 60 Hz trajectory, sit, layout, reduced motion and offline manifest');
