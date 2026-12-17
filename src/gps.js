import {sharePoint} from './walking.js';
import {pinDistance} from './landmark-estimates.js';

export function mountGPS(){
  const $=id=>document.getElementById(id);
  const dialog=$('gps-dialog'),status=$('fix'),button=$('track'),plot=$('trail');
  let lastTime,watch=null,epoch=0,points=[],trail=[];
  function stop(message='Tracking off'){
    epoch++;
    if(watch!==null)navigator.geolocation.clearWatch(watch);
    watch=null;
    trail=[];
    $('share-fix').hidden=true;
    $('fix-share-status').replaceChildren();
    plot.replaceChildren();
    plot.setAttribute('hidden','');
    $('nearest').textContent='';
    button.textContent='Start tracking';
    status.textContent=message;
  }
  function update({coords:p,timestamp}){
    $('share-fix').hidden=false;
    lastTime=timestamp;
    trail=[...trail.slice(-119),p];
    status.textContent=p.latitude.toFixed(6)+', '+p.longitude.toFixed(6)+' · ±'+Math.round(p.accuracy)+' m · '+new Date(timestamp).toLocaleTimeString();
    const nearby=points.map(n=>({...n,d:pinDistance(n,p)})).sort((a,b)=>a.d-b.d);
    const first=nearby[0];
    $('nearest').textContent=!first?'Reference data unavailable.':first.d>600?'Away from the campus reference points.':'Closest reference pin · '+first.name+' · about '+Math.round(first.d)+' m';
    const scale=Math.max(2,...trail.map(n=>pinDistance(n,p)/115));
    const xy=n=>[(n.longitude-p.longitude)*111320*Math.cos(p.latitude*Math.PI/180)/scale,(p.latitude-n.latitude)*111320/scale];
    plot.removeAttribute('hidden');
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
        if(request===epoch)stop(error.code===1?'Location permission denied. Allow location to retry.':'Location unavailable. Try again outdoors.');
      },{enableHighAccuracy:true,maximumAge:0,timeout:20000});
      fetch('reference-data/landmark-distance-estimates.json').then(r=>r.json()).then(data=>{
        if(request!==epoch)return;
        points=data.points;
        if(trail.length)update({coords:trail.pop(),timestamp:lastTime});
      }).catch(()=>{});
    }catch{stop('Location unavailable. Check your browser settings.');}
  };
  window.addEventListener?.('pagehide',()=>{if(watch!==null)stop();});
  dialog.addEventListener('close',()=>stop());
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&watch!==null)stop('Tracking stopped while hidden.');});
}
