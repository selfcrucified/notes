[Reading 47 lines from start (total: 47 lines, 0 remaining)]

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html'),sw=read('sw.js'),main=read('app/main-v16.js'),css=read('styles/shunt-v3.css'),rig=read('app/shunt-v5.js');
assert.match(html,/notes-build" content="3\.0\.34"/);
assert.match(sw,/BUILD="3\.0\.34",CACHE='notes-v334'/);
assert.doesNotMatch(main,/shunt-idle/);
for(const p of ['app/shunt-v5.js','styles/shunt-v3.css']){
 assert.ok(html.includes('"'+p+'"'));assert.ok(sw.includes('"'+p+'"'));
}
const p='assets/shunt/shunt-hx-sit.webp',b=fs.readFileSync(path.join(root,p));
assert.ok(sw.includes('"'+p+'"'));assert.ok(rig.includes(p));
assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');assert.ok(b.length<100000);
const {pose,drawTrack,RUN_TIME,SIT_TIME,TOTAL,travelAt,stride,joint,legGeometry,runDuration,reactionAt}=require('../app/shunt-v5.js');
for(const w of [320,390,430,768]){
 let last=-Infinity,lastQ=0;const duration=runDuration(w),end=duration+SIT_TIME;
 for(let f=0;f<=Math.ceil((end+13)*60);f++){
  const p=pose(f/60,w);
  assert.ok(p.x>=last-1e-8);last=p.x;
  assert.ok(p.q>=lastQ-1e-8);lastQ=p.q;
  assert.ok(p.sitX>=0&&p.sitX+1205*p.s<w);
  assert.ok(p.q>=0&&p.q<=1);
  if(f/60>=duration)assert.equal(p.x,p.sitX);
 }
 assert.equal(pose(0,w).q,0);assert.equal(pose(duration,w).q,0);
 assert.equal(pose(end,w).q,1);assert.equal(pose(end+12,w).idle,12);
}
assert.equal(travelAt(0),0);assert.equal(travelAt(RUN_TIME),1);
assert.ok(travelAt(.02)-travelAt(0)<travelAt(.24)-travelAt(.22));
assert.ok(travelAt(RUN_TIME)-travelAt(RUN_TIME-.02)<travelAt(1)-travelAt(.98));
assert.equal(stride(.1).y,0);assert.ok(stride(.8).y<0);
assert.ok(Math.abs((stride(.2).x-stride(.1).x)+110)<1e-8); // planted paw cancels forward motion
assert.ok(joint([0,0],[0,300],220,220,-1)[0]<0); // fore elbow bends back
assert.ok(joint([0,0],[0,300],220,220,1)[0]>0); // hind stifle bends forward
const d={run:[490,868],sit:[410,982,452,1139,483,1227],off:0,front:true,near:true};
const g=legGeometry(d,{q:0,phase:.75,speed:1,bob:0,land:0});assert.ok(g.knee[0]<g.hip[0]&&g.ankle[1]<g.paw[1]);
assert.ok(pose(1.3,390).phase<4.2); // no mouse-speed foot cycling
assert.ok(runDuration(768)>RUN_TIME);
assert.match(css,/pointer-events:none/);assert.match(css,/#nav #shunt-hit\[hidden\]\{display:none\}/);assert.match(rig,/hit.addEventListener\('click'/);assert.match(rig,/globalCompositeOperation='lighter'/);assert.match(rig,/createElement\('div'\);hit.id='shunt-hit'/);assert.match(css,/-webkit-tap-highlight-color:transparent/);assert.match(css,/box-shadow:none!important/);assert.match(rig,/SEAT_TAIL='M850 720/);assert.match(rig,/\[125,108,92\]/);
assert.equal(reactionAt(-1).look,0);assert.ok(reactionAt(.4).look>0);assert.ok(reactionAt(.4,1.5).look>reactionAt(.4).look);assert.equal(reactionAt(1.4).look,0);assert.match(css,/translateY\(-100%\)/);
assert.match(rig,/requestAnimationFrame\(render\)/);assert.match(rig,/prefers-reduced-motion/);assert.match(rig,/keyboardOpen/);
global.Path2D=class{constructor(path){assert.ok(path.startsWith('M'))}};
let stack=0,imagesDrawn=0;
const ctx=new Proxy({save(){stack++},restore(){stack--;assert.ok(stack>=0)},drawImage(){imagesDrawn++}}, {get:(o,k)=>k in o?o[k]:(...args)=>{assert.ok(args.filter(v=>typeof v==='number').every(Number.isFinite),String(k));}});
const images={sit:{},makeCanvas:()=>({width:0,height:0,getContext:()=>ctx})};for(let f=0;f<Math.floor((TOTAL+13)*60);f++){drawTrack(ctx,images,f/60,390,60,false,f/60-4.5);assert.equal(stack,0)}
const n=imagesDrawn;drawTrack(ctx,{sit:{}},TOTAL,390,60,true);assert.equal(imagesDrawn,n+1);
console.log('PASS Shunt smooth acceleration/deceleration, articulated seat, 60 Hz render, idle, static fallback and offline manifest');

[executed on device: Dude (017d8407-7354-481f-a185-f732abc610b9)]