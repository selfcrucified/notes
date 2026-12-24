'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html'),sw=read('sw.js'),main=read('app/main-v15.js');
assert.match(html,/notes-build" content="3\.0\.24"/);
assert.match(html,/src="app\/main-v15\.js"/);
assert.match(sw,/BUILD="3\.0\.24",CACHE='notes-v324'/);
assert.match(main,/prefers-reduced-motion: reduce/);
for (const name of ['shunt-idle.webp','shunt-still.webp']) {
 const p='assets/shunt/'+name,b=fs.readFileSync(path.join(root,p));
 assert.ok(sw.includes('"'+p+'"'),p+' must be cached');
 assert.ok(main.includes(p),p+' must be used');
 assert.equal(b.toString('ascii',0,4),'RIFF');
 assert.equal(b.toString('ascii',8,12),'WEBP');
 assert.equal(b.includes(Buffer.from('ANIM')),name==='shunt-idle.webp');
}
console.log('PASS Shunt offline cache, release isolation and reduced motion');
