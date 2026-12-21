'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{webcrypto:crypto}=require('node:crypto');
const source=fs.readFileSync(path.join(__dirname,'../app/modules/chat-bridge-v1.js'),'utf8');
let data={notes:[],folders:[],tasks:[],trips:[],received:[],trash:[]},failSave=false;
const nav={editing:null};
const ctx=vm.createContext({crypto,TextEncoder,Date,JSON,console,NotesNav:nav,document:{querySelector:()=>null},getData:()=>data,isRecording:()=>false,isMediaWriting:()=>false,isVoicePending:()=>false,hasStorageReadError:()=>false,hasSaveFailed:()=>false,storageCurrent:()=>true,esc:s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),richText:s=>s.replace(/<\/div>/g,'\n').replace(/<[^>]+>/g,'').trimEnd(),snapshotNote:n=>{(n.history??=[]).push({title:n.title,body:n.body,rich:n.rich})},commitData:fn=>{if(failSave)throw Error('save failed');fn();return true}});
vm.runInContext(source,ctx);const b=vm.runInContext('NotesChatBridge',ctx);
let i=0;const cmd=(kind,note_id,args)=>({kind,note_id,args,id:'00000000-0000-4000-8000-'+String(++i).padStart(12,'0')});
function check(label){console.log('PASS',label)}
(async()=>{
 const create=cmd('create','note-one',{title:'Тест',body:'<script>alert(1)</script>'});
 assert.equal((await b.apply(create)).state,'applied');assert.equal(data.notes.length,1);assert.match(data.notes[0].rich,/&lt;script&gt;/);assert.equal((await b.apply(create)).state,'applied');assert.equal(data.notes.length,1);check('Create sanitizes markup and retries do not duplicate');
 const n=data.notes[0],rev=await b.revision(n);
 const edit=cmd('edit',n.id,{mode:'rename',revision:rev,value:'Новое'});
 assert.equal((await b.apply(edit)).state,'applied');assert.equal(n.title,'Новое');assert.equal(n.history.length,1);
 assert.equal((await b.apply(edit)).state,'applied');assert.equal(n.history.length,1);check('Rename snapshots old version and is idempotent');
 assert.equal((await b.apply(cmd('edit',n.id,{mode:'append',revision:rev,value:'не должно появиться'}))).state,'conflict');assert.doesNotMatch(n.body,/не должно/);check('Stale revision cannot overwrite local changes');
 n.rich='<div><b>Important</b></div><div data-attachment="abc"></div>';n.body='Important';const r=await b.revision(n);
 assert.equal(b.canReplace(n),false);assert.equal((await b.apply(cmd('edit',n.id,{mode:'replace_body',revision:r,value:'bad'}))).state,'conflict');
 const append=cmd('edit',n.id,{mode:'append',revision:r,value:'safe'});
 assert.equal((await b.apply(append)).state,'applied');assert.match(n.rich,/<b>Important<\/b>/);assert.match(n.rich,/data-attachment="abc"/);assert.match(n.rich,/safe/);check('Rich/attached notes cannot be replaced; append preserves both');
 assert.equal(b.canReplace({rich:'<div>simple<br></div><p>text</p>'}),true);
 const plain={id:'plain',title:'Plain',body:'old',rich:'<div>old</div>'};data.notes.push(plain);
 assert.equal((await b.apply(cmd('edit',plain.id,{mode:'replace_body',revision:await b.revision(plain),value:'new'}))).state,'applied');
 assert.equal(plain.body,'new');assert.equal(plain.history[0].body,'old');check('Plain body replacement keeps previous content in history');

 nav.editing=n.id;assert.equal(await b.apply(cmd('create','note-two',{title:'Waiting',body:'x'})),null);nav.editing=null;check('No commands run while a note is open');
 const bad=cmd('create','note-three',{title:'Fails',body:'x'});failSave=true;await assert.rejects(b.apply(bad),/save failed/);assert(!data.received.includes('chat:'+bad.id));failSave=false;assert.equal((await b.apply(bad)).state,'applied');check('Failed save is not acknowledged; later retry succeeds');
 assert.equal((await b.apply(cmd('edit','deleted-note',{mode:'rename',revision:r,value:'no'}))).state,'conflict');check('Deleted notes are not resurrected');
 console.log('8 bridge checks passed');
})().catch(e=>{console.error(e);process.exitCode=1});
