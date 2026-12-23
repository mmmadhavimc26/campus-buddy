import {findRoute} from './graph.js';
import {mountModel} from './model.js';
import {mountGPS} from './gps.js';
import {mountLost} from './lost.js';

const $=id=>document.getElementById(id);
export function mountTools(options){
  for(const id of ['model','compare','gps','lost']){
    $(id+'-close').onclick=()=>$(id+'-dialog').close();
  }
  mountModel(options);
  mountGPS(options);
  mountLost(options);
  function compare(){
    const {locations,allowed}=options.graph();
    const start=$('start').value,end=$('destination').value;
    const names=new Map(locations.map(n=>[n.id,n.kind==='junction'?n.id:n.name]));
    $('compare-summary').textContent=names.get(start)+' → '+names.get(end)+
      ($('step-free-only').checked?' · Verified step-free only':' · Open paths');
    const panel=$('comparison');
    panel.replaceChildren();
    for(const method of ['bfs','dfs','dijkstra']){
      const t=performance.now();
      let result;
      for(let i=0;i<10;i++)result=findRoute(locations,allowed,start,end,method);
      const ms=(performance.now()-t)/10;
      const card=document.createElement('article');
      card.className='request-card';
      const heading=document.createElement('h3'),metrics=document.createElement('p');
      const name=method==='dijkstra'?'Dijkstra':method.toUpperCase();
      heading.textContent=name;
      metrics.textContent=(result.route.length?(result.route.length-1)+' connections · Cost '+Number(result.distance.toFixed(2)):'No route')+
        ' · '+result.visited.length+' visited · '+(ms<0.01?'<0.01':ms.toFixed(2))+' ms';
      card.append(heading,metrics);
      if(result.route.length){
        const steps=document.createElement('p'),button=document.createElement('button');
        steps.textContent=result.route.map(id=>names.get(id)).join(' → ');
        button.textContent='Show '+name+' route';
        button.className='text-button';
        button.onclick=()=>{
          $('compare-dialog').close();
          options.setTab('route');
          $('route-method').value=method;
          $('route-method').onchange();
          $('route-form').requestSubmit();
        };
        card.append(steps,button);
      }
      panel.append(card);
    }
    $('compare-dialog').showModal();
  }
  $('compare-open').onclick=()=>{options.setTab('route');compare();};
  $('compare-route').onclick=compare;
}
