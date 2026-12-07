// NOTES. — synchronous persistence and rollback; no DOM dependencies.
const NotesStorage=(()=>{
function isCurrent(storage,key,expected,blocked=false){try{return !blocked&&storage.getItem(key)===expected}catch{return false}}
function persist(storage,key,expected,data,blocked=false){
 if(blocked)throw Error('Исходная база не прочитана. Не перезаписываю её');
 if(storage.getItem(key)!==expected)throw Error('База изменена в другой вкладке. Экспортируй текущие данные и перезапусти приложение');
 const raw=JSON.stringify(data);
 if(raw!==expected)storage.setItem(key,raw);
 return raw;
}
function transact(access,mutate,{skipUnchanged=false,message='Не удалось сохранить'}={}){
 const snapshot=JSON.stringify(access.get());
 try{
  const value=mutate();
  if(value&&typeof value.then==='function')throw Error('Транзакция должна быть синхронной');
  if(skipUnchanged&&JSON.stringify(access.get())===snapshot)return {ok:true,changed:false};
  if(!access.save()){access.set(JSON.parse(snapshot));return {ok:false,saveFailed:true,error:Error(message)}}
  return {ok:true,changed:true};
 }catch(error){access.set(JSON.parse(snapshot));return {ok:false,saveFailed:false,error}}
}
return Object.freeze({isCurrent,persist,transact});
})();
