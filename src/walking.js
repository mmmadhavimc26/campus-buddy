import {closestCampusPin,loadCampusPins,maxCampusAccuracy,maxLandmarkDistance,requestCampusFix} from './landmark-estimates.js';

const $=id=>document.getElementById(id);
const coords=p=>p.latitude+','+p.longitude;
const footballGround={name:'VJTI Football Ground, Matunga, Mumbai',placeId:'ChIJ_xTH6ybP5zsRW9q0eFDTt9M'};

export function mapLink(point,walk=false,start){
  const destination=point.placeId?point.name:coords(point);
  const url=new URL(walk?'https://www.google.com/maps/dir/':'https://www.google.com/maps/search/');
  url.search=new URLSearchParams(walk?{api:'1',destination,travelmode:'walking',dir_action:'navigate'}:
    {api:'1',query:destination});
  if(point.placeId)url.searchParams.set(walk?'destination_place_id':'query_place_id',point.placeId);
  if(walk&&start)url.searchParams.set('origin',coords(start));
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
    const place=byId(id),pin=pins.find(p=>p.id===id)??(id==='ground'?footballGround:null);
    const start=container.id==='route-links'?pins.find(p=>p.id===$('start').value):undefined;
    container.replaceChildren();
    if(!place||!pin)return;
    const link=document.createElement('a'),share=document.createElement('button');
    const note=document.createElement('small'),result=document.createElement('div');
    link.href=mapLink(pin,true,start);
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
      show.onclick=()=>preview(place.name,pin,start);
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
      const [{coords:fix}]=await Promise.all([
        requestCampusFix(),
        pinsReady
      ]);
      if(attempt!==generation)return;
      if(fix.accuracy>maxCampusAccuracy){
        hint.textContent='No reliable start with location accuracy of ±'+Math.round(fix.accuracy)+' m. Pick a starting point above or try a phone outdoors.';
        return;
      }
      const nearest=closestCampusPin(pins.filter(pin=>byId(pin.id)),fix);
      if(!nearest||nearest.distance>maxLandmarkDistance){
        hint.textContent=nearest
          ? 'The closest mapped landmark is about '+Math.round(nearest.distance)+' m away. Pick your starting point above.'
          : 'Campus reference pins are unavailable. Pick your starting point above.';
        return;
      }
      const confirm=$('confirm-start');
      hint.textContent='Closest mapped landmark is about '+Math.round(nearest.distance)+' m away. GPS accuracy ±'+Math.round(fix.accuracy)+' m. Confirm where you are.';
      confirm.textContent='Start at '+byId(nearest.point.id).name;
      confirm.hidden=false;
      confirm.onclick=()=>{
        if(attempt!==generation||!byId(nearest.point.id))return;
        $('start').value=nearest.point.id;
        cancel();
        shortest();
      };
    }catch(error){
      if(attempt===generation)hint.textContent=error.code===1?'Location permission denied. Choose a starting point above.':'Location unavailable. Choose a starting point above.';
    }finally{if(attempt===generation)suggest.disabled=false;}
  };
  const pinsReady=window.location?.href
    ? loadCampusPins().then(points=>{
      pins=points;
      refresh();
    }).catch(()=>{})
    : Promise.resolve();
  return {refresh,links,cancel};
}
