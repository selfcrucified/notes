/* HX Bureau / Shunt — elapsed-time rig, independent of NOTES state. */
(function(){
'use strict';
const TRACK=60, RUN_TIME=1.65, SIT_TIME=.30, TOTAL=RUN_TIME+SIT_TIME;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=t=>t*t*(3-2*t);
function pose(t,w,h=TRACK){
 const s=h/1024, runW=1536*s, sitW=h*1205/1306;
 const end=w-Math.max(8,h*.14)-sitW, stop=end+sitW*.49-1050*s;
 const p=clamp(t/RUN_TIME,0,1), travel=p<.8?p/.9:(.8+(p-.8)-(p-.8)**2/ .4)/.9;
 const settle=ease(clamp((t-RUN_TIME)/SIT_TIME,0,1));
 const sitAlpha=ease(clamp((settle-.30)/.45,0,1));
 const fade=1-sitAlpha, phase=(t*4.1)*Math.PI*2;
 return {runX:-runW+(stop+runW)*travel,sitX:end,sitW,s,phase,settle,fade,sitAlpha,bob:Math.abs(Math.sin(phase))*31*fade};
}
function leg(ctx,x,y,phase,near,front,settle,bob){
 const swing=Math.sin(phase), lift=Math.max(0,Math.cos(phase));
 const footX=x+swing*181*(1-settle)+(front?45:-35)*settle;
 const footY=965-155*lift*(1-settle)+bob;
 const kneeX=x+(footX-x)*.41+(front?88:-83), kneeY=y+(footY-y)*.51;
 ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(kneeX,kneeY,footX,footY);
 ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=near?131:111;ctx.strokeStyle='#000000';ctx.stroke();
 ctx.lineWidth=near?109:89;ctx.strokeStyle=near?'#343434':'#202020';ctx.stroke();
 ctx.beginPath();ctx.ellipse(footX+22,footY-8,near?70:60,near?43:38,0,0,Math.PI*2);ctx.fillStyle=near?'#343434':'#202020';ctx.fill();ctx.lineWidth=14;ctx.strokeStyle='#000';ctx.stroke();
}
function drawTrack(ctx,images,t,w,h=TRACK){
 const p=pose(t,w,h);ctx.clearRect(0,0,w,h);
 if(p.fade>0&&images.run){
  ctx.save();ctx.globalAlpha=p.fade;const compress=1-.20*p.settle, squat=1-.15*p.settle;
  ctx.translate(p.runX+1050*p.s*(1-compress),h*(1-squat)-p.bob*p.s);ctx.scale(p.s*compress,p.s*squat);
  const a=p.phase, b=p.bob, q=p.settle;
  leg(ctx,440,700,a+Math.PI,false,false,q,b);leg(ctx,966,725,a,false,true,q,b);
  leg(ctx,376,692,a,true,false,q,b);leg(ctx,895,744,a+Math.PI,true,true,q,b);
  // Upper silhouette including the tail, collar and head. The four original
  // fixed paws are excluded; the articulated limbs are drawn on their own.
  ctx.save();ctx.beginPath();
  [[0,0],[1536,0],[1536,695],[1150,695],[1095,735],[1090,784],[1000,791],[930,812],[872,811],[842,795],[780,800],[638,769],[479,758],[420,760],[338,751],[264,720],[0,670]].forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.clip();ctx.drawImage(images.run,0,0,1536,1024);ctx.restore();ctx.restore();
 }
 if(p.sitAlpha>0&&images.sit){
  const squash=.84+.16*p.settle;
  ctx.save();ctx.globalAlpha=p.sitAlpha;ctx.drawImage(images.sit,p.sitX,h*(1-squash),p.sitW,h*squash);ctx.restore();
 }
}
if(typeof module!=='undefined'&&module.exports)module.exports={pose,drawTrack,TRACK,RUN_TIME,SIT_TIME,TOTAL};
if(typeof document==='undefined')return;
function start(){
 const nav=document.getElementById('nav'),main=document.querySelector('main');
 if(!nav||!main)return;
 const canvas=document.createElement('canvas');canvas.id='shunt-track';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;nav.appendChild(canvas);
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const rm=matchMedia('(prefers-reduced-motion: reduce)'),root=document.documentElement;
 const load=src=>new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=src});
 Promise.all([load('assets/shunt/shunt-hx-run.webp'),load('assets/shunt/shunt-hx-sit.webp')]).then(([run,sit])=>{
  if(!sit)return;
  const images={run,sit};let elapsed=rm.matches||!run?TOTAL:0,last=null,raf=0,w=0,h=TRACK,shown=false;
  const visible=()=>!root.classList.contains('booting')&&!root.classList.contains('keyboardOpen')&&!main.classList.contains('settings-page')&&!document.hidden&&!main.querySelector('#nb');
  function size(){const d=Math.min(devicePixelRatio||1,3),rect=nav.getBoundingClientRect();w=Math.max(0,rect.width);h=canvas.getBoundingClientRect().height||TRACK;canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);ctx.imageSmoothingQuality='high';}
  function render(now){raf=0;if(!shown){last=null;return}if(last!==null)elapsed=Math.min(TOTAL,elapsed+(now-last)/1000);last=now;drawTrack(ctx,images,elapsed,w,h);if(elapsed<TOTAL)raf=requestAnimationFrame(render);}
  function sync(){
   const next=visible(); if(next!==shown){shown=next;canvas.hidden=!shown;root.classList.toggle('shunt-visible',shown);last=null;if(!shown&&raf){cancelAnimationFrame(raf);raf=0}}
   if(!shown)return;
   if(rm.matches)elapsed=TOTAL;
   if(raf)cancelAnimationFrame(raf);size();raf=requestAnimationFrame(render);
  }
  new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['class']});
  new MutationObserver(sync).observe(main,{attributes:true,attributeFilter:['class']});
  new MutationObserver(()=>{if(visible()!==shown)sync()}).observe(main,{childList:true,subtree:true});
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(sync).observe(nav);
  document.addEventListener('visibilitychange',sync);window.addEventListener('resize',sync);if(rm.addEventListener)rm.addEventListener('change',sync);sync();
 }).catch(()=>{canvas.hidden=true;root.classList.remove('shunt-visible')});
}
try{start()}catch(_){/* Optional mascot must never prevent NOTES from opening. */}
})();
