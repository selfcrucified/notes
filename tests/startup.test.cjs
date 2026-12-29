'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),asset=html.match(/href="(styles\/[^"]+\.css)"/)[1],css=fs.readFileSync(path.join(root,asset),'utf8'),shell=fs.readFileSync(path.join(root,html.match(/src="(app\/shell-v\d+\.js)"/)[1]),'utf8');
const frames=css.match(/@keyframes startupCaretSequence\{(.*?)\}\}@/s)[1]+'}';
assert.match(frames,/34%\{left:100%;opacity:1\}/);
assert.match(frames,/5\.666667%\{left:20%;opacity:1\}/);
assert.match(css,/\.startupWord\.ready \.startupCaret\{animation:startupCaretSequence var\(--hx-motion-startup\) steps\(1,end\) both!important\}/);
console.log('PASS single sequence preserves original typing movement');
const phases=[...frames.matchAll(/([\d.]+)%\{left:100%;opacity:(\d)/g)].map(m=>[Math.round(+m[1]*18),+m[2]]);
assert.deepEqual(phases,[[612,1],[850,0],[1150,1],[1450,1],[1500,0],[1800,0]]);
assert.match(frames,/80\.555556%\{left:100%;opacity:1\}83\.333333%\{left:100%;opacity:0;visibility:hidden\}100%\{left:100%;opacity:0;visibility:hidden\}/);
assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.startupWord>span\{opacity:1!important\}\.startupCaret\{display:none!important\}/);
console.log('PASS one 300ms off/on blink, 350ms fade, final hidden visibility, reduced motion');
function startup(){
 let removed=0,ready=0,unbooted=0,listener,timeout,delay,cleared=false;
 const caret={remove(){removed++},addEventListener(n,fn){assert.equal(n,'animationend');listener=fn}};
 const word={querySelector:s=>s==='.startupCaret'?caret:null,classList:{add(n){assert.equal(n,'ready');ready++}}};
 const box={getBoundingClientRect:()=>({top:0,bottom:400})};
 const ctx={document:{querySelector:s=>s==='.startupWord'?word:box,documentElement:{classList:{remove(n){assert.equal(n,'booting');unbooted++}}}},window:{},innerHeight:400,requestAnimationFrame:fn=>fn(),setTimeout:(fn,ms)=>{timeout=fn;delay=ms;return 1},clearTimeout:id=>{assert.equal(id,1);cleared=true}};
 vm.runInNewContext(shell.trimEnd().split('\n').at(-1),ctx);
 assert.equal(ready,1);assert.equal(unbooted,1);assert.equal(delay,1900);assert.equal(removed,0);
 return{event:name=>listener({animationName:name}),timeout:()=>timeout(),removed:()=>removed,cleared:()=>cleared};
}
let s=startup();s.event('letterOn');assert.equal(s.removed(),0);s.event('startupCaretSequence');assert.equal(s.removed(),1);assert.equal(s.cleared(),true);
s=startup();s.timeout();assert.equal(s.removed(),1);
console.log('PASS animationend and fallback both permanently remove cursor');
