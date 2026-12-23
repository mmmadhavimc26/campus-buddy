import {routeCoordinates} from './graph.js';

const storageKey='vjti-demo-route-measurements';
const table='campus_route_measurements';

export function routeMeasurementReference(locations, paths, route) {
  const geometry=routeCoordinates(locations,paths,route);
  const reverse=route[0]>route.at(-1);
  const orderedIds=reverse?[...route].reverse():route;
  const bytes=new TextEncoder().encode(JSON.stringify(orderedIds));
  const key=btoa(Array.from(bytes,byte=>String.fromCharCode(byte)).join(''))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  return {path_key:key,geometry:reverse?geometry.reverse():geometry};
}

export function mountRouteMeasurements({account,api,cloud,read,save,onSaved}) {
  const $=id=>document.getElementById(id);
  const dialog=$('route-measurement-dialog'), form=$('route-measurement-form');
  const input=$('route-measurement-metres'), status=$('route-measurement-status');
  const submit=$('route-measurement-save');
  let active,cached,lookupRevision=0;

  function matchingMetres(reference,row) {
    if(Number.isFinite(row?.metres)&&row.metres>=0.01
      &&JSON.stringify(row.geometry)===JSON.stringify(reference.geometry))return row.metres;
    return null;
  }

  function cachedMetres(reference) {
    return cached?.pathKey===reference.path_key?matchingMetres(reference,cached.row):null;
  }

  async function lookup(reference) {
    const revision=++lookupRevision;
    const query=new URLSearchParams({path_key:'eq.'+reference.path_key,select:'geometry,metres',limit:1});
    const row=cloud?(await api(table+'?'+query))[0]:read(storageKey,{})[reference.path_key];
    if(revision===lookupRevision)cached={pathKey:reference.path_key,row};
    return matchingMetres(reference,row);
  }

  async function open(reference, title) {
    if(!account.state().admin||dialog.open)return;
    active=reference;
    $('route-measurement-name').textContent=title;
    input.value='';
    input.disabled=submit.disabled=true;
    status.textContent='Checking for an existing measurement…';
    dialog.showModal();
    try {
      const metres=await lookup(reference);
      if(active!==reference||!dialog.open)return;
      if(metres!==null)input.value=String(metres);
      input.disabled=submit.disabled=false;
      status.textContent='';
      input.focus();
    } catch {
      if(active===reference&&dialog.open)status.textContent='Could not load measurements. Check the connection and the route measurements migration.';
    }
  }

  $('route-measurement-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{if(!dialog.open)active=undefined;});
  form.onsubmit=async event=>{
    event.preventDefault();
    const reference=active, metres=input.valueAsNumber;
    if(!reference||submit.disabled||!Number.isFinite(metres)||metres<0.01)return;
    const row={...reference,metres};
    input.disabled=submit.disabled=true;
    status.textContent='Saving measurement…';
    try {
      await account.requireAdmin();
      if(active!==reference||!dialog.open)return;
      if(cloud) {
        await api(table+'?on_conflict=path_key',{
          method:'POST',headers:{Prefer:'resolution=merge-duplicates, return=minimal'},body:JSON.stringify(row)
        });
      } else {
        const entries=read(storageKey,{});
        entries[row.path_key]=row;
        if(!save(storageKey,entries))throw Error('Storage unavailable');
      }
      lookupRevision++;
      cached={pathKey:reference.path_key,row};
      if(active===reference&&dialog.open)status.textContent='Route measurement saved.';
      onSaved();
    } catch {
      if(active===reference&&dialog.open)status.textContent='Could not save the route measurement. Check your access or connection and try again.';
    } finally {
      if(active===reference&&dialog.open)input.disabled=submit.disabled=false;
    }
  };
  return {cachedMetres,lookup,open};
}
