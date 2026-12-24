/* HX Bureau / Shunt — one skeletal rig from first stride through seated idle. */
(function(){
'use strict';
const TRACK=60, RUN_TIME=2.55, SIT_TIME=.66, TOTAL=RUN_TIME+SIT_TIME, H=1306,W=1205;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const mix=(a,b,t)=>a+(b-a)*t;
const BODY='#343434', EDGE='#000000', FAR='#202020';
function pulse(t,start,down,hold,up){const x=t-start;return x<0||x>down+hold+up?0:x<down?smooth(x/down):x<down+hold?1:1-smooth((x-down-hold)/up)}
function travelAt(t,duration=RUN_TIME){ // Integrate a trapezoidal speed profile, easing both ends.
 const a=.30,b=.42,v=1/(duration-(a+b)/2),x=clamp(t,0,duration);
 if(x<a)return v*x*x/(2*a);
 if(x>duration-b){const r=duration-x;return 1-v*r*r/(2*b)}
 return v*(x-a/2);
}
function runDuration(w,h=TRACK){return RUN_TIME*Math.max(1,w/390*TRACK/h)}
function pose(t,w,h=TRACK){
 const s=h/H, right=Math.max(9,h*.16), sitX=w-right-W*s;
 const duration=runDuration(w,h),total=duration+SIT_TIME;
 const start=-W*s, distance=sitX-start, travel=travelAt(t,duration), q=smooth((t-duration)/SIT_TIME);
 const phase=distance*travel/(s*1100), speed=clamp(t/.30)*clamp((duration-t)/.42),land=smooth((t-duration+.22)/.22);
 const bob=-Math.sin(phase*Math.PI*4)*25*speed*(1-q);
 const idle=Math.max(0,t-total);
 return {x:start+distance*travel,sitX,s,phase,speed,q,bob,idle,land,duration,total};
}
function path(ctx,points,q,other){ctx.beginPath();for(let i=0;i<points.length;i++){const p=points[i],v=other?points[i].map((n,j)=>mix(n,other[i][j],q)):p;if(i===0)ctx.moveTo(...v);else ctx.bezierCurveTo(...v)}}
function paint(ctx,fill=BODY,line=15){ctx.fillStyle=fill;ctx.strokeStyle=EDGE;ctx.lineWidth=line;ctx.lineCap=ctx.lineJoin='round';ctx.fill();ctx.stroke()}
const torsoSit=[[394,810],[365,855,355,914,354,967],[281,993,236,1055,247,1138],[255,1185,291,1220,332,1246],[470,1260,680,1260,799,1246],[851,1221,897,1149,870,1069],[858,1019,821,986,789,966],[779,910,762,855,736,805],[653,781,495,792,394,810]];
// Same number of cubic segments in each silhouette so every point really moves.
const torsoRun9=[[215,746],[-30,706,-156,661,-252,706],[-325,734,-395,779,-404,860],[-413,926,-381,984,-330,1006],[-205,1076,-8,1014,188,1045],[382,1079,530,1066,600,1035],[647,1014,672,988,682,968],[729,906,700,860,615,833],[523,806,377,774,215,746]];
const tailRun=[[-270,818],[-447,770,-647,638,-644,474],[-646,425,-626,352,-555,330],[-472,299,-408,337,-377,390],[-344,442,-339,505,-384,534],[-417,564,-466,538,-461,489],[-465,453,-494,435,-510,465],[-550,524,-470,639,-326,696],[-285,736,-270,790,-270,818]];
const tailSit=[[799,1095],[895,1043,959,944,952,889],[946,857,923,846,898,863],[878,886,854,900,825,876],[797,851,799,815,823,784],[854,746,908,730,957,744],[1020,758,1064,824,1066,896],[1069,1015,982,1111,867,1169],[830,1180,810,1140,799,1095]];
function tail(ctx,p,wiggle){
 const r=tailRun.map((v,i)=>v.map((n,j)=>n+(j%2?0:wiggle*Math.sin(i*Math.PI/8))));
 const s=tailSit.map((v,i)=>v.map((n,j)=>n+(j%2?wiggle*.40*Math.sin(i*Math.PI/8):wiggle*Math.sin(i*Math.PI/8))));
 path(ctx,r,p.q,s);ctx.closePath();paint(ctx);
}
function stride(phase){
 const f=((phase%1)+1)%1;
 // Paw travels backwards at constant speed in its planted phase, forwards in the airborne phase.
 return f<.53?{x:291.5-1100*f,y:0}:{x:mix(-291.5,291.5,smooth((f-.53)/.47)),y:-190*Math.sin(Math.PI*(f-.53)/.47)};
}
const limbs=[
 {run:[-247,825],sit:[755,1127,759,1186,759,1226],off:.48,front:false,near:false},
 {run:[530,850],sit:[737,987,688,1120,635,1227],off:.0,front:true,near:false},
 {run:[-285,795],sit:[342,1120,361,1185,356,1228],off:.0,front:false,near:true},
 {run:[490,868],sit:[410,982,452,1139,483,1227],off:.48,front:true,near:true}
];
// Two-bone geometry. The fore elbow bends back; the hind stifle bends forward.
// The hind hock is a third, opposite-facing joint, not a rigid swinging stick.
function joint(A,B,l1,l2,bend){
 const dx=B[0]-A[0],dy=B[1]-A[1],actual=Math.hypot(dx,dy)||1;
 const d=clamp(actual,Math.abs(l1-l2)+.01,l1+l2-.01);
 const along=(l1*l1-l2*l2+d*d)/(2*d),height=Math.sqrt(Math.max(0,l1*l1-along*along));
 const ux=dx/actual,uy=dy/actual;
 // Scale the longitudinal component when almost fully extended.
 return [A[0]+ux*along*actual/d+uy*height*bend,A[1]+uy*along*actual/d-ux*height*bend];
}
function legGeometry(d,p){
 const {q,phase,speed,bob,land}=p, a=stride(phase+d.off),[rx,ry]=d.run,[sx,sy,skx,sky,sfx,sfy]=d.sit;
 const hip=[mix(rx,sx,q),mix(ry+bob,sy,q)];
 const fx=mix(rx+a.x*(1-land),sfx,q),fy=mix(1223+a.y*speed*(1-land),sfy,q);
 const airborne=-a.y/190*speed*(1-land);
 // Paw is the contact point. The ankle/hock moves separately as it flexes.
 const ankle=[fx-mix(d.front?36+airborne*29:84+airborne*46,7,q),fy-mix(d.front?62+airborne*12:124+airborne*25,53,q)];
 const runK=joint(hip,ankle,d.front?225:205,d.front?225:218,d.front?-1:1);
 const knee=[mix(runK[0],skx,q),mix(runK[1],sky,q)];
 return {hip,knee,ankle,paw:[fx,fy],airborne};
}
function legPath(ctx,d,p){
 const g=legGeometry(d,p),{hip,knee,ankle,paw}=g,q=p.q;
 const pts=[hip,knee,ankle], widths=d.front?[100,82,66]:[125,108,92];
 const norm=(a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;return [dy/l,-dx/l]};
 const n1=norm(hip,knee),n2=norm(knee,ankle);
 const mx=n1[0]+n2[0],my=n1[1]+n2[1],ml=Math.hypot(mx,my);
 const normalMid=d.front?[mx*.65,my*.65]:ml>.15?[mx/ml,my/ml]:n2;
 const ns=[n1,normalMid,n2];
 const side=k=>pts.map((v,i)=>[v[0]+ns[i][0]*widths[i]*k,v[1]+ns[i][1]*widths[i]*k]);
 const right=side(1),left=side(-1);
 const [x,y]=paw, pawW=mix(86,d.front?76:86,q);
 // Outline follows all three bones, with small rounded corners only, so the
 // elbow, stifle and hock are visibly articulated as a cat plants each paw.
 const contour=[...right,[x+pawW*.74,y-31],[x+pawW+8,y+6],[x+pawW*.62,y+40],[x-pawW*.72,y+40],[x-pawW-6,y+9],[x-pawW*.67,y-27],...left.reverse()];
 function between(a,b,k){return [mix(a[0],b[0],k),mix(a[1],b[1],k)]}
 ctx.beginPath();ctx.moveTo(...between(contour[contour.length-1],contour[0],.78));
 for(let i=0;i<contour.length;i++){
  const prev=contour[(i+contour.length-1)%contour.length],v=contour[i],next=contour[(i+1)%contour.length];
  const r=i===1||i===contour.length-2?.20:.32;
  ctx.lineTo(...between(v,prev,r));ctx.quadraticCurveTo(...v,...between(v,next,r));
 }ctx.closePath();
}
function torsoPath(ctx,p){
 const r=torsoRun9.map(v=>v.map((n,i)=>n+(i%2?p.bob:0)));
 path(ctx,r,p.q,torsoSit);ctx.closePath();
}
function bodyAndLegs(ctx,p){
 // Paint distant paws first. Then outline the entire near-side silhouette
 // before filling all three overlapping pieces. This removes internal black
 // shoulder/hip seams, like a single connected animal, not a jointed robot.
 for(const d of limbs.filter(d=>!d.near)){legPath(ctx,d,p);paint(ctx,p.q>.80?BODY:FAR,12)}
 for(const stroke of [true,false]){
  for(const d of limbs.filter(d=>d.near)){legPath(ctx,d,p);if(stroke){ctx.strokeStyle=EDGE;ctx.lineWidth=15;ctx.stroke()}else{ctx.fillStyle=BODY;ctx.fill()}}
  torsoPath(ctx,p);if(stroke){ctx.strokeStyle=EDGE;ctx.lineWidth=15;ctx.stroke()}else{ctx.fillStyle=BODY;ctx.fill()}
 }
 // Only when sitting, the forelegs separate visually. Draw an open contour
 // from the shoulder down the leg (never an enclosed upper "joint").
 if(p.q>.48){
  ctx.save();ctx.globalAlpha*=smooth((p.q-.48)/.52);ctx.strokeStyle=EDGE;ctx.lineWidth=12;ctx.lineCap='round';
  for(const d of limbs.filter(d=>d.front)){
   const g=legGeometry(d,p),k=d.near?-1:1;
   ctx.beginPath();ctx.moveTo(g.hip[0]+k*18,g.hip[1]+13);
   ctx.quadraticCurveTo(g.knee[0]+k*48,g.knee[1]+5,g.ankle[0]+k*58,g.ankle[1]-8);
   ctx.quadraticCurveTo(g.paw[0]+k*80,g.paw[1]+18,g.paw[0]+k*45,g.paw[1]+35);ctx.stroke();
  }
  ctx.beginPath();ctx.moveTo(mix(500,541,p.q),mix(1095,1026,p.q));ctx.quadraticCurveTo(566,1080,565,1251);ctx.moveTo(mix(640,590,p.q),mix(1095,1026,p.q));ctx.quadraticCurveTo(566,1080,565,1145);ctx.stroke();
  ctx.restore();
 }

}
const eyeData=[
{x:273,y:552,ex:523,ey:498,cover:'M266 545 L524 489 Q534 490 533 506 Q544 567 513 611 Q478 656 405 660 Q308 667 280 601 Q269 577 266 545Z',white:'M284 558 L511 509 Q527 570 484 609 Q448 646 383 646 Q306 645 284 558Z',pupil:455,lower:[294,628,339,658,395,655,473,653,540,603]},
{x:624,y:470,ex:861,ey:417,cover:'M617 461 L862 406 Q870 405 870 421 Q878 486 843 528 Q812 569 748 572 Q650 579 625 505 Q620 492 617 461Z',white:'M636 478 L851 430 Q859 491 817 529 Q789 553 740 556 Q662 560 636 478Z',pupil:755,lower:[642,538,686,571,747,569,823,569,878,512]}
];
const HEAD='M0 480 L205 485 L407 290 L602 236 L892 366 L1205 370 L1205 640 L808 734 L762 759 Q780 816 750 845 Q707 869 637 877 Q637 918 605 941 Q565 965 527 939 Q503 920 500 882 Q411 885 376 851 Q358 830 367 800 L0 820 Z';
const SEAT_BODY='M0 800 L364 800 Q550 835 747 764 L774 805 L787 966 Q874 995 895 1102 L870 1205 L855 1306 H0 Z',SEAT_TAIL='M850 720 H1205 V1210 H820 L835 1130 L861 1060 L884 1040 L885 1020 L866 980 L810 900 L790 850 L790 802 L800 770 Z';
const EAR_L='M0 0 H446 L417 309 L208 520 L0 552 Z',EAR_R='M555 0 H1205 V402 L884 392 L580 267 Z';
const paths=new Map();function shapePath(s){if(!paths.has(s))paths.set(s,new Path2D(s));return paths.get(s)}
function clipDraw(ctx,image,shape){ctx.save();ctx.clip(shapePath(shape));ctx.drawImage(image,0,0,W,H);ctx.restore()}
function reactionAt(t,strength=1){
 if(t<0||t>=1.30)return {look:0,blink:0,ear:0,tail:0,tilt:0};
 const a=pulse(t,.02,.22,.46,.58)*strength;
 return {look:a,blink:pulse(t,.15,.13,.20,.32)*.56,ear:a,tail:Math.sin(t*23)*pulse(t,0,.12,.43,.70)*strength,tilt:a};
}
function head(ctx,image,p,reaction){
 const idle=p.idle, t=idle%13;
 const glance= -31*pulse(t,5.2,.26,1.05,.42)-40*reaction.look;
 const blink=Math.max(pulse(t,1.15,.095,.035,.15),.9*pulse(t,7.83,.11,.015,.15),reaction.blink);
 const earL=.048*pulse(t,3.8,.12,.06,.26)+.08*reaction.ear,earR=-.055*pulse(t,9.3,.14,.08,.28)-.055*reaction.ear;
 ctx.save();
 const run=1-p.q, breath=Math.sin(idle*2.35)*5*p.q;
 ctx.translate(560,805+p.bob+breath-25*run);
 ctx.rotate(.045*run*Math.sin(p.phase*Math.PI*2)+.017*Math.abs(glance/31)-.065*reaction.tilt);
 ctx.scale(1+.035*run,1+.02*run);ctx.translate(-560,-805);
 // Each ear pivots at its base. The head layer covers the joint overlap.
 ctx.save();ctx.translate(290,380);ctx.rotate(earL);ctx.translate(-290,-380);clipDraw(ctx,image,EAR_L);ctx.restore();
 ctx.save();ctx.translate(738,295);ctx.rotate(earR);ctx.translate(-738,-295);clipDraw(ctx,image,EAR_R);ctx.restore();
 clipDraw(ctx,image,HEAD);
 for(const e of eyeData){
  if(Math.abs(glance)>.01){
   ctx.save();ctx.clip(shapePath(e.white));ctx.fillStyle='#E8E8E8';ctx.fillRect(e.x,e.ey-10,300,190);
   const cx=e.pupil+glance,top=e.y+(e.ey-e.y)*(cx-e.x)/(e.ex-e.x)-14;
   ctx.fillStyle=EDGE;ctx.beginPath();ctx.moveTo(cx-20,top);ctx.lineTo(cx+20,top);ctx.lineTo(cx+20,top+66);ctx.quadraticCurveTo(cx+20,top+86,cx,top+86);ctx.quadraticCurveTo(cx-20,top+86,cx-20,top+66);ctx.closePath();ctx.fill();ctx.restore();
  }
  if(blink>0){
   const a=[e.x,e.y],b=[e.ex,e.ey],line=[];
   for(const k of [1/6,1/3,1/2,2/3,5/6])line.push(mix(a[0],b[0],k),mix(a[1],b[1],k));
   const c=line.map((v,i)=>mix(v,e.lower[i],blink));
   ctx.save();ctx.clip(shapePath(e.cover));ctx.fillStyle='#343434';ctx.beginPath();ctx.moveTo(e.x-28,e.y-88);ctx.lineTo(e.ex+28,e.ey-88);ctx.lineTo(e.ex,e.ey);ctx.bezierCurveTo(c[8],c[9],c[6],c[7],c[4],c[5]);ctx.bezierCurveTo(c[2],c[3],c[0],c[1],e.x,e.y);ctx.closePath();ctx.fill();if(blink>.90)ctx.fillRect(e.x-35,e.y-105,320,245);ctx.restore();
   ctx.strokeStyle=EDGE;ctx.lineWidth=9;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(e.x,e.y);ctx.bezierCurveTo(c[0],c[1],c[2],c[3],c[4],c[5]);ctx.bezierCurveTo(c[6],c[7],c[8],c[9],e.ex,e.ey);ctx.stroke();
  }
 }
 ctx.restore();
}
function seatBody(ctx,img,wiggle){
 ctx.save();ctx.translate(835,1120);ctx.rotate(-wiggle*.0008);ctx.translate(-835,-1120);clipDraw(ctx,img,SEAT_TAIL);ctx.restore();
 clipDraw(ctx,img,SEAT_BODY);
}
function movingBody(ctx,p,wiggle){tail(ctx,p,wiggle);bodyAndLegs(ctx,p)}
// Rasterize each lower-body pose at full opacity first. Add their premultiplied
// pixels instead of layering translucent strokes. The shared body never fades
// to the background, regardless of how many paths overlap.
const blendBuffers=new WeakMap();
function bodyBlend(ctx,images,p,wiggle,skin){
 let pair=blendBuffers.get(images);
 if(!pair){
  const factory=images.makeCanvas||(typeof document!=='undefined'?()=>document.createElement('canvas'):null);
  if(!factory){if(skin<.5)movingBody(ctx,p,wiggle);else seatBody(ctx,images.sit,wiggle);return}
  pair=[factory(),factory()];blendBuffers.set(images,pair);
 }
 const w=Math.ceil(W*p.s*3),h=Math.ceil(H*p.s*3);
 for(let i=0;i<2;i++){
  const c=pair[i];if(c.width!==w||c.height!==h){c.width=w;c.height=h}
  const x=c.getContext('2d');x.setTransform(w/W,0,0,h/H,0,0);x.clearRect(0,0,W,H);x.globalAlpha=1;x.globalCompositeOperation='source-over';
  if(i===0)movingBody(x,p,wiggle);else seatBody(x,images.sit,wiggle);
 }
 ctx.save();ctx.globalAlpha=1-skin;ctx.drawImage(pair[0],0,0,W,H);
 ctx.globalCompositeOperation='lighter';ctx.globalAlpha=skin;ctx.drawImage(pair[1],0,0,W,H);ctx.restore();
}
function drawTrack(ctx,images,t,w,h=TRACK,staticOnly=false,tapTime=-1,tapStrength=1){
 const reaction=reactionAt(tapTime,tapStrength),p=pose(staticOnly?runDuration(w,h)+SIT_TIME:t,w,h);ctx.clearRect(0,0,w,h);
 if(!images.sit)return;
 if(staticOnly&&tapTime<0){ctx.drawImage(images.sit,p.sitX,0,W*p.s,h);return}
 if(staticOnly){reaction.tilt=0;reaction.ear=0;reaction.tail=0;}
 ctx.save();ctx.translate(p.x,0);ctx.scale(p.s,p.s);
 const wiggle=28*Math.sin(p.phase*Math.PI*2)*p.speed+19*Math.sin(p.idle*1.35)*p.q+65*reaction.tail;
 const skin=smooth((p.q-.90)/.10);
 if(skin===0)movingBody(ctx,p,wiggle);
 else if(skin===1)seatBody(ctx,images.sit,wiggle);
 else bodyBlend(ctx,images,p,wiggle,skin);
 head(ctx,images.sit,p,reaction);ctx.restore();
}
if(typeof module!=='undefined'&&module.exports)module.exports={pose,drawTrack,TRACK,RUN_TIME,SIT_TIME,TOTAL,travelAt,stride,joint,legGeometry,runDuration,reactionAt};
if(typeof document==='undefined')return;
function start(){
 const nav=document.getElementById('nav'),main=document.querySelector('main');
 if(!nav||!main)return;
 const canvas=document.createElement('canvas');canvas.id='shunt-track';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;nav.appendChild(canvas);
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const hit=document.createElement('div');hit.id='shunt-hit';hit.tabIndex=0;hit.setAttribute('role','button');hit.setAttribute('aria-label','Потрогать Шунта');hit.hidden=true;nav.appendChild(hit);
 const rm=matchMedia('(prefers-reduced-motion: reduce)'),root=document.documentElement;
 const load=src=>new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=src});
 load('assets/shunt/shunt-hx-sit.webp').then(sit=>{
  if(!sit)return;
  const images={sit};let elapsed=rm.matches?TOTAL:0,last=null,raf=0,w=0,h=TRACK,shown=false,failed=false,tapped=-Infinity,tapStrength=1;
  const visible=()=>!root.classList.contains('booting')&&!root.classList.contains('keyboardOpen')&&!main.classList.contains('settings-page')&&!document.hidden&&!main.querySelector('#nb');
  function size(){const d=Math.min(devicePixelRatio||1,3),rect=nav.getBoundingClientRect();w=Math.max(0,rect.width);h=canvas.getBoundingClientRect().height||TRACK;canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);ctx.imageSmoothingQuality='high';}
  function render(now){
   raf=0;if(!shown){last=null;return}if(last!==null)elapsed+=(now-last)/1000;last=now;
   const seated=elapsed>=runDuration(w,h)+SIT_TIME||rm.matches||failed;
   hit.hidden=!seated;
   const dt=(now-tapped)/1000,active=dt>=0&&dt<1.30;
   try{drawTrack(ctx,images,elapsed,w,h,rm.matches||failed,active?(rm.matches?.38:dt):-1,tapStrength)}
   catch(_){failed=true;canvas.width=canvas.width;const d=Math.min(devicePixelRatio||1,3);ctx.setTransform(d,0,0,d,0,0);drawTrack(ctx,images,TOTAL,w,h,true)}
   if((!rm.matches&&!failed)||active)raf=requestAnimationFrame(render);
  }
  hit.addEventListener('pointerdown',()=>{hit.dataset.pointer='1'});
  hit.addEventListener('blur',()=>{delete hit.dataset.pointer});
  hit.addEventListener('keydown',e=>{delete hit.dataset.pointer;if(e.key==='Enter'||e.key===' '){e.preventDefault();hit.click()}});
  hit.addEventListener('click',e=>{
   e.stopPropagation();if(!shown||hit.hidden)return;
   const now=performance.now();tapStrength=now-tapped<1700?Math.min(1.65,tapStrength+.30):1;
   tapped=now;if(!raf){last=null;raf=requestAnimationFrame(render)}
  });
  function sync(){
   const next=visible(); if(next!==shown){shown=next;canvas.hidden=!shown;if(!shown){hit.hidden=true;tapped=-Infinity}root.classList.toggle('shunt-visible',shown);last=null;if(!shown&&raf){cancelAnimationFrame(raf);raf=0}}
   if(!shown)return;
   if(rm.matches)elapsed=runDuration(nav.getBoundingClientRect().width,h)+SIT_TIME;
   if(raf)cancelAnimationFrame(raf);size();raf=requestAnimationFrame(render);
  }
  new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['class']});
  new MutationObserver(sync).observe(main,{attributes:true,attributeFilter:['class']});
  new MutationObserver(()=>{if(visible()!==shown)sync()}).observe(main,{childList:true,subtree:true});
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(sync).observe(nav);
  document.addEventListener('visibilitychange',sync);window.addEventListener('resize',sync);if(rm.addEventListener)rm.addEventListener('change',sync);sync();
 }).catch(()=>{canvas.hidden=true;hit.hidden=true;root.classList.remove('shunt-visible')});
}
try{start()}catch(_){/* Optional mascot must never prevent NOTES from opening. */}
})();
