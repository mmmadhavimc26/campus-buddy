import {readFile} from 'node:fs/promises';
import {locations,paths} from '../src/data.js';
import {validateGraph,eligiblePaths,routingPaths} from '../src/graph.js';

validateGraph(locations,paths);
const reference=JSON.parse(await readFile(new URL('../reference-data/landmark-distance-estimates.json',import.meta.url)));
const places=locations.filter(n=>n.kind!=='junction');
function unreachable(edges) {
  const seen=new Set(['gate']);
  for(const id of seen){
    for(const {from,to} of edges){
      if(from===id)seen.add(to);
      if(to===id)seen.add(from);
    }
  }
  return places.filter(n=>!seen.has(n.id)).map(n=>n.id);
}
const unreachablePlaces=unreachable(eligiblePaths(paths));
const duplicateConnections=paths.length-routingPaths(paths).length;
const measured=paths.filter(p=>p.distance_verified===true);
const missingEvidence=measured.filter(p=>!p.distance_source || !p.distance_verified_at);
const report={
  dataset:'Local seed only',
  places:places.length,
  junctions:locations.length-places.length,
  paths:paths.length,
  duplicateConnections,
  unreachablePlaces,
  verifiedLengths:measured.length,
  measuredWithoutEvidence:missingEvidence.map(p=>[p.from,p.to]),
  unknownAccess:paths.filter(p=>p.step_free==null).length,
  verifiedStepFree:paths.filter(p=>p.step_free===true).length,
  otherPlacesWithoutVerifiedStepFreeRouteFromGate:unreachable(eligiblePaths(paths,true)).length,
  missingOpeningHours:places.filter(n=>!n.opening_hours).length,
  referencePins:reference.points.length,
  unknownReferenceFloors:reference.points.filter(p=>p.floor==null).map(p=>p.id),
  review:{directory:places.find(n=>n.id==='computer')?.floor,
          referenceMca:reference.points.find(n=>n.id==='mca')?.floor}
};
console.log(JSON.stringify(report,null,2));
if(!places.some(n=>n.id==='gate') || unreachablePlaces.length || duplicateConnections || missingEvidence.length)process.exitCode=1;
