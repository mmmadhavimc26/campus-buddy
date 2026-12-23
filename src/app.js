import {locations as demoLocations, paths as demoPaths, layoutVersion} from './data.js';
import {renderCampusMap} from './campus-map.js';
import {eligiblePaths, findRoute, routeTurns, validateGraph} from './graph.js';
import {distancePresentation,estimateWalkingMinutes} from './distance.js';
import {createAccountClient} from './account.js';
import {mountAccountUI} from './account-ui.js';
import {locationChanges} from './location-editor.js';
import {mountFeedbackInbox} from './feedback-inbox.js';
import {mountTools} from './tools.js';
import {mountGateQr} from './gate-qr.js';
import {mountLocationRequests} from './location-requests.js';
import {mountPathStatus} from './path-status.js';
import {mountRouteMeasurements,routeMeasurementReference} from './route-measurements.js';
import {mountPublishLocation} from './publish-location.js';
import {mountWalking} from './walking.js';
import {mountGoogleDirections} from './google-directions.js';
import {mountSignup} from './signup.js';
import {mountGoogleLogin} from './google-login.js';
const $=id=>document.getElementById(id);
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{toast('Browser storage is unavailable. Changes last for this visit.');return false;}}
let locations=demoLocations, paths=demoPaths, category='All places', selected=null, savedOnly=false, route=[], favorites=read('vjti-favorites',[]), recent=read('vjti-recent',[]);
if(!Array.isArray(favorites)) favorites=[]; if(!Array.isArray(recent)) recent=[];
const config=window.CAMPUS_CONFIG??{}, cloud=Boolean(config.supabaseUrl&&config.supabaseKey);
let toastTimer,cloudReady=false,accountId=null;
let publishing;
const account=createAccountClient(config,{onChange:renderAccount});
function personalKey(name){return `vjti-${name}:${account.state().user?.id??'guest'}`;}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3500);}
async function api(table,options={}){
  const access=await account.token();
  const response=await fetch(`${config.supabaseUrl}/rest/v1/${table}`,{...options,headers:{apikey:config.supabaseKey,'Content-Type':'application/json',...(access?{Authorization:`Bearer ${access}`} : {}),...options.headers},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error(`Database request failed (${response.status}).`);
  const body=await response.text();
  return body?JSON.parse(body):null;
}
function rpc(name, payload) { return api(`rpc/${name}`, {method: 'POST', body: JSON.stringify(payload)}); }
function usablePaths() {
  return eligiblePaths(paths, $('step-free-only').checked);
}
const byId=id=>locations.find(n=>n.id===id);
function renderDirectory(){
  const filtered=matchedPlaces();
  $('location-count').textContent=`${filtered.length} ${filtered.length===1?'place':'places'}`;
  $('directory').innerHTML=filtered.length?filtered.map(n=>`<button class="location ${selected===n.id?'selected':''}" data-location="${esc(n.id)}"><span><span class="location-name">${esc(n.name)}</span><span class="location-category">${esc(n.category)}</span></span><span class="location-arrow">${favorites.includes(n.id)?'Saved':''}</span></button>`).join(''):'<p class="empty">No places found. Try another search or filter.</p>';
  $('list-title').textContent=savedOnly?'Saved places':'Places';
  $('saved-toggle').textContent=savedOnly?'Show all':'Saved places';
  $('recent').innerHTML=recent.filter(id=>byId(id)).length?`Recent<br>${recent.filter(id=>byId(id)).slice(0,3).map(id=>`<button data-location="${esc(id)}">${esc(byId(id).name)}</button>`).join('')}`:'';
}
function renderCategories(){
  $('categories').innerHTML=['All places',...new Set(visiblePlaces().map(n=>n.category))].map(c=>`<button class="chip ${c===category?'active':''}" aria-pressed="${c===category}" data-category="${esc(c)}">${esc(c)}</button>`).join('');
}
function initializeLocations(){
  validateGraph(locations,paths);
  if (!visiblePlaces().some(n=>n.category===category)) category='All places';
  renderCategories();
  renderDirectory();
  if (activeTrip) refreshRoute();
  else renderMap();
  const reportTarget=$('feedback-location').value;
  const previousStart=$('start').value,previousEnd=$('destination').value;
  const options=visiblePlaces().map(n=>`<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('');
  $('start').innerHTML=options;$('destination').innerHTML=options;$('feedback-location').innerHTML='<option value="">General campus feedback</option>'+options;
  if(reportTarget && byId(reportTarget)) $('feedback-location').value=reportTarget;
  $('start').value=byId(previousStart)?previousStart:(byId('gate')?'gate':visiblePlaces()[0].id);
  $('destination').value=byId(previousEnd)?previousEnd:(byId('library')?'library':visiblePlaces().at(-1).id);
  walking.refresh();
}
let view={x:0,y:0,w:1000,h:760};
function applyView(){$('campus-map').setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);}
function zoom(factor){const w=Math.max(350,Math.min(1200,view.w*factor));const h=w*.76;view={x:view.x+(view.w-w)/2,y:view.y+(view.h-h)/2,w,h};applyView();}
function visiblePlaces(){return locations.filter(n=>n.kind!=='junction');}
function matchedPlaces(){const query=$('search').value.trim().toLowerCase();return visiblePlaces().filter(n=>(category==='All places'||n.category===category)&&(!savedOnly||favorites.includes(n.id))&&[n.name,n.category,...n.aliases].some(s=>s.toLowerCase().includes(query)));}
function renderMap(turns=routeTurns(locations,usablePaths(),route)){
  $('campus-map').innerHTML=renderCampusMap({locations,paths,route,turns,stepFreeOnly:$('step-free-only').checked,selected,visibleIds:new Set(matchedPlaces().map(n=>n.id))});
  applyView();
}

function selectLocation(id){
  const n=byId(id);if(!n)return;selected=id;recent=[id,...recent.filter(x=>x!==id)].slice(0,5);save(personalKey('recent'),recent);renderDirectory();renderMap();
  renderDetails(n);
}
function renderDetails(n){
  const id=n.id;
  const openPaths = usablePaths();
  const nearby=locations.filter(x=>x.id!==id&&['Library','Food & facilities'].includes(x.category)).map(x=>({n:x,result:findRoute(locations,openPaths,id,x.id,'dijkstra')})).filter(x=>x.result.route.length).sort((a,b)=>a.result.distance-b.result.distance).slice(0,3);
  $('building-card').hidden=false;
  $('building-card').innerHTML=`<button class="close-card" id="close-card" aria-label="Close building details">×</button><span class="badge">${esc(n.category)} · Building ${esc(n.reference_no??n.building_id??'')}</span><h2>${esc(n.name)}</h2><p class="floor-info">${esc(n.floor??'')}${n.room?` · ${esc(n.room)}`:''}</p>${n.description&&!n.description.startsWith('Shown at marker')?`<p class="location-description">${esc(n.description)}</p>`:''}${n.opening_hours?`<p class="location-hours">Hours: ${esc(n.opening_hours)}</p>`:''}${visiblePlaces().filter(other=>other.id!==id&&other.building_id===n.building_id).length?`<div class="shared-building">Also in building ${esc(n.building_id)}${visiblePlaces().filter(other=>other.id!==id&&other.building_id===n.building_id).map(other=>`<button data-location="${esc(other.id)}">${esc(other.name)} <small>${esc(other.floor??'')}</small></button>`).join('')}</div>`:''}<div class="facilities">${n.facilities.map(f=>`<span>${esc(f)}</span>`).join('')}</div><div class="card-actions"><button id="favorite">${favorites.includes(id)?'Remove from saved':'Save place'}</button><button class="go" id="navigate">Directions</button></div><div class="walk-links" id="place-links" data-id="${esc(id)}"></div><div class="nearby">Nearby facilities (estimated)${nearby.map(({n,result})=>`<button data-location="${esc(n.id)}">${esc(n.name)} <span style="float:right">${result.distanceVerified?`${result.distance} m`:''}</span></button>`).join('')}</div>`;
  $('close-card').onclick=()=>{$('building-card').hidden=true;selected=null;renderMap();renderDirectory();};
  $('favorite').onclick=()=>{favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];save(personalKey('favorites'),favorites);selectLocation(id);};
  walking.links($('place-links'),id);
  $('navigate').onclick=()=>{
    $('destination').value=id;
    clearRoute();
    setTab('route');
    shortest();
    $('start').focus();
  };
}
function setTab(tab){const explore=tab==='explore';$('explore-panel').hidden=!explore;$('route-panel').hidden=explore;$('explore-tab').setAttribute('aria-selected',String(explore));$('route-tab').setAttribute('aria-selected',String(!explore));}
document.addEventListener('click',e=>{const location=e.target.closest('[data-location]');if(location)selectLocation(location.dataset.location);const chip=e.target.closest('[data-category]');if(chip){category=chip.dataset.category;renderCategories();renderDirectory();renderMap();}});
$('campus-map').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-location]')){e.preventDefault();selectLocation(e.target.dataset.location);}});
$('search').oninput=()=>{renderDirectory();renderMap();};
$('saved-toggle').onclick=()=>{savedOnly=!savedOnly;renderDirectory();renderMap();};
$('explore-tab').onclick=()=>setTab('explore');$('route-tab').onclick=()=>setTab('route');
$('swap').onclick=()=>{const value=$('start').value;$('start').value=$('destination').value;$('destination').value=value;clearRoute();};
function shortest(){
  $('route-method').value='dijkstra';
  $('route-method').onchange();
  $('route-form').requestSubmit();
}
$('shortest').onclick=shortest;
function clearRoute(){
  walking.cancel();
  walking.refresh();
  activeTrip=undefined;
  route=[];
  renderMap();
  $('route-result').innerHTML='';
}
$('start').onchange=$('destination').onchange=clearRoute;
let activeTrip;
function routeDistanceMarkup(result,metres=null) {
  if(metres!==null)result={
    distance:metres,distanceVerified:true,distanceMeasuredByTeam:true,minutes:estimateWalkingMinutes(metres)
  };
  if(!result.distanceVerified)return '<p class="route-notice">Distance not measured. Walking time unavailable.</p>';
  const display=distancePresentation(result);
  return `<div class="route-summary"><div><strong>${display.value}<small> ${display.unit}</small></strong><small>${display.label}</small></div><div><strong>${display.time}<small> min</small></strong><small>Walking time</small></div></div>`;
}

function showRoute(result, algorithm = 'bfs', name = '', refresh = false) {
  if (!refresh) {
    activeTrip = {start: $('start').value, destination: $('destination').value, algorithm, name};
    view={x:0,y:0,w:1000,h:760};
    $('building-card').hidden=true;
  }
  route=result.route;
  const turns=routeTurns(locations,usablePaths(),route);
  renderMap(turns);
  const clear='<button class="text-button" id="clear-route">Clear route</button>';
  const reference=route.length>1?routeMeasurementReference(locations,usablePaths(),route):null;
  let content;
  if (!route.length) {
    content=$('step-free-only').checked
      ? '<p class="empty">No connected route with verified step-free paths was found.</p>'
      : '<p class="empty">No connected route was found. Try another destination.</p>';
  } else if (route.length===1) {
    content='<p class="muted">The starting point and destination are the same.</p>';
  } else {

    const stops=route.filter(id=>byId(id).kind!=='junction').map(id=>`<li>${esc(byId(id).name)}</li>`).join('');
    const steps=turns.map(turn=>`<li>${turn.instruction}</li>`).join('');
    content=`<div id="route-distance">${routeDistanceMarkup(result,routeMeasurements.cachedMetres(reference))}</div>
      <button type="button" class="text-button" id="record-route-total" ${account.state().admin?'':'hidden'}>Record measured total</button>
      <ol class="route-steps" aria-label="Landmarks on the route">${stops}</ol>
      <section class="route-directions"><h3>Walking directions</h3>
        <p>Start at ${esc(byId(route[0]).name)}. Follow the blue path to ${esc(byId(route.at(-1)).name)}.</p>
        ${steps?`<p class="muted">Match the numbered turns to the campus drawing.</p><ol class="route-turns">${steps}</ol>`:''}
      </section>`;
  }
  $('route-result').innerHTML=(name&&route.length?`<p class="muted">${esc(name)} route</p>`:'')+content+clear;
  $('clear-route').onclick=clearRoute;
  if(reference){
    const title=byId(route[0]).name+' → '+byId(route.at(-1)).name;
    const distanceElement=$('route-distance');
    $('record-route-total').onclick=()=>routeMeasurements.open(reference,title);
    void routeMeasurements.lookup(reference).then(metres=>{
      if($('route-distance')===distanceElement)distanceElement.innerHTML=routeDistanceMarkup(result,metres);
    }).catch(()=>{ /* The route can still show its segment distances. */ });
  }
}
function refreshRoute() {
  if (!activeTrip) return;
  const {start, destination, algorithm, name} = activeTrip;
  if (!byId(start) || !byId(destination)) { activeTrip=undefined; route=[]; renderMap(); $('route-result').textContent='One of these locations is no longer available.'; return; }
  const weights = usablePaths();
  showRoute(findRoute(locations, weights, start, destination, algorithm), algorithm, name, true);
}
$('route-form').onsubmit = event => {
  event.preventDefault();
  const method=$('route-method').value || 'bfs';
  try { showRoute(findRoute(locations, usablePaths(), $('start').value, $('destination').value, method),method,method==='dijkstra'?'Dijkstra':method.toUpperCase()); }
  catch (error) { toast(error.message); }
};
$('route-method').onchange=()=>{
  const method=$('route-method').value || 'bfs';
  $('route-method-note').textContent=method==='dijkstra'
    ? 'Uses the stored path lengths. Paths that have not been measured still use map estimates.'
    : method==='dfs'?'Explores one branch at a time. The result may be longer.':'Finds a route with the fewest path connections.';
  if(activeTrip){activeTrip.algorithm=method;activeTrip.name=method==='dijkstra'?'Dijkstra':method.toUpperCase();refreshRoute();}
};
$('step-free-only').onchange = () => {
  refreshRoute();
  if(selected && !$('building-card').hidden) renderDetails(byId(selected));
};
$('zoom-in').onclick=()=>zoom(.8);$('zoom-out').onclick=()=>zoom(1.25);$('zoom-reset').onclick=()=>{view={x:0,y:0,w:1000,h:760};applyView();};
let drag=null;
$('map-viewport').addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('[data-location]')||!$('publish-map-hint').hidden)return;drag={x:e.clientX,y:e.clientY,view:{...view}};$('map-viewport').setPointerCapture(e.pointerId);});
$('map-viewport').addEventListener('pointermove',e=>{if(!drag)return;const rect=$('campus-map').getBoundingClientRect(),scale=Math.max(view.w/rect.width,view.h/rect.height);view.x=drag.view.x-(e.clientX-drag.x)*scale;view.y=drag.view.y-(e.clientY-drag.y)*scale;applyView();});
$('map-viewport').addEventListener('pointerup',()=>drag=null);$('map-viewport').addEventListener('pointercancel',()=>drag=null);
document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('feedback-dialog').open){e.preventDefault();setTab('explore');$('search').focus();}});
$('feedback-open').onclick=()=>{$('feedback-mode').textContent=cloud?'Your report will be sent to the administrator.':'Reports are saved on this device only.';$('feedback-result').textContent='';$('feedback-dialog').showModal();};
$('feedback-close').onclick=()=>$('feedback-dialog').close();
$('feedback-form').onsubmit=async e=>{e.preventDefault();if($('feedback-submit').disabled)return;const message=$('feedback-message').value.trim();if(message.length<10){$('feedback-result').textContent='Please enter at least 10 characters.';return;}const item={location_id:$('feedback-location').value||null,message};$('feedback-submit').disabled=true;try{if(cloud){await api('feedback',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(item)});$('feedback-result').textContent='Report sent.';}else{let items=read('vjti-feedback',[]);if(!Array.isArray(items))items=[];if(!save('vjti-feedback',[...items,{...item,created_at:new Date().toISOString()}]))throw new Error('Feedback could not be saved. Browser storage is unavailable.');$('feedback-result').textContent='Saved on this device. Not sent to an administrator.';}$('feedback-message').value='';}catch{$('feedback-result').textContent='Unable to save feedback. Please try again. Your message is still here.';}finally{$('feedback-submit').disabled=false;}};
$('about-open').onclick=()=>$('about-dialog').showModal();
$('about-close').onclick=()=>$('about-dialog').close();
function renderAccount(state){
  $('login-open').hidden=Boolean(state.user);$('logout').hidden=!state.user;
  $('admin-open').hidden=!state.admin&&!state.adminMfaRequired;
  $('admin-open').textContent=state.adminMfaRequired?'Verify administrator':'Manage locations';
  $('add-admin').hidden=!state.canManageAdmins;
  $('account-label').textContent=state.user?(state.demo?'Demo '+(state.admin?'admin':'student'):state.user.email):'';
  $('account-type').hidden=!state.user||state.demo||(!state.admin&&!state.accountType);
  $('account-type').textContent=state.admin?'Administrator':state.accountType==='student'?'Student':state.accountType==='visitor'?'Visitor':'';
  if(!state.admin&&!state.adminMfaRequired&&$('admin-mfa-dialog').open)$('admin-mfa-dialog').close();
  if(!state.admin&&$('suggestion-dialog').open && $('admin-dialog').open)$('suggestion-dialog').close();
  if(!state.canManageAdmins&&$('grant-admin-dialog').open)$('grant-admin-dialog').close();
  if(!state.admin&&$('admin-dialog').open)$('admin-dialog').close();
  if(!state.admin&&$('reports-dialog').open)$('reports-dialog').close();
  if(!state.admin&&$('requests-dialog').open)$('requests-dialog').close();
  if(!state.admin&&$('path-status-dialog').open)$('path-status-dialog').close();
  if(!state.admin&&$('route-measurement-dialog').open)$('route-measurement-dialog').close();
  const recordTotal=$('record-route-total');
  if(recordTotal)recordTotal.hidden=!state.admin;
  publishing?.accountChanged();
  if($('lost-dialog').open && (!state.user || accountId!==state.user.id || (!state.admin && $('lost-dialog').dataset.admin==='true'))) $('lost-dialog').close();
  const identity=state.user?.id??'guest';
  if(identity!==accountId){
    accountId=identity;
    favorites=read(personalKey('favorites'),identity==='guest'?read('vjti-favorites',[]):[]);
    recent=read(personalKey('recent'),identity==='guest'?read('vjti-recent',[]):[]);
    if(!Array.isArray(favorites))favorites=[];
    if(!Array.isArray(recent))recent=[];
    renderDirectory();
    renderMap();
    // Refresh the save button without adding the previous user's selection to history.
    if(selected && !$('building-card').hidden)renderDetails(byId(selected));
  }
}
let revision=0;
function mapUnavailable(){
  $('data-status').textContent=cloudReady ? 'Database unavailable. Showing the last loaded map.' : 'Database unavailable. Using local map data.';
  $('map-warning').hidden=false;
  $('map-warning').textContent=$('data-status').textContent+' Walkway closures may be out of date.';
}
async function reloadLocations(){
  const request=++revision;
  try {
    const [nodes,edges]=await Promise.all([api('locations?select=*'),api('paths?select=*')]);
    if(request!==revision)throw new Error('A newer map refresh started.');
    validateGraph(nodes,edges);
    if(nodes.some(n=>n.layout_version!==layoutVersion))throw new Error('Database layout is out of date.');
    locations=nodes;
    paths=edges;
    cloudReady=true;
    if(selected && !byId(selected)){
      selected=null;
      $('building-card').hidden=true;
    }
    initializeLocations();
    if(selected && !$('building-card').hidden)renderDetails(byId(selected));
    $('data-status').textContent='Connected to the campus database.';
    $('map-warning').hidden=true;
  } catch(error){
    if(request!==revision)throw error;
    mapUnavailable();
    throw error;
  }
}
async function saveLocation(id,changes,original){
  await account.requireAdmin();
  if(account.state().demo){
    const patches=read('vjti-demo-location-edits',{});patches[id]=changes;
    if(!save('vjti-demo-location-edits',patches))throw new Error('Browser storage is unavailable. Changes were not saved.');
    return {...original,...changes};
  }
  if(!cloudReady)throw new Error('The campus database is unavailable. Nothing was saved.');
  if(!original.updated_at)throw new Error('Missing edit timestamp. Check the database schema before saving.');
  const version='&updated_at=eq.'+encodeURIComponent(original.updated_at);
  const rows=await api('locations?id=eq.'+encodeURIComponent(id)+version,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(changes)});
  if(!Array.isArray(rows)||rows.length!==1)throw new Error('This location changed or access was denied. Close and reopen the editor to load the latest details.');
  return rows[0];
}
const accountUI=mountAccountUI({account,refreshLocations:reloadLocations,getLocations:()=>locations,saveLocation,notify:toast,onSaved:async updated=>{
  revision++;
  locations=locations.map(n=>n.id===updated.id?updated:n);category='All places';initializeLocations();
  if(selected===updated.id && !$('building-card').hidden)renderDetails(updated);
}});
mountSignup({account});
const googleLogin=mountGoogleLogin({account,notify:toast});
if(!cloud){
  const patches=read('vjti-demo-location-edits',{});
  const published = Object.values(read('vjti-demo-published-locations', {}));
  const pathStatus = read('vjti-demo-path-status', {});
  locations=[...demoLocations,...published.map(row=>row.location)].map(n=>{try{const patch=patches[n.id];if(!patch)return n;return {...n,...locationChanges({...patch,facilities:Array.isArray(patch.facilities)?patch.facilities.join('\n'):'',aliases:Array.isArray(patch.aliases)?patch.aliases.join('\n'):''})};}catch{return n;}});
  paths = [...demoPaths, ...published.map(row => row.path)].map(edge => ({...edge, ...pathStatus[`${edge.from}|${edge.to}`]}));
}
mountFeedbackInbox({account,api,cloud,read,save,byId});
mountTools({account,api,cloud,read,save,selectLocation,setTab,
  graph:()=>({locations,paths,route,allowed:usablePaths()})});
mountGateQr({getGate:()=>byId('gate')});
const walking=mountWalking({byId,shortest,preview:mountGoogleDirections(config)});
publishing = mountPublishLocation({account, rpc, cloud, read, save, getGraph: () => ({locations, paths}), show2D: renderMap, onPublished: async published => {
  category='All places';savedOnly=false;$('search').value='';setTab('explore');
  if (cloud) {
    try { await reloadLocations(); }
    catch { toast('Published. Refresh the map to load the new place.'); return; }
  }
  else {
    locations = [...locations.filter(place => place.id !== published.location.id), published.location];
    paths = [...paths.filter(edge => edge.to !== published.location.id), published.path];
    initializeLocations();
  }
  const place=byId(cloud?published:published.location.id);
  if(!place)toast('Published. Refresh the map to load the new place.');
  if(place){selectLocation(place.id);toast(`Published ${place.name}. Search for this name in the directory.`);}
}});
mountLocationRequests({account, api, cloud, read, save, getGraph: () => ({locations, paths}), onPublish: publishing.open});
const routeMeasurements=mountRouteMeasurements({account,api,cloud,read,save,onSaved:refreshRoute});
mountPathStatus({account, api, cloud, read, save, getGraph: () => ({locations, paths}), onSaved: (edge, patch) => {
  paths = paths.map(candidate => candidate.from===edge.from && candidate.to===edge.to ? {...candidate, ...patch} : candidate);
  revision++;
  if(activeTrip)refreshRoute();
  else renderMap();
  if(selected && !$('building-card').hidden)renderDetails(byId(selected));
}});
initializeLocations();renderAccount(account.state());
const linkedStart = new URLSearchParams(window.location?.search ?? '').get('from');
if (linkedStart && visiblePlaces().some(place => place.id === linkedStart)) {
  $('start').value = linkedStart;
  setTab('route');
}
if(await googleLogin.completeReturn())accountUI.promptForAdminMfa();
else await account.restore();
if(cloud){
  $('data-status').textContent='Connecting to the database…';
  const refresh=()=> {
    if(!document.hidden && !$('admin-dialog').open && !$('route-measurement-dialog').open) return reloadLocations().catch(()=>{ /* map warning already visible */ });
  };
  await reloadLocations().catch(()=>toast($('data-status').textContent));
  setInterval(refresh,10000);window.addEventListener('focus',refresh);
}
