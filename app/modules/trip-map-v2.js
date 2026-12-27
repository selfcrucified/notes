// NOTES. — local Leaflet map picker for manual trips.
(()=>{'use strict';
const $=s=>document.querySelector(s);
let map=null,markers={},activeField='from',selected=null,session=0,request=null,revision=0,lastRoute=null;
const prefix=field=>field==='from'?'tfrom':'tto';
const address=field=>$(field==='from'?'#tf':'#tt');
const pointText=p=>p.lat.toFixed(5)+', '+p.lon.toFixed(5);
function pointFrom(field){
  const k=prefix(field),a=$('#'+k+'Lat')?.value,b=$('#'+k+'Lon')?.value;
  if(a==null||b==null||a===''||b==='')return null;
  const lat=Number(a),lon=Number(b);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?{lat,lon}:null;
}
function status(text){$('#tripMapCoords').textContent=text}
function message(text){const e=$('#tripMapRoute');if(e)e.textContent=text}
function resetMap(){session++;if(map){map.remove();map=null}markers={};selected=null}
function ensureDialog(){
  let d=$('#tripMapDialog');if(d)return d;
  d=document.createElement('dialog');d.id='tripMapDialog';d.className='tripMapDialog';d.setAttribute('aria-labelledby','tripMapTitle');
  d.innerHTML='<div class="tripMapHead"><b id="tripMapTitle">Выбор точки</b><button type="button" class="iconBtn" onclick="closeTripMap()" aria-label="Закрыть">×</button></div><div class="tripMapActions"><button type="button" onclick="tripMapLocate()">Моё местоположение</button><span id="tripMapCoords" class="muted" role="status">Нажми на карту, чтобы поставить точку</span></div><div id="tripMapCanvas"></div><div id="tripMapRoute" class="muted" role="status"></div><div class="dialogActions"><button type="button" onclick="closeTripMap()">Отмена</button><button type="button" id="tripMapApply" class="primary" onclick="applyTripMapPoint()" disabled>Выбрать точку</button></div><div class="tripMapAttribution">Карта © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Маршрут: OSRM</div>';
  document.body.append(d);
  d.addEventListener('cancel',e=>{e.preventDefault();window.closeTripMap()});
  return d;
}
function clearDistance(){
  lastRoute=null;revision++;request?.abort();request=null;
  for(const id of ['#tripDistanceKm','#tripRouteDuration']){const el=$(id);if(el)el.value=''}
  const summary=$('#tripDistanceSummary');if(summary)summary.textContent='';
}
window.tripMapAddressChanged=function(field){
  const k=prefix(field);for(const suffix of ['Lat','Lon']){const el=$('#'+k+suffix);if(el)el.value=''}
  clearDistance();
};
function setPoint(field,p){
  const k=prefix(field),lat=$('#'+k+'Lat'),lon=$('#'+k+'Lon'),input=address(field);
  if(!lat||!lon||!input)return false;
  const old=pointFrom(field);
  if(!input.value.trim()||old||input.value.startsWith('Точка на карте ('))input.value='Точка на карте ('+pointText(p)+')';
  lat.value=p.lat;lon.value=p.lon;
  return true;
}
function marker(key,p){
  if(!map)return;
  const xy=[p.lat,p.lon];
  if(markers[key])markers[key].setLatLng(xy);
  else markers[key]=L.circleMarker(xy,{radius:key==='pick'?9:7,color:'#fff',weight:2,fillColor:key==='from'?'#377bc4':key==='to'?'#b54650':'#d34b56',fillOpacity:1,interactive:false}).addTo(map);
}
function pick(p){
  selected=p;marker('pick',p);status(pointText(p));$('#tripMapApply').disabled=false;
}
const routeKey=(a,b)=>a&&b?[a.lat,a.lon,b.lat,b.lon].join(','):'';
function showRoute(a,b){if(map&&lastRoute?.key===routeKey(a,b)&&lastRoute.geometry){L.geoJSON(lastRoute.geometry,{interactive:false,style:{color:'#d34b56',weight:4,opacity:.85}}).addTo(map)}}
async function route(){
  clearDistance();
  const a=pointFrom('from'),b=pointFrom('to'),dist=$('#tripDistanceKm'),dur=$('#tripRouteDuration'),summary=$('#tripDistanceSummary');
  if(!a||!b||!dist||!dur||!summary)return;
  const seq=revision,controller=new AbortController();request=controller;
  const current=()=>seq===revision&&$('#tripDistanceKm')===dist&&dist.isConnected;
  summary.textContent='Рассчитываю дорожный маршрут…';
  const timer=setTimeout(()=>controller.abort(),12000);
  try{
    const u='https://router.project-osrm.org/route/v1/driving/'+a.lon+','+a.lat+';'+b.lon+','+b.lat+'?overview=full&geometries=geojson';
    const r=await fetch(u,{signal:controller.signal,headers:{Accept:'application/json'}});
    if(!r.ok)throw Error('HTTP '+r.status);
    const x=(await r.json()).routes?.[0];
    if(!x||!Number.isFinite(x.distance)||!Number.isFinite(x.duration))throw Error('Маршрут не найден');
    if(!current())return;
    lastRoute={key:routeKey(a,b),geometry:x.geometry};
    if(map)showRoute(a,b);
    dist.value=(x.distance/1000).toFixed(2);dur.value=Math.round(x.duration);
    summary.textContent='Маршрут: '+(x.distance/1000).toFixed(1)+' км · около '+Math.round(x.duration/60)+' мин';
  }catch(e){if(current())summary.textContent='Маршрут недоступен. Точки можно сохранить без расстояния.'}
  finally{clearTimeout(timer);if(request===controller)request=null}
}
window.openTripMap=function(field){
  if(!address(field))return;
  const d=ensureDialog();if(d.open)return;
  resetMap();const seq=session;activeField=field==='to'?'to':'from';
  $('#tripMapTitle').textContent=activeField==='from'?'Точка старта':'Точка финиша';
  $('#tripMapApply').disabled=true;status('Нажми на карту, чтобы поставить точку');message('Загружаю карту…');
  document.activeElement?.blur();
  try{d.showModal()}catch{d.setAttribute('open','');d.classList.add('tripMapFallback')}
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(seq!==session||!d.open)return;
    try{
      if(!window.L)throw Error('Библиотека карты недоступна');
      const existing=pointFrom(activeField),other=pointFrom(activeField==='from'?'to':'from'),center=existing||other||{lat:59.94,lon:30.315};
      map=L.map('tripMapCanvas',{zoomControl:true}).setView([center.lat,center.lon],existing||other?14:11);
      let tileLoaded=false;
      const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'});
      tiles.on('tileload',()=>{if(seq===session&&!tileLoaded){tileLoaded=true;message('')}});
      tiles.on('tileerror',()=>{if(seq===session&&!tileLoaded)message('Подложка карты недоступна. Проверь интернет или введи адрес вручную.')});
      tiles.addTo(map);
      setTimeout(()=>{if(seq===session&&!tileLoaded)message('Подложка ещё не загрузилась. Проверь интернет.')},12000);
      for(const k of ['from','to']){const p=pointFrom(k);if(p)marker(k,p)}
      showRoute(pointFrom('from'),pointFrom('to'));
      if(existing)pick(existing);
      map.on('click',e=>pick({lat:e.latlng.lat,lon:e.latlng.lng}));
      map.invalidateSize();
      setTimeout(()=>{if(seq===session)map?.invalidateSize()},250);
    }catch(e){message('Не удалось открыть карту. Укажи адрес вручную.');console.warn('NOTES trip map:',e)}
  }));
};
window.tripMapLocate=function(){
  if(!map||!navigator.geolocation){status('Геолокация недоступна');return}
  const seq=session;status('Определяю местоположение…');
  navigator.geolocation.getCurrentPosition(p=>{
    if(seq!==session||!map)return;
    const point={lat:p.coords.latitude,lon:p.coords.longitude};map.setView([point.lat,point.lon],16);pick(point);
  },()=>{if(seq===session)status('Не удалось определить местоположение')},{enableHighAccuracy:true,timeout:12000,maximumAge:60000});
};
window.closeTripMap=function(){
  const d=$('#tripMapDialog');if(!d?.open)return;
  resetMap();
  if(d.classList.contains('tripMapFallback')){d.removeAttribute('open');d.classList.remove('tripMapFallback')}else d.close();
};
window.applyTripMapPoint=function(){
  if(!selected||!setPoint(activeField,selected))return;
  window.closeTripMap();route();
};
})();
