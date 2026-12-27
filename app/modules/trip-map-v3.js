// NOTES. — local Leaflet map picker for manual trips.
(()=>{'use strict';
const $=s=>document.querySelector(s);
let map=null,markers={},activeField='from',selected=null,session=0,request=null,revision=0,lastRoute=null,geoRequest=null,lastGeoStart=0,geoEpoch=0;
const geoCache=new Map();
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
function resetMap(){session++;geoEpoch++;geoRequest?.abort();geoRequest=null;if(map){map.remove();map=null}markers={};selected=null}
function ensureDialog(){
  let d=$('#tripMapDialog');if(d)return d;
  d=document.createElement('dialog');d.id='tripMapDialog';d.className='tripMapDialog';d.setAttribute('aria-labelledby','tripMapTitle');
  d.innerHTML='<div class="tripMapHead"><b id="tripMapTitle">Выбор точки</b><button type="button" class="iconBtn" onclick="closeTripMap()" aria-label="Закрыть">×</button></div><div class="tripMapActions"><button type="button" onclick="tripMapLocate()">Моё местоположение</button><span id="tripMapCoords" class="muted" role="status">Нажми на карту, чтобы поставить точку</span></div><div id="tripMapCanvas"></div><div id="tripMapRoute" class="muted" role="status"></div><div class="dialogActions"><button type="button" onclick="closeTripMap()">Отмена</button><button type="button" id="tripMapApply" class="primary" onclick="applyTripMapPoint()" disabled>Выбрать точку</button></div><div class="tripMapAttribution">Карта © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Адрес по координатам: <a href="https://nominatim.org/" target="_blank" rel="noopener">Nominatim</a> · Маршрут: OSRM</div>';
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
function setPoint(field,p,resolved){
  const k=prefix(field),lat=$('#'+k+'Lat'),lon=$('#'+k+'Lon'),input=address(field);
  if(!lat||!lon||!input)return false;
  const old=pointFrom(field);
  if(resolved)input.value=resolved;
  else if(!input.value.trim()||(old&&(old.lat!==p.lat||old.lon!==p.lon))||input.value.startsWith('Точка на карте ('))input.value='Точка на карте ('+pointText(p)+')';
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
  geoEpoch++;geoRequest?.abort();geoRequest=null;
  selected=p;marker('pick',p);status(pointText(p));$('#tripMapApply').disabled=false;
}
// Reverse geocoding runs only after a user confirms a point. Provider config
// is fetched independently of the app shell so it can be changed without a PWA release.
function formatAddress(data){
  const a=data?.address||{};
  const street=a.road||a.pedestrian||a.residential||a.living_street||a.square||a.footway||a.cycleway||a.path||a.highway;
  const place=a.city||a.town||a.village||a.hamlet||a.municipality;
  const part=street?[street,a.house_number].filter(Boolean).join(', '):'';
  const result=[part,place,a.state,a.country].filter(Boolean).reduce((out,v)=>{if(!out.some(x=>x.toLocaleLowerCase()===String(v).toLocaleLowerCase()))out.push(String(v));return out},[]);
  // If only broad regional data is returned, retain the provider's more detailed label.
  return (part?result.join(', '):String(data?.display_name||result.join(', '))).trim();
}
async function resolveAddress(p,controller){
  const key=pointText(p);
  if(geoCache.has(key))return geoCache.get(key);
  const wait=Math.max(0,1100-(Date.now()-lastGeoStart));
  if(wait)await new Promise(r=>setTimeout(r,wait));
  if(controller.signal.aborted)throw Error('Cancelled');
  const config=await fetch('app/geocoder-config.json',{signal:controller.signal,cache:'no-store'});
  if(!config.ok)throw Error('Geocoder configuration unavailable');
  const cfg=await config.json();
  if(controller.signal.aborted)throw Error('Cancelled');
  if(!cfg.reverse)throw Error('Geocoding disabled');
  const url=new URL(cfg.reverse);
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid geocoder');
  for(const [k,v] of Object.entries({format:'jsonv2',lat:p.lat.toFixed(5),lon:p.lon.toFixed(5),zoom:18,addressdetails:1,'accept-language':'ru,en'}))url.searchParams.set(k,String(v));
  lastGeoStart=Date.now();
  const response=await fetch(url.href,{signal:controller.signal,headers:{Accept:'application/json'},referrer:new URL('index.html',location.href).href,referrerPolicy:'no-referrer-when-downgrade'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const data=await response.json();
  if(data.error)throw Error('Address not found');
  const label=formatAddress(data);
  if(!label)throw Error('Address not found');
  geoCache.set(key,label);
  if(geoCache.size>100)geoCache.delete(geoCache.keys().next().value);
  return label;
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
window.applyTripMapPoint=async function(){
  if(!selected||geoRequest)return;
  const point=selected,field=activeField,seq=session,epoch=++geoEpoch,input=address(field);
  const controller=new AbortController();geoRequest=controller;
  $('#tripMapApply').disabled=true;status('Определяю адрес…');
  const timer=setTimeout(()=>controller.abort(),6500);
  let label='';
  try{label=await resolveAddress(point,controller)}catch{}
  finally{clearTimeout(timer);if(geoRequest===controller)geoRequest=null}
  if(seq!==session||epoch!==geoEpoch||selected!==point||address(field)!==input||!$('#tripMapDialog')?.open)return;
  if(!setPoint(field,point,label)){window.closeTripMap();return}
  window.closeTripMap();
  route();
  if(!label){
    const summary=$('#tripDistanceSummary');
    if(summary&&!summary.textContent)summary.textContent='Адрес не найден. Точка сохранена по координатам.';
  }
};
})();
