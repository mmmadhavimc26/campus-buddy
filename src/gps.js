import {sharePoint} from './walking.js';
import {closestCampusPin,loadCampusPins,maxCampusAccuracy,maxLandmarkDistance,pinDistance} from './landmark-estimates.js';
import {createCampusPreview} from './suggestion-pin.js';

export function mountGPS({graph}){
  const $=id=>document.getElementById(id);
  const dialog=$('gps-dialog'),status=$('fix'),button=$('track'),plot=$('trail');
  const campusView=$('gps-campus-map'),target=$('gps-target'),trailPanel=$('gps-trail-panel');
  let lastTime,watch=null,epoch=0,points=[],trail=[],mapPreview,landmarkMarker;

  function targetDistance(){
    const fix=trail.at(-1);
    const destination=points.find(point=>point.id===target.value);
    $('gps-target-distance').textContent=fix&&destination&&fix.accuracy<=maxCampusAccuracy
      ? 'About '+Math.round(pinDistance(destination,fix))+' m in a straight line to '+destination.name+'.'
      : '';
  }
  target.onchange=targetDistance;

  function showLandmark(fix){
    const closest=closestCampusPin(points,fix);
    campusView.hidden=true;
    if(!closest){$('nearest').textContent='Campus reference pins are unavailable.';return;}
    if(fix.accuracy>maxCampusAccuracy){
      $('nearest').textContent='Location accuracy is too low to place you near a campus landmark.';
      return;
    }
    if(closest.distance>maxLandmarkDistance){
      $('nearest').textContent='No mapped campus landmark within '+maxLandmarkDistance+' m of this fix.';
      return;
    }
    const location=graph().locations.find(place=>place.id===closest.point.id);
    if(!location)return;
    if(!mapPreview){
      mapPreview=createCampusPreview(graph);
      mapPreview.setAttribute('role','img');
      landmarkMarker=document.createElementNS('http://www.w3.org/2000/svg','circle');
      landmarkMarker.setAttribute('class','gps-landmark-marker');
      landmarkMarker.setAttribute('r','20');
      mapPreview.append(landmarkMarker);
      campusView.append(mapPreview);
    }
    landmarkMarker.setAttribute('cx',location.x);
    landmarkMarker.setAttribute('cy',location.y);
    mapPreview.setAttribute('aria-label','Campus map highlighting '+location.name+', the nearest reference landmark');
    campusView.hidden=false;
    $('nearest').textContent='Closest reference landmark · '+location.name+' · about '+Math.round(closest.distance)+' m away';
  }
  function stop(message='Tracking off'){
    epoch++;
    if(watch!==null)navigator.geolocation.clearWatch(watch);
    watch=null;
    trail=[];
    $('share-fix').hidden=true;
    $('fix-share-status').replaceChildren();
    plot.replaceChildren();
    plot.setAttribute('hidden','');
    trailPanel.open=false;
    trailPanel.hidden=true;
    $('nearest').textContent='';
    campusView.replaceChildren();
    campusView.hidden=true;
    mapPreview=landmarkMarker=undefined;
    $('gps-target-field').hidden=true;
    $('gps-target-distance').textContent='';
    button.textContent='Start tracking';
    status.textContent=message;
  }
  function update({coords:p,timestamp}){
    $('share-fix').hidden=false;
    lastTime=timestamp;
    trail=[...trail.slice(-119),p];
    status.textContent='Location accuracy ±'+Math.round(p.accuracy)+' m · '+new Date(timestamp).toLocaleTimeString();
    const nearby=points.map(n=>({...n,d:pinDistance(n,p)})).sort((a,b)=>a.d-b.d);
    showLandmark(p);
    targetDistance();
    const scale=Math.max(2,...trail.map(n=>pinDistance(n,p)/115));
    const xy=n=>[(n.longitude-p.longitude)*111320*Math.cos(p.latitude*Math.PI/180)/scale,(p.latitude-n.latitude)*111320/scale];
    plot.removeAttribute('hidden');
    trailPanel.hidden=false;
    plot.replaceChildren();
    function mark(tag,attrs){
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
      plot.append(el);
      return el;
    }
    for(const n of nearby.filter(n=>n.d<120*scale)){
      const [cx,cy]=xy(n);
      mark('circle',{cx,cy,r:4,fill:'#23735c'});
    }
    mark('polyline',{points:trail.map(xy).join(' '),fill:'none',stroke:'#195fa8','stroke-width':3});
    mark('circle',{r:Math.min(125,p.accuracy/scale),fill:'#2466be22'});
    mark('circle',{r:6,fill:'#195fa8',stroke:'white'});
    mark('text',{x:-150,y:-118}).textContent='↑ N';
    mark('text',{x:-150,y:128,'font-size':12}).textContent='View width ≈ '+Math.round(scale*320)+' m';
  }
  $('share-fix').onclick=()=>{
    const fix=trail.at(-1);
    if(!fix||!dialog.open)return;
    if(Date.now()-lastTime>60000){$('fix-share-status').textContent='Fix expired. Restart tracking for a fresh location.';return;}
    const output=document.createElement('div');
    $('fix-share-status').replaceChildren(output);
    void sharePoint(fix,'My location at '+new Date(lastTime).toLocaleTimeString()+' (±'+Math.round(fix.accuracy)+' m)',output);
  };
  $('gps-open').onclick=()=>dialog.showModal();
  button.onclick=()=>{
    if(watch!==null)return stop();
    if(!navigator.geolocation)return stop('Location unavailable. Use HTTPS or localhost.');
    const request=++epoch;
    status.textContent='Waiting for your location…';
    button.textContent='Stop tracking';
    try{
      watch=navigator.geolocation.watchPosition(fix=>{
        if(request===epoch && dialog.open)update(fix);
      },error=>{
        if(request!==epoch)return;
        if(error.code===1)stop('Location permission denied. Allow location to retry.');
        else if(!trail.length)status.textContent='Waiting for a location fix. Check device location settings or try outdoors.';
      },{enableHighAccuracy:true,maximumAge:0,timeout:20000});
      loadCampusPins().then(referencePins=>{
        if(request!==epoch)return;
        const locations=new Map(graph().locations.map(place=>[place.id,place.name]));
        points=referencePins.filter(point=>locations.has(point.id)).map(point=>({...point,name:locations.get(point.id)}));
        target.replaceChildren(new Option('Choose a landmark',''),...points.map(point=>new Option(point.name,point.id)));
        target.value=points.some(point=>point.id===$('destination').value)?$('destination').value:'';
        $('gps-target-field').hidden=!points.length;
        if(trail.length)update({coords:trail.pop(),timestamp:lastTime});
      }).catch(()=>{});
    }catch{stop('Location unavailable. Check your browser settings.');}
  };
  window.addEventListener?.('pagehide',()=>{if(watch!==null)stop();});
  dialog.addEventListener('close',()=>stop());
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&watch!==null)stop('Tracking stopped while hidden.');});
}
