import {pinDistance} from './landmark-estimates.js';

const $=id=>document.getElementById(id);
const coords=p=>p.latitude+','+p.longitude;
export function mapLink(point,walk=false){
  const url=new URL(walk?'https://www.google.com/maps/dir/':'https://www.google.com/maps/search/');
  url.search=new URLSearchParams(walk?{api:'1',destination:coords(point),travelmode:'walking',dir_action:'navigate'}:
    {api:'1',query:coords(point)});
  return url.href;
}

// Share only the chosen point. Never include the current page's query, session or origin.
export async function sharePoint(point,title,output){
  const url=mapLink(point);
  output.textContent='';
  if(navigator.share){
    try{await navigator.share({title,text:title,url});return;}
    catch(error){if(error.name==='AbortError')return;}
  }
  try{
    await navigator.clipboard.writeText(url);
    output.textContent='Google Maps link copied. Paste it into a message.';
  }catch{
    const field=document.createElement('input');
    field.readOnly=true;
    field.value=url;
    field.setAttribute('aria-label','Google Maps link');
    output.replaceChildren('Copy this link to share it.',field);
    field.select();
  }
}

export function mountWalking({byId,shortest,preview}){
  let pins=[],generation=0;
  const hint=$('origin-hint'),suggest=$('suggest-start');
  function cancel(){
    generation++;
    hint.textContent='';
    suggest.disabled=false;
    $('confirm-start').hidden=true;
  }
  function links(container,id){
    if(!container)return;
    const place=byId(id),pin=pins.find(p=>p.id===id);
    container.replaceChildren();
    if(!place||!pin)return;
    const link=document.createElement('a'),share=document.createElement('button');
    const note=document.createElement('small'),result=document.createElement('div');
    link.href=mapLink(pin,true);
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.textContent='Walk with Google Maps';
    share.type='button';
    share.textContent='Share destination';
    result.setAttribute('role','status');
    share.onclick=()=>sharePoint(pin,place.name+' · VJTI',result);
    note.textContent='Approximate pin. Google Maps uses its own paths and may miss campus closures or stairs.';
    container.append(link,share);
    if(preview){
      const show=document.createElement('button');
      show.type='button';
      show.textContent='Preview Google route';
      show.onclick=()=>preview(place.name,pin);
      container.append(show);
    }
    container.append(note,result);
  }
  function refresh(){
    links($('route-links'),$('destination').value);
    const card=$('place-links');
    if(card)links(card,card.dataset.id);
  }
  suggest.onclick=async()=>{
    cancel();
    const attempt=generation;
    if(!navigator.geolocation){hint.textContent='Location unavailable. Choose a starting point above.';return;}
    suggest.disabled=true;
    hint.textContent='Finding nearby campus landmarks…';
    try{
      const {coords:fix}=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,
        {enableHighAccuracy:true,timeout:12000,maximumAge:5000}));
      if(attempt!==generation)return;
      const nearest=pins.filter(p=>byId(p.id)).map(p=>({id:p.id,d:pinDistance(p,fix)})).sort((a,b)=>a.d-b.d)[0];
      if(!nearest||nearest.d>60||fix.accuracy>50){
        hint.textContent='No reliable starting landmark nearby. Choose one above or use Google Maps.';
        return;
      }
      const confirm=$('confirm-start');
      hint.textContent='Closest mapped landmark is about '+Math.round(nearest.d)+' m away. GPS accuracy ±'+Math.round(fix.accuracy)+' m. Confirm where you are.';
      confirm.textContent='Start at '+byId(nearest.id).name;
      confirm.hidden=false;
      confirm.onclick=()=>{
        if(attempt!==generation||!byId(nearest.id))return;
        $('start').value=nearest.id;
        cancel();
        shortest();
      };
    }catch(error){
      if(attempt===generation)hint.textContent=error.code===1?'Location permission denied. Choose a starting point above.':'Location unavailable. Choose a starting point above.';
    }finally{if(attempt===generation)suggest.disabled=false;}
  };
  if(window.location?.href){
    fetch('reference-data/landmark-distance-estimates.json').then(r=>r.json()).then(data=>{
      pins=data.points.filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
      refresh();
    }).catch(()=>{hint.textContent='Location pins unavailable. Use the campus route planner.';});
  }
  return {refresh,links,cancel};
}
