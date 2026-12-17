// Keyboard geometry: one coordinate system; one scroll container.
(()=>{
 const main=document.querySelector('main'),root=document.documentElement,vv=window.visualViewport;
 if(!main||!vv)return;
 let frame=0,caretTimer=0,focusTimer=0,keyboard=false,baseHeight=0,baseTop=0,previousTop=null,previousHeight=null,lastWidth=0,caretPendingAt=null,touchStart=null,manualUntil=0,lastSelection=null,settleUntil=0,lastViewportTop=0;const accessoryGap=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?44:12;
 function textInput(el){return !!(el&&main.contains(el)&&(el.isContentEditable||el.matches('textarea,input:not([type]),input[type="text"],input[type="search"],input[type="email"],input[type="password"],input[type="tel"],input[type="url"],input[type="number"]')))}
 function measureBase(){const body=document.body.getBoundingClientRect();baseTop=Math.max(12,main.getBoundingClientRect().top-body.top);baseHeight=Math.max(innerHeight,document.body.clientHeight,vv.height);lastWidth=vv.width}
 measureBase();
 function caretRect(el){
   if(!el.isContentEditable)return el.getBoundingClientRect();
   const sel=getSelection();if(!sel?.focusNode||!el.contains(sel.focusNode))return null;
   const range=document.createRange();try{range.setStart(sel.focusNode,sel.focusOffset);range.collapse(true)}catch{return null}
   let rect=range.getBoundingClientRect();if(rect.height>0)return rect;
   const n=range.startContainer,o=range.startOffset;
   if(n.nodeType===3&&n.length){try{range.setStart(n,Math.min(o,n.length-1));range.setEnd(n,Math.min(o+1,n.length));rect=range.getBoundingClientRect();if(rect.height>0)return rect}catch{}}
   const element=n.nodeType===1?n:n.parentElement;
   if(element&&element!==el){rect=element.getBoundingClientRect();const line=parseFloat(getComputedStyle(element).lineHeight)||24;if(rect.height>0&&rect.height<=line*1.8)return rect;if(rect.height>0&&n.nodeType===1&&(o===0||o===n.childNodes.length)){const top=o===0?rect.top:Math.max(rect.top,rect.bottom-line);return {top,bottom:top+line,height:line}}}
   // Empty editor: use its first line, not the entire contenteditable box.
   if(n===el&&!el.textContent.trim()){rect=el.getBoundingClientRect();const line=parseFloat(getComputedStyle(el).lineHeight)||24;return {top:rect.top+8,bottom:rect.top+8+line}}
   return null
 }
 function revealCaret(){
   caretTimer=0;caretPendingAt=null;if(!keyboard||touchStart?.moved||Date.now()<manualUntil)return;if(Date.now()<settleUntil){queueCaret(settleUntil-Date.now());return}const el=document.activeElement;if(!textInput(el)||!el.isConnected)return;
   const rect=caretRect(el);if(!rect)return;
   const bounds=main.getBoundingClientRect(),bar=main.querySelector('#stickyFormat:not([hidden])');
   let top=bounds.top+12,bottom=bounds.bottom-20;
   if(bar&&el.isContentEditable){const b=bar.getBoundingClientRect();if(b.bottom>top&&b.top<bottom)top=Math.max(top,b.bottom+10)}
   if(bottom<=top)return;
   let delta=0;
   if(rect.bottom>bottom+4)delta=rect.bottom-bottom+14;
   else if(rect.top<top-4)delta=rect.top-top-10;
   if(Math.abs(delta)>2){const limit=Math.max(0,main.scrollHeight-main.clientHeight);main.scrollTop=Math.max(0,Math.min(limit,main.scrollTop+delta))}
 }
 function cancelCaret(){clearTimeout(caretTimer);caretTimer=0;caretPendingAt=null}
 function queueCaret(delay=100){if(!keyboard||touchStart?.moved||Date.now()<manualUntil)return;const now=Date.now();if(caretPendingAt===null)caretPendingAt=now;clearTimeout(caretTimer);caretTimer=setTimeout(revealCaret,Math.max(0,Math.max(settleUntil-now,Math.min(delay,180-(now-caretPendingAt)))))}
 function selectionChanged(){const sel=getSelection(),el=document.activeElement;if(!textInput(el))return false;const next=el.isContentEditable?[el,sel?.focusNode,sel?.focusOffset]:[el,el.selectionStart,el.selectionEnd];const changed=!lastSelection||next.some((v,i)=>v!==lastSelection[i]);lastSelection=next;return changed}
 function adjust(){
   frame=0;const active=document.activeElement,focused=textInput(active);
   if(!keyboard&&Math.abs(vv.width-lastWidth)>40){measureBase()}
   if(!keyboard&&!focused)measureBase();
   const full=Math.max(baseHeight,innerHeight,document.body.clientHeight),shrink=full-vv.height;
   const next=keyboard?shrink>60:focused&&shrink>100;
   if(!next){
     if(keyboard){keyboard=false;root.classList.remove('keyboardOpen');main.style.removeProperty('--notes-keyboard-top');main.style.removeProperty('--notes-keyboard-height');main.style.removeProperty('--notes-keyboard-offset');previousTop=previousHeight=null;lastViewportTop=0;settleUntil=0;cancelCaret();lastSelection=null}
     if(!focused)measureBase();return
   }
   const opened=!keyboard;if(opened){keyboard=true;manualUntil=0;settleUntil=Date.now()+180;root.classList.add('keyboardOpen')}
   // The fixed container uses layout-viewport coordinates. Compensate native viewport pan with a transform only, never by changing its height or scroll position.
   const t=Math.round(baseTop),heightPx=Math.max(1,Math.floor(vv.height-t-accessoryGap)),offset=Math.round(Math.max(0,vv.offsetTop));
   const changed=t!==previousTop||heightPx!==previousHeight;
   if(t!==previousTop){main.style.setProperty('--notes-keyboard-top',t+'px');previousTop=t}
   if(heightPx!==previousHeight){main.style.setProperty('--notes-keyboard-height',heightPx+'px');previousHeight=heightPx;settleUntil=Math.max(settleUntil,Date.now()+100)}
   if(opened||offset!==lastViewportTop){main.style.setProperty('--notes-keyboard-offset',offset+'px');lastViewportTop=offset}
   if(opened||changed)queueCaret(100)
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(adjust)}
 vv.addEventListener('resize',schedule);vv.addEventListener('scroll',schedule);
 window.addEventListener('resize',schedule);
 document.addEventListener('focusin',()=>{lastSelection=null;manualUntil=0;schedule();queueCaret()});
 document.addEventListener('focusout',()=>{clearTimeout(focusTimer);focusTimer=setTimeout(schedule,100)});
 document.addEventListener('selectionchange',()=>{if(keyboard&&selectionChanged())queueCaret(100)});
 document.addEventListener('input',()=>{if(keyboard&&textInput(document.activeElement)){manualUntil=0;queueCaret(55)}});
 main.addEventListener('touchstart',e=>{const t=e.touches[0];if(t)touchStart={x:t.clientX,y:t.clientY,moved:false}},{passive:true});
 main.addEventListener('touchmove',e=>{const t=e.touches[0];if(t&&touchStart&&Math.hypot(t.clientX-touchStart.x,t.clientY-touchStart.y)>10){touchStart.moved=true;manualUntil=Date.now()+450;cancelCaret()}},{passive:true});
 main.addEventListener('touchend',()=>{if(touchStart?.moved){manualUntil=Date.now()+450;cancelCaret()}else{manualUntil=0;queueCaret(100)}touchStart=null},{passive:true});
 main.addEventListener('touchcancel',()=>{touchStart=null;manualUntil=Date.now()+450;cancelCaret()},{passive:true});
 schedule()
})();

(()=>{const nav=document.querySelector('nav');function version(){if(!nav.querySelector('#navVersion')){const el=document.createElement('span');el.id='navVersion';el.textContent='v'+document.querySelector('meta[name="notes-build"]').content;nav.append(el)}}version()})();
(()=>{const word=document.querySelector('.startupWord');const start=()=>{let last='',stable=0,frames=0;function frame(){const m=document.querySelector('main').getBoundingClientRect(),n=document.querySelector('nav').getBoundingClientRect(),v=window.visualViewport;const key=[m.top,m.bottom,n.bottom,innerHeight,v?.height,v?.offsetTop].map(x=>Math.round(x||0)).join('/');stable=key===last?stable+1:0;last=key;if((stable>=5&&frames>=12)||frames>=60){document.documentElement.classList.remove('booting');const caret=word.querySelector('.startupCaret');if(caret){const finish=()=>{clearTimeout(timer);caret.remove()};const timer=setTimeout(finish,1900);caret.addEventListener('animationend',e=>{if(e.animationName==='startupCaretSequence')finish()})}word.classList.add('ready')}else{frames++;requestAnimationFrame(frame)}}requestAnimationFrame(frame)};if(document.fonts?.ready)document.fonts.ready.then(start,start);else start()})();