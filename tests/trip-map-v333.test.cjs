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
let click,removed=0,mode='ok',pending;
const ctx=vm.createContext({console,AbortController,document:{querySelector:s=>nodes.get(s),activeElement:{blur(){}},createElement(){const d=node('tripMapDialog');for(const id of ['tripMapTitle','tripMapCoords','tripMapRoute','tripMapApply','tripMapCanvas'])node(id);return d},body:{append(){}}},navigator:{},requestAnimationFrame:fn=>fn(),setTimeout:()=>1,clearTimeout(){},fetch:async()=>{if(mode==='fail')throw Error('offline');if(mode==='hold')return new Promise(resolve=>{pending=resolve});return {ok:true,json:async()=>({routes:[{distance:4200,duration:600}]})}},L:{map(){return{setView(){return this},on(n,fn){click=fn},invalidateSize(){},remove(){removed++}}},tileLayer(){return{on(){return this},addTo(){return this}}},circleMarker(){return{addTo(){return this},setLatLng(){}}},geoJSON(){return{addTo(){}}}}});
ctx.window=ctx;
vm.runInContext(read('app/modules/trip-map-v2.js'),ctx);
const get=id=>nodes.get('#'+id),flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
ctx.openTripMap('from');assert.equal(get('tripMapDialog').open,true);assert.equal(get('tripMapApply').disabled,true);
click({latlng:{lat:59.94,lng:30.3}});ctx.applyTripMapPoint();assert.equal(get('tripMapDialog').open,false);assert.equal(get('tfromLat').value,59.94);assert.match(get('tf').value,/Точка на карте/);
ctx.openTripMap('to');click({latlng:{lat:60.0,lng:30.4}});ctx.applyTripMapPoint();await flush();
assert.equal(get('ttoLat').value,60);assert.equal(get('tripDistanceKm').value,'4.20');assert.equal(removed,2);console.log('PASS select both points, close dialog, calculate road distance');
ctx.openTripMap('from');ctx.closeTripMap();assert.equal(get('tfromLat').value,59.94);
mode='fail';ctx.openTripMap('to');click({latlng:{lat:60.1,lng:30.5}});ctx.applyTripMapPoint();await flush();assert.equal(get('ttoLat').value,60.1);assert.equal(get('tripDistanceKm').value,'');assert.match(get('tripDistanceSummary').textContent,/недоступен/);
console.log('PASS reopen, cancel and preserve points if routing fails');
mode='hold';ctx.openTripMap('to');click({latlng:{lat:60.2,lng:30.6}});ctx.applyTripMapPoint();ctx.tripMapAddressChanged('to');pending({ok:true,json:async()=>({routes:[{distance:9999,duration:99}]})});await flush();assert.equal(get('tripDistanceKm').value,'');assert.equal(get('ttoLat').value,'');console.log('PASS stale route cannot overwrite manually changed address');
})().catch(e=>{console.error(e);process.exitCode=1});
