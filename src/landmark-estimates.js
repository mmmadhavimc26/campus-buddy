export function pinDistance(a, b) {
  if (![a.latitude,b.latitude,a.longitude,b.longitude].every(Number.isFinite)) throw new Error('Missing geographic coordinates.');
  const rad = x => x * Math.PI / 180;
  const lat1 = rad(a.latitude), lat2 = rad(b.latitude);
  const h = Math.sin((lat2-lat1)/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}

export function estimateAccess(a,b,startFloor,endFloor,connection,model) {
  if (![startFloor,endFloor].every(n=>Number.isInteger(n)&&n>=0&&n<=20)) throw new Error('Choose a room floor from 0 to 20 at both ends. Ground floor is 0.');
  if (!['via_ground','direct'].includes(connection)) throw new Error('Choose a floor connection.');
  const horizontal=pinDistance(a,b);
  const levels=connection==='direct'?Math.abs(startFloor-endFloor):startFloor+endFloor;
  if(a.id===b.id && startFloor===endFloor)return {horizontal:0,levels:0,min:0,max:0};
  const [detourMin,detourMax]=model.horizontalDetourMultiplier;
  const [corridorMin,corridorMax]=model.totalCorridorAllowanceMetres;
  const [stairsMin,stairsMax]=model.stairPathMetresPerFloor;
  return {horizontal,levels,
    min:Math.floor((horizontal*detourMin+corridorMin+levels*stairsMin)/5)*5,
    max:Math.ceil((horizontal*detourMax+corridorMax+levels*stairsMax)/5)*5};
}

export function mountLandmarkEstimates() {
  const $=id=>document.getElementById(id);
  let data;
  const point=id=>data.points.find(p=>p.id===id);
  function loadFloor(end) {
    const p=point($(`estimate-${end}`).value);
    $(`estimate-${end}-floor`).value=p.floor===null?'':String(p.floor);
    $(`estimate-${end}-note`).textContent=p.floor===null
      ? 'Room floor unknown. Enter it below to include stairs.'
      : `Documented floor: ${p.floor===0?'ground':p.floor}. Change it if visiting a different room.`;
  }
  function render() {
    if(!data)return;
    const a=point($('estimate-start').value),b=point($('estimate-end').value);
    $('estimate-horizontal').textContent=`Published pin separation: about ${Math.round(pinDistance(a,b)/5)*5} m in a straight line.`;
    const sources=$('estimate-sources');
    sources.replaceChildren();
    for(const [label,href] of [[`${a.name} pin`,a.source],[`${b.name} pin`,b.source],['Start floor source',a.floorSource],['Destination floor source',b.floorSource]]) {
      if(!href)continue;
      const link=document.createElement('a');link.textContent=label;link.href=href;link.target='_blank';link.rel='noopener noreferrer';sources.append(link);
    }
    const startValue=$('estimate-start-floor').value,endValue=$('estimate-end-floor').value;
    if(startValue===''||endValue==='') {
      $('estimate-result').textContent='Select the room floor at both ends for a floor-inclusive estimate.';
      $('estimate-breakdown').textContent='';
      return;
    }
    try {
      const result=estimateAccess(a,b,Number(startValue),Number(endValue),$('estimate-connection').value,data.floorEstimateModel);
      $('estimate-result').textContent=`Assumption-based distance: ${result.min}–${result.max} m, including ${result.levels} floor level${result.levels===1?'':'s'} of stair travel.`;
      const model=data.floorEstimateModel;
      $('estimate-breakdown').textContent=result.min===0&&result.max===0?'Same landmark and floor. A different room may still require corridor travel.':
        `Ground travel allowance: ${Math.round(result.horizontal*model.horizontalDetourMultiplier[0])}–${Math.round(result.horizontal*model.horizontalDetourMultiplier[1])} m. `+
        `Stair travel: ${result.levels*model.stairPathMetresPerFloor[0]}–${result.levels*model.stairPathMetresPerFloor[1]} m. `+
        `Corridor allowance: ${model.totalCorridorAllowanceMetres.join('–')} m. The total is rounded to 5 m.`;
    } catch(error){$('estimate-result').textContent=error.message;$('estimate-breakdown').textContent='';}
  }
  $('distance-estimates-open').onclick=async()=>{
    $('distance-estimates-dialog').showModal();
    if(data){render();return;}
    $('estimate-result').textContent='Loading landmark references…';
    try {
      const response=await fetch('reference-data/landmark-distance-estimates.json');
      if(!response.ok)throw new Error();
      data=await response.json();
      for(const end of ['start','end']) {
        $(`estimate-${end}`).replaceChildren(...data.points.map(p=>{
          const option=document.createElement('option');option.value=p.id;option.textContent=p.name;return option;
        }));
      }
      $('estimate-start').value='mca';$('estimate-end').value='canteen';
      loadFloor('start');loadFloor('end');render();
    } catch {data=undefined;$('estimate-result').textContent='Could not load estimates. Close and reopen to retry.';}
  };
  $('distance-estimates-close').onclick=()=>$('distance-estimates-dialog').close();
  $('route-estimates-open').onclick=()=>$('distance-estimates-open').onclick();
  for(const end of ['start','end']) {
    $(`estimate-${end}`).onchange=()=>{if(data){loadFloor(end);render();}};
    $(`estimate-${end}-floor`).oninput=render;
  }
  $('estimate-connection').onchange=render;
}
