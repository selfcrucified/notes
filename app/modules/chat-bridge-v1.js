// NOTES. — Private, opt-in ChatGPT bridge. Local database stays authoritative.
const NotesChatBridge=(()=>{
 const key=owner=>'notes-chat-link-v1-'+owner;
 let status='Не подключено';
 const getLink=()=>{try{const owner=getCloudOwner();return owner?JSON.parse(localStorage.getItem(key(owner))||'null'):null}catch{return null}};
 const setLink=v=>{const owner=getCloudOwner();if(!owner)throw Error('Сначала войди в аккаунт');if(v)localStorage.setItem(key(owner),JSON.stringify(v));else localStorage.removeItem(key(owner))};
 const say=s=>{status=s;const el=document.querySelector('#chatBridgeStatus');if(el)el.textContent=s};
 const settings=()=>'<div class="section">CHATGPT</div><p class="muted" id="chatBridgeStatus">'+esc(status)+'</p>'+(getLink()?'<div class="row"><button onclick="syncCloud(true)">Обновить</button><button onclick="chatBridgeDisconnect()">Отключить</button></div>':'<button onclick="chatBridgeConnect()">Подключить ChatGPT</button>');
 function blocked(){return NotesNav.editing||isRecording()||isMediaWriting()||isVoicePending()||hasStorageReadError()||hasSaveFailed()||!storageCurrent()}
 async function connect(){
  if(!getCloudOwner()||isBusy()||getLink())return;
  if(!confirm('Передавать названия и текст всех активных заметок в закрытую таблицу твоего Supabase-аккаунта для чтения и редактирования через ChatGPT? Не включаются вложения, задачи, поездки и архив.'))return;
  const code=prompt('Вставь код из приватной страницы NOTES ChatGPT Bridge.');if(code===null)return;
  if(!/^[a-f0-9]{64}$/.test(code.trim())){alert('Неверный код подключения');return}
  if(!beginOperation())return;
  // Save the device ID before the network call so an interrupted connection is retryable.
  const owner=getCloudOwner(),deviceKey=key(owner)+'-device';
  try{
   let device=localStorage.getItem(deviceKey);
   if(!device){device=crypto.randomUUID();localStorage.setItem(deviceKey,device)}
   const result=await NotesCloud.chatRPC('notes_chat_connect',{p_code:code.trim(),p_device:device});
   if(result?.connected!==true)throw Error('Сервер не подтвердил подключение');
   setLink({device});say('Подключено. Ожидаю синхронизацию.');
  }catch(e){say('ChatGPT: '+e.message);alert('Подключение не выполнено: '+e.message)}
  finally{endOperation();cloudUI()}
  if(getLink())syncCloud(true);
 }
 async function disconnect(){
  const link=getLink();if(!link||isBusy()||!confirm('Отключить ChatGPT и удалить его текстовую копию и очередь из облака? Локальные заметки останутся.'))return;
  if(!beginOperation())return;
  try{const r=await NotesCloud.chatRPC('notes_chat_disconnect',{p_device:link.device});if(r?.disconnected!==true)throw Error('Сервер не подтвердил отключение');setLink(null);say('Отключено')}
  catch(e){say('Не удалось отключить: '+e.message);alert(status)}
  finally{endOperation();cloudUI()}
 }
 function canReplace(n){return n.rich===undefined||!/<\s*(?!\/?(?:div|p|br)\s*\/?>)[a-z!/]/i.test(n.rich)}
 const stable=n=>JSON.stringify([n.id,n.title,n.body??'',n.rich??null,n.modified??'',n.parent??null]);
 async function revision(n){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stable(n)));return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')}
 async function snapshot(){
  if(blocked())throw Error('Ожидаю закрытия редактора или восстановления базы');
  const persisted=getStorageRevision(),notes=getData().notes.map(n=>({...n}));
  const rows=await Promise.all(notes.map(async n=>({id:n.id,title:n.title,body:n.body??'',revision:await revision(n),can_replace:canReplace(n)})));
  if(blocked()||persisted!==getStorageRevision())throw Error('Данные изменились, повторю позже');
  if(rows.length>2000||new TextEncoder().encode(JSON.stringify(rows)).length>3900000||rows.some(n=>n.title.length>1000||n.body.length>200000))throw Error('Слишком много текста для ChatGPT-моста; синхронизация не выполнена');
  return rows;
 }
 const markup=text=>String(text).split('\n').map(l=>'<div>'+(esc(l)||'<br>')+'</div>').join('');
 const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_.-]{1,200}$/.test(s);
 async function apply(c){
  if(blocked())return null;
  if(!c||typeof c.id!=='string'||!/^[a-f0-9-]{36}$/.test(c.id)||!validId(c.note_id))return null;
  const marker='chat:'+c.id,ack=state=>({id:c.id,state});
  if(getData().received.includes(marker))return ack('applied');
  const a=c.args;if(!a||typeof a!=='object')return ack('conflict');
  if(c.kind==='create'){
   if(typeof a.title!=='string'||!a.title.trim()||a.title.length>1000||typeof a.body!=='string'||a.body.length>200000)return ack('conflict');
   const d=getData();if(['notes','folders','tasks','trips'].some(k=>d[k].some(x=>x.id===c.note_id))||(d.trash||[]).some(t=>t.item.id===c.note_id))return ack('conflict');
   const now=new Date().toISOString();
   commitData(()=>{getData().notes.push({id:c.note_id,title:a.title,body:a.body,rich:markup(a.body),parent:null,created:now,modified:now});getData().received.push(marker)},{throwError:true,message:'Не удалось сохранить заметку ChatGPT'});
   return ack('applied');
  }
  if(c.kind!=='edit'||!['rename','append','replace_body'].includes(a.mode)||typeof a.value!=='string'||a.value.length>200000||typeof a.revision!=='string')return ack('conflict');
  const n=getData().notes.find(x=>x.id===c.note_id);
  if(!n)return ack('conflict');
  const before=stable(n),rev=await revision(n);
  if(blocked())return null;
  if(getData().notes.find(x=>x.id===c.note_id)!==n||stable(n)!==before||rev!==a.revision)return ack('conflict');
  if(a.mode==='replace_body'&&!canReplace(n)||a.mode==='rename'&&(!a.value.trim()||a.value.length>1000)||a.mode==='append'&&(n.body||'').length+a.value.length+1>200000)return ack('conflict');
  commitData(()=>{
   snapshotNote(n);
   if(a.mode==='rename')n.title=a.value;
   else if(a.mode==='replace_body'){n.body=a.value;n.rich=markup(a.value)}
   else {n.rich=(n.rich===undefined?markup(n.body||''):n.rich)+markup(a.value);n.body=richText(n.rich)}
   n.modified=new Date().toISOString();getData().received.push(marker);
  },{throwError:true,message:'Не удалось сохранить изменение ChatGPT'});
  return ack('applied');
 }
 async function sync(rpc){
  const link=getLink();if(!link)return 0;
  if(blocked()){say('Ожидаю закрытия редактора / безопасного состояния базы');return 0}
  let changed=0;
  try{
   const exchange=async(notes,ack)=>rpc('notes_chat_sync',{p_device:link.device,p_notes:notes,p_ack:ack});
   const r=await exchange(await snapshot(),[]);
   if(!Array.isArray(r?.pending))throw Error('Некорректный ответ моста');
   const ack=[];
   for(const c of r.pending){
    const wasApplied=getData().received.includes('chat:'+c?.id);
    const result=await apply(c);if(!result)break;
    ack.push(result);if(result.state==='applied'&&!wasApplied)changed++;
   }
   if(ack.length)await exchange(await snapshot(),ack);
   say('ChatGPT: '+changed+' изменений · '+ack.filter(a=>a.state==='conflict').length+' конфликтов · '+new Date().toLocaleTimeString('ru-RU'));
  }catch(e){say('ChatGPT: '+e.message)}
  return changed;
 }
 return Object.freeze({settings,connect,disconnect,sync,canReplace,stable,revision,apply});
})();
const chatBridgeConnect=NotesChatBridge.connect,chatBridgeDisconnect=NotesChatBridge.disconnect;
