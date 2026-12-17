// NOTES. — state
const {eventLabels,repeatLabels,dateKey,nextRepeatDate,tripIndexDetail,normalizedSearch,indexHaystack,matchingEvents,fuelStats,localTripDay,duration}=NotesCalc;
const $=s=>document.querySelector(s);
const NotesNav=(()=>{let page='home',folder=null,editing=null,quickDraft='';return Object.freeze({get page(){return page},set page(v){page=v},get folder(){return folder},set folder(v){folder=v},get editing(){return editing},set editing(v){editing=v},get quickDraft(){return quickDraft},set quickDraft(v){quickDraft=v}})})();const uid=()=>crypto.randomUUID?.()||Date.now()+'-'+Math.random();const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));function casinoFlash(kind){if(document.documentElement.dataset.theme!=='casino')return;const el=document.querySelector('.apphead');el.classList.remove('casinoSaved','casinoJackpot');void el.offsetWidth;el.classList.add(kind==='sync'?'casinoJackpot':'casinoSaved')}
// NOTES. — NotesLocal; private state and exported operations.
const NotesLocal=(()=>{
let db;const key='notes-v01';let persistedRaw=null,storageReadError=false;try{persistedRaw=localStorage.getItem(key);if(persistedRaw!==null)db=validateBackup(JSON.parse(persistedRaw))}catch(e){storageReadError=true;console.warn('Локальная база недоступна',e)};db=db||{notes:[],folders:[],tasks:[],trips:[],received:[]};
let saveFailed=storageReadError;function save(){try{const previous=persistedRaw;persistedRaw=NotesStorage.persist(localStorage,key,persistedRaw,db,storageReadError);saveFailed=false;if(previous!==persistedRaw){queueLocalSnapshot();try{queueCloudSave()}catch{}}document.querySelector('#saveError')?.remove();$('#status').textContent='Сохранено локально'}catch(e){saveFailed=true;$('#status').textContent='Ошибка сохранения: '+e.message;let b=document.querySelector('#saveError');if(!b){b=document.createElement('button');b.id='saveError';b.type='button';b.onclick=()=>save();document.body.append(b)}b.textContent='Не сохранено: '+e.message;return false}try{casinoFlash('save')}catch(e){console.warn(e)}return true}window.addEventListener('beforeunload',e=>{if(saveFailed){e.preventDefault();e.returnValue=''}});
function storageCurrent(){try{return NotesStorage.isCurrent(localStorage,key,persistedRaw,storageReadError)}catch{return false}}
function commitData(fn,{quiet=false,throwError=false,skipUnchanged=false,message='Не удалось сохранить'}={}){const result=NotesStorage.transact({get:()=>db,set:value=>{db=value},save},fn,{skipUnchanged,message});if(result.ok)return true;if(throwError)throw result.error;if(!quiet||!result.saveFailed)alert(result.error?.message||String(result.error));return false}
function hasStorageReadError(){return storageReadError}
function setStorageReadError(on){storageReadError=!!on}
function hasSaveFailed(){return saveFailed}
function getStorageRevision(){return persistedRaw}
function getData(){return db}
function replaceData(value){db=value}
return Object.freeze({save,storageCurrent,commitData,hasStorageReadError,setStorageReadError,hasSaveFailed,getStorageRevision,getData,replaceData});
})();
const {save,storageCurrent,commitData,hasStorageReadError,setStorageReadError,hasSaveFailed,getStorageRevision,getData,replaceData}=NotesLocal;

// NOTES. — NotesOperation; private state and exported operations.
const NotesOperation=(()=>{
let busy=false;
function isBusy(){return busy}
function beginOperation(){if(busy)return false;busy=true;return true}
function endOperation(){busy=false}

return Object.freeze({isBusy,beginOperation,endOperation});
})();
const {isBusy,beginOperation,endOperation}=NotesOperation;

function go(p){if(!leaveNoteOK())return;document.querySelector('main').scrollTop=0;clearBulk();resetTripState();resetFileQuery();NotesNav.page=p;NotesNav.editing=null;NotesNav.folder=null;render()};function addTask(){const field=$('#quick');let t=field?.value.trim();if(!t)return;if(!commitData(()=>getData().tasks.unshift({id:uid(),text:t,date:new Date().toISOString(),done:false})))return;field.value='';NotesNav.quickDraft='';render()}function toggleTask(id){const t=getData().tasks.find(x=>x.id===id);if(!t)return;commitData(()=>changeTaskState(t));render()}function toggle(i){const t=getData().tasks[i];if(t)toggleTask(t.id)}
