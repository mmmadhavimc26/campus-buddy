import {footprints} from './campus-map.js';
import {project} from './data.js';
import {routeCoordinates} from './graph.js';

// Orthographic projection of the existing CC BY-SA signboard footprints.
// Height is a visual convention and carries no floor or survey information.
export function mountModel({graph,selectLocation,setTab}){
  const $=id=>document.getElementById(id);
  const svg=$('scene'),dialog=$('model-dialog');
  let yaw=-0.22,drag;
  function draw(){
    const {locations,paths,route,allowed}=graph();
    const nodes=new Map(locations.map(n=>[n.id,n]));
    const tilt=Number($('tilt').value)*Math.PI/180;
    const zoom=Number($('magnify').value)/100;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const depth=([x,y])=>(x-500)*s+(y-380)*c;
    const screen=([x,y],z=0)=>[zoom*((x-500)*c-(y-380)*s),zoom*(depth([x,y])*Math.sin(tilt)-z*Math.cos(tilt))];
    const fragment=document.createDocumentFragment();
    function make(tag,attrs,parent=fragment){
      const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
      parent.append(el);
      return el;
    }
    const face=(points,fill,parent)=>make('polygon',{points:points.join(' '),fill,stroke:'#38556a','stroke-width':0.8},parent);
    const line=(points,color,width)=>make('polyline',{points:points.map(p=>screen(p)).join(' '),fill:'none',stroke:color,'stroke-width':width,'stroke-linejoin':'round','pointer-events':'none'});
    const base=[[0,0],[1000,0],[1000,760],[0,760]];
    const point=id=>[nodes.get(id).x,nodes.get(id).y];
    face(base.map(p=>screen(p,-12)),'#90aa99');
    face(base.map(p=>screen(p)),'#dce8d9');
    for(const edge of paths)line(edge.points??[point(edge.from),point(edge.to)],edge.is_closed?'#b44135':'white',6);
    function group(n){
      const g=make('g',{role:'button',tabindex:0,'aria-label':n.name});
      make('title',{},g).textContent=n.name;
      const open=()=>{dialog.close();setTab('explore');selectLocation(n.id);};
      g.onclick=event=>{if(!drag?.moved)open();};
      g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};
      return g;
    }
    const models=footprints.filter(f=>nodes.has(f.location)).map(f=>{
      const ring=f.shape.map(project);
      return {ring,n:nodes.get(f.location),order:Math.max(...ring.map(depth))};
    }).sort((a,b)=>a.order-b.order);
    for(const {ring,n} of models){
      const height=n.category==='Hostels'?62:36;
      const g=group(n);
      const walls=ring.map((p,i)=>[p,ring[(i+1)%ring.length]]).sort(([a,b],[x,y])=>depth(a)+depth(b)-depth(x)-depth(y));
      for(const [a,b] of walls){
        const color=screen(a)[0]>screen(b)[0]?'#799897':'#9bb6b1';
        face([screen(a),screen(b),screen(b,height),screen(a,height)],color,g);
      }
      face(ring.map(p=>screen(p,height)),route.includes(n.id)?'#ffd486':'#f8f9ef',g);
      const [x,y]=screen(point(n.id),height+3);
      make('text',{x,y,'text-anchor':'middle','font-size':15,fill:'#143e51'},g).textContent=n.reference_no;
    }
    for(const n of locations.filter(n=>n.id.startsWith('gate')||n.id.startsWith('suggested-')||['cricket','ground','tennis','basketball'].includes(n.id))){
      const [x,y]=screen(point(n.id)),g=group(n);
      make('circle',{cx:x,cy:y,r:8,fill:'#156455'},g);
      make('text',{x,y:y+24,'font-size':14,'text-anchor':'middle'},g).textContent=n.name;
    }
    if(route.length)line(routeCoordinates(locations,allowed,route),'#1260bd',5);
    svg.replaceChildren(fragment);
  }
  svg.addEventListener('lostpointercapture',()=>{drag=null;});
  $('model-open').onclick=()=>{drag=null;draw();dialog.showModal();};
  $('turn-left').onclick=()=>{yaw-=Math.PI/8;draw();};
  $('turn-right').onclick=()=>{yaw+=Math.PI/8;draw();};
  $('model-reset').onclick=()=>{yaw=-0.22;$('tilt').value=49;$('magnify').value=100;draw();};
  $('tilt').oninput=$('magnify').oninput=draw;
  svg.addEventListener('pointerdown',e=>{drag={x:e.clientX,angle:yaw,id:e.pointerId};});
  svg.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId||!e.buttons)return;
    const dx=e.clientX-drag.x;
    if(Math.abs(dx)<4&&!drag.moved)return;
    drag.moved=true;
    svg.setPointerCapture(e.pointerId);
    yaw=drag.angle+dx/150;
    draw();
  });
}
