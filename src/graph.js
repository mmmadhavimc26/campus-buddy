import {estimateWalkingMinutes} from './distance.js';

export function eligiblePaths(paths, stepFreeOnly = false) {
  return paths.filter(edge => edge.is_closed !== true && (!stepFreeOnly || edge.step_free === true));
}

// The map treats each connection as bidirectional. Reconcile older reversed rows.
export function routingPaths(paths) {
  const connections = new Map();
  for (const edge of paths) {
    const key = JSON.stringify([edge.from, edge.to].sort());
    const previous = connections.get(key);
    if (!previous || edge.distance < previous.distance) connections.set(key, edge);
  }
  return [...connections.values()];
}

export function validateGraph(locations, paths) {
  if (!Array.isArray(locations) || !locations.length || !Array.isArray(paths)) throw new Error('Invalid campus dataset.');
  const ids = new Set();
  for (const n of locations) {
    if (typeof n.id !== 'string' || !n.id || ids.has(n.id) || typeof n.name !== 'string' || typeof n.category !== 'string' || typeof n.description !== 'string' || !Array.isArray(n.facilities) || !Array.isArray(n.aliases) || ![...n.aliases,...n.facilities].every(value => typeof value === 'string') || ![n.x,n.y,n.width,n.height].every(Number.isFinite) || n.width <= 0 || n.height <= 0 || n.x < 0 || n.x > 1000 || n.y < 0 || n.y > 760) throw new Error('Invalid campus location.');
    ids.add(n.id);
  }
  if (!locations.some(n => n.kind !== 'junction')) throw new Error('No selectable campus locations.');
  for (const e of paths) {
    if ([e.is_closed,e.step_free,e.distance_verified,e.measured_by_team].some(flag => flag != null && typeof flag !== 'boolean')) throw new Error('Invalid walkway status.');
    if (!ids.has(e.from) || !ids.has(e.to) || !Number.isFinite(e.distance) || e.distance <= 0) throw new Error('Invalid campus connection.');
    if(e.points!==undefined&&e.points!==null){
      if(!Array.isArray(e.points)||e.points.length<2||!e.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))throw new Error('Invalid walkway geometry.');
      const a=locations.find(n=>n.id===e.from),b=locations.find(n=>n.id===e.to),first=e.points[0],last=e.points.at(-1);
      if(first[0]!==a.x||first[1]!==a.y||last[0]!==b.x||last[1]!==b.y)throw new Error('Walkway endpoints do not match locations.');
    }
  }
}
export function findRoute(locations, paths, start, end, algorithm='dijkstra') {
  validateGraph(locations, paths);
  const graph = new Map(locations.map(n=>[n.id,[]]));
  for (const p of routingPaths(eligiblePaths(paths))) { graph.get(p.from).push({id:p.to,distance:p.distance,verified:p.distance_verified===true,team:p.measured_by_team===true}); graph.get(p.to).push({id:p.from,distance:p.distance,verified:p.distance_verified===true,team:p.measured_by_team===true}); }
  if (!graph.has(start) || !graph.has(end)) throw new Error('Select valid campus locations.');
  if (!['bfs','dfs','dijkstra'].includes(algorithm)) throw new Error('Unknown algorithm.');
  const frontier=[start], discovered=new Set([start]), visited=[], parent=new Map(), cost=new Map([[start,0]]);
  while (frontier.length) {
    if (algorithm==='dijkstra') frontier.sort((a,b)=>cost.get(a)-cost.get(b));
    const current=algorithm==='dfs'?frontier.pop():frontier.shift();
    visited.push(current);
    if (current===end) {
      const route=[end]; while (route[0]!==start) route.unshift(parent.get(route[0]));
      const legs=route.slice(1).map((id,i)=>graph.get(route[i]).find(e=>e.id===id));
      const distance=legs.reduce((sum,edge)=>sum+edge.distance,0);
      const distanceVerified=legs.every(edge=>edge.verified);
      const distanceMeasuredByTeam=distanceVerified && legs.length>0 && legs.every(edge=>edge.team);
      return {route,distance,distanceVerified,distanceMeasuredByTeam,minutes:distanceVerified?estimateWalkingMinutes(distance):null,visited};
    }
    for (const next of graph.get(current)) {
      const candidate=cost.get(current)+next.distance;
      if (algorithm==='dijkstra' ? candidate<(cost.get(next.id)??Infinity) : !discovered.has(next.id)) {
        parent.set(next.id,current); cost.set(next.id,candidate);
        if (!frontier.includes(next.id)) frontier.push(next.id);
        discovered.add(next.id);
      }
    }
  }
  return {route:[],distance:0,distanceVerified:false,minutes:null,visited};
}
export function routeCoordinates(locations,paths,route){
  paths = routingPaths(paths);
  const lookup=new Map(locations.map(n=>[n.id,n]));
  if(!route.length)return [];
  const result=[[lookup.get(route[0]).x,lookup.get(route[0]).y]];
  for(let i=1;i<route.length;i++){
    const from=route[i-1],to=route[i],edge=paths.find(e=>e.from===from&&e.to===to||e.to===from&&e.from===to);
    if(!edge)throw new Error('Route has an invalid connection.');
    const a=lookup.get(edge.from),b=lookup.get(edge.to);
    const line=edge.points??[[a.x,a.y],[b.x,b.y]];
    result.push(...(edge.from===from?line:[...line].reverse()).slice(1));
  }
  return result;
}

export function routeTurns(locations,paths,route){
  const points=routeCoordinates(locations,paths,route);
  const turns=[];
  for(let index=1;index<points.length-1;index++){
    const [x,y]=points[index];
    const [beforeX,beforeY]=points[index-1], [afterX,afterY]=points[index+1];
    const dx=x-beforeX, dy=y-beforeY, nextX=afterX-x, nextY=afterY-y;
    if(Math.min(Math.hypot(dx,dy),Math.hypot(nextX,nextY))<12)continue;
    const turn=Math.atan2(dx*nextY-dy*nextX,dx*nextX+dy*nextY);
    if(Math.abs(turn)<Math.PI/5)continue;
    const previous=turns.at(-1);
    if(previous&&Math.hypot(previous.x-x,previous.y-y)<24)continue;
    turns.push({x,y,instruction:Math.abs(turn)>Math.PI*.85?'Follow the bend':turn>0?'Turn right':'Turn left'});
  }
  return turns;
}
