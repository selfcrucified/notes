'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html'),sw=read('sw.js'),paths=JSON.parse(sw.match(/const PATHS=(\[.*?\]),ASSETS/)[1]);
assert.equal(html.match(/notes-build" content="([^"]+)"/)[1],sw.match(/BUILD="([^"]+)"/)[1]);
for(const p of paths.filter(p=>/\.(js|css)$/.test(p))){assert.ok(html.includes('"'+p+'"'),p);assert.ok(fs.existsSync(path.join(root,p)),p)}
assert.ok(paths.includes('vendor/leaflet-1.9.4/leaflet.js'));assert.ok(paths.includes('vendor/leaflet-1.9.4/leaflet.css'));
assert.match(read('vendor/leaflet-1.9.4/leaflet.js'),/Leaflet 1\.9\.4/);
assert.match(read('styles/trip-map-v2.css'),/#tripMapCanvas\{height:/);
console.log('PASS matching build and local precached map resources');
const nodes=new Map(),node=(id)=>{const a={id,value:'',textContent:'',disabled:false,open:false,isConnected:true,addEventListener(){},setAttribute(k){if(k==='open')this.open=true},removeAttribute(k){if(k==='open')this.open=false},classList:{add(){},remove(){},contains(){return false}},showModal(){this.open=true},close(){this.open=false}};nodes.set('#'+id,a);return a};
for(const id of ['tf','tt','tfromLat','tfromLon','ttoLat','ttoLon','tripDistanceKm','tripRouteDuration','tripDistanceSummary'])node(id);
let click,removed=0,mode='ok',pending,reverseCalls=0,routeCalls=0;
const ctx=vm.createContext({console,URL,AbortController,location:{href:'https://example.test/notes/index.html'},Date:{now:()=>Date.now()+reverseCalls*2000},document:{querySelector:s=>nodes.get(s),activeElement:{blur(){}},createElement(){const d=node('tripMapDialog');for(const id of ['tripMapTitle','tripMapCoords','tripMapRoute','tripMapApply','tripMapCanvas'])node(id);return d},body:{append(){}}},navigator:{},requestAnimationFrame:fn=>fn(),setTimeout:(fn,ms)=>{if(ms<1200)fn();return 1},clearTimeout(){},fetch:async(url,opts)=>{
  if(url==='app/geocoder-config.json')return{ok:true,json:async()=>({reverse:'https://nominatim.openstreetmap.org/reverse'})};
  if(url.startsWith('https://nominatim.openstreetmap.org/')){
    reverseCalls++;const u=new URL(url);assert.equal(u.searchParams.get('accept-language'),'ru,en');assert.equal(u.searchParams.get('zoom'),'18');
    if(mode==='fail')throw Error('offline');
    if(mode==='hold')return new Promise(resolve=>{pending=resolve});
    if(mode==='no-street')return {ok:true,json:async()=>({display_name:'Остановка, посёлок Тестовый, Россия',address:{village:'Тестовый',country:'Россия'}})};
    return{ok:true,json:async()=>({address:{road:'Тестовая улица',house_number:u.searchParams.get('lat')==='59.94000'?'12':'34',city:'Тестоград',state:'Тестоград',country:'Россия'}})};
  }
  routeCalls++;return{ok:true,json:async()=>({routes:[{distance:4200,duration:600}]})};
},L:{map(){return{setView(){return this},on(n,fn){click=fn},invalidateSize(){},remove(){removed++}}},tileLayer(){return{on(){return this},addTo(){return this}}},circleMarker(){return{addTo(){return this},setLatLng(){}}},geoJSON(){return{addTo(){}}}}});
ctx.window=ctx;
vm.runInContext(read('app/modules/trip-map-v3.js'),ctx);
const get=id=>nodes.get('#'+id),flush=()=>new Promise(r=>setImmediate(r));
async function choose(field,lat,lng){ctx.openTripMap(field);click({latlng:{lat,lng}});await ctx.applyTripMapPoint();await flush()}
(async()=>{
ctx.openTripMap('from');click({latlng:{lat:59.94,lng:30.3}});assert.equal(reverseCalls,0);await ctx.applyTripMapPoint();
assert.equal(get('tf').value,'Тестовая улица, 12, Тестоград, Россия');assert.equal(get('tfromLat').value,59.94);assert.equal(get('tripMapDialog').open,false);
await choose('to',60,30.4);assert.equal(get('tt').value,'Тестовая улица, 34, Тестоград, Россия');assert.equal(get('tripDistanceKm').value,'4.20');assert.equal(routeCalls,1);console.log('PASS selected start and finish resolve Russian street, house, city; coordinates and routing preserved');
await choose('from',59.94,30.3);assert.equal(reverseCalls,2);console.log('PASS repeated point uses cached address');
mode='fail';await choose('to',60.1,30.5);assert.match(get('tt').value,/Точка на карте/);assert.equal(get('ttoLat').value,60.1);console.log('PASS unavailable geocoder preserves coordinates');
mode='no-street';await choose('to',60.11,30.51);assert.equal(get('tt').value,'Остановка, посёлок Тестовый, Россия');console.log('PASS incomplete OSM data uses available label without inventing a house number');
mode='hold';ctx.openTripMap('to');click({latlng:{lat:60.2,lng:30.6}});const request=ctx.applyTripMapPoint();await flush();assert.ok(pending);ctx.closeTripMap();pending({ok:true,json:async()=>({address:{road:'Устаревшая улица',house_number:'1'}})});await request;assert.equal(get('tt').value,'Остановка, посёлок Тестовый, Россия');assert.equal(get('ttoLat').value,60.11);console.log('PASS cancelled geocoder cannot overwrite existing address');
})().catch(e=>{console.error(e);process.exitCode=1});
