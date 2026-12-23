import test from 'node:test';
import assert from 'node:assert/strict';
import {findRoute,validateGraph,routeCoordinates,routeTurns} from '../src/graph.js';
import {locations,paths} from '../src/data.js';
import {distancePresentation} from '../src/distance.js';
test('every demo location pair has a valid route for each algorithm',()=>{
  for(const method of ['bfs','dfs','dijkstra'])for(const start of locations)for(const end of locations){
    const result=findRoute(locations,paths,start.id,end.id,method);
    assert.equal(result.route[0],start.id);assert.equal(result.route.at(-1),end.id);
    let total=0;for(let i=1;i<result.route.length;i++){const a=result.route[i-1],b=result.route[i];const edge=paths.find(e=>e.from===a&&e.to===b||e.from===b&&e.to===a);assert.ok(edge);total+=edge.distance;}
    assert.equal(result.distance,total);assert.equal(result.minutes,start.id===end.id?0:null);
  }
});
test('unverified and mixed weights never produce walking-time claims',()=>{
  const result=findRoute(locations,paths,'gate','library');
  assert.equal(result.distanceVerified,false);assert.equal(result.minutes,null);
  assert.equal(distancePresentation(result).unit,'units');
  assert.equal(distancePresentation(result).time,'—');
  const edges=paths.map(e=>({...e,distance_verified:true}));
  const verified=findRoute(locations,edges,'gate','library');
  assert.equal(verified.distanceVerified,true);assert.equal(verified.minutes,Math.ceil(verified.distance/80));
  assert.equal(distancePresentation(verified).unit,'m');
  assert.equal(distancePresentation(verified).label,'Verified route distance');
  const measured=edges.map(edge=>({...edge,measured_by_team:true}));
  assert.equal(distancePresentation(findRoute(locations,measured,'gate','library')).label,'Measured by us');
  measured.find(edge=>edge.from==='gate').measured_by_team=false;
  assert.equal(findRoute(locations,measured,'gate','library').distanceMeasuredByTeam,false);
  edges.find(e=>e.from==='gate').distance_verified=false;
  assert.equal(findRoute(locations,edges,'gate','library').minutes,null);
});
test('highlighted path preserves intermediate bends in either direction',()=>{
  const edge=paths.find(e=>e.points.length>2),a=locations.find(n=>n.id===edge.from),b=locations.find(n=>n.id===edge.to);
  assert.deepEqual(routeCoordinates(locations,paths,[a.id,b.id]),edge.points);
  assert.deepEqual(routeCoordinates(locations,paths,[b.id,a.id]),[...edge.points].reverse());
  const forward=routeTurns(locations,paths,[a.id,b.id]);
  assert.ok(forward.length>0);
  assert.ok(routeTurns(locations,paths,[b.id,a.id]).some(turn=>turn.instruction!==forward.at(-1).instruction));
});
test('BFS minimizes edges while Dijkstra minimizes weighted distance',()=>{
  const nodes=locations.slice(0,3),[a,b,c]=nodes.map(n=>n.id),edges=[{from:a,to:b,distance:100},{from:a,to:c,distance:10},{from:c,to:b,distance:10}];
  assert.deepEqual(findRoute(nodes,edges,a,b,'bfs').route,[a,b]);
  assert.equal(findRoute(nodes,edges,a,b,'dijkstra').distance,20);
});

test('Dijkstra agrees with independent all-pairs shortest distances for the full campus graph',()=>{
  const ids=locations.map(n=>n.id),n=ids.length;
  const costs=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?0:Infinity));
  for(const p of paths){const a=ids.indexOf(p.from),b=ids.indexOf(p.to);costs[a][b]=costs[b][a]=Math.min(costs[a][b],p.distance);}
  for(let k=0;k<n;k++)for(let i=0;i<n;i++)for(let j=0;j<n;j++)costs[i][j]=Math.min(costs[i][j],costs[i][k]+costs[k][j]);
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)assert.equal(findRoute(locations,paths,ids[i],ids[j],'dijkstra').distance,costs[i][j]);
});
test('same location, disconnected graph and invalid input',()=>{
  assert.equal(findRoute(locations,paths,'gate','gate').distance,0);
  assert.deepEqual(findRoute(locations,[],'gate','main').route,[]);
  assert.throws(()=>findRoute(locations,paths,'missing','gate'));
  assert.throws(()=>validateGraph(locations,[{from:'gate',to:'main',distance:-1}]));
  assert.throws(()=>validateGraph([...locations,locations[0]],paths));
});


test('reversed duplicate paths use consistent distance and geometry', () => {
  const nodes = locations.slice(0, 3), [a, b, c] = nodes;
  const edges = [
    {from:a.id, to:b.id, distance:100, distance_verified:false},
    {from:b.id, to:a.id, distance:1, distance_verified:true, points:[[b.x,b.y],[500,500],[a.x,a.y]]},
    {from:b.id, to:c.id, distance:1, distance_verified:true},
    {from:a.id, to:c.id, distance:5, distance_verified:true}
  ];
  const result = findRoute(nodes, edges, a.id, c.id, 'dijkstra');
  assert.equal(result.distance, 2);
  assert.equal(result.distanceVerified, true);
  assert.deepEqual(routeCoordinates(nodes, edges, result.route), [[a.x,a.y],[500,500],[b.x,b.y],[c.x,c.y]]);
  assert.equal(findRoute(nodes, edges, c.id, a.id, 'dijkstra').distance, 2);
});

test('routing ignores closed edges and validates directory data before a refresh',()=>{
  assert.deepEqual(findRoute(locations,[{from:'main',to:'gate',distance:2,is_closed:true}],'main','gate').route,[]);
  for(const patch of [{aliases:[null]},{facilities:[{}]},{id:1},{kind:'junction'}]){
    assert.throws(()=>validateGraph([{...locations[0],...patch}],[]));
  }
  assert.throws(()=>validateGraph(locations,[{...paths[0],is_closed:'false'}]));
});
