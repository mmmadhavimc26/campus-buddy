import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pinDistance,estimateAccess} from '../src/landmark-estimates.js';
const data=JSON.parse(await readFile(new URL('../reference-data/landmark-distance-estimates.json',import.meta.url),'utf8'));
const point=id=>data.points.find(p=>p.id===id);

test('stair-inclusive model separates ground transfers from direct floor changes and preserves symmetry',()=>{
  const m=data.floorEstimateModel,a=point('mca'),b=point('library');
  const ground=estimateAccess(a,b,3,1,'via_ground',m),direct=estimateAccess(a,b,3,1,'direct',m);
  assert.equal(ground.levels,4);assert.equal(direct.levels,2);
  assert.ok(ground.min>direct.min);assert.ok(ground.max>direct.max);
  assert.deepEqual(ground,estimateAccess(b,a,1,3,'via_ground',m));
  assert.deepEqual(estimateAccess(a,a,3,3,'via_ground',m),{horizontal:0,levels:0,min:0,max:0});
  assert.equal(estimateAccess(a,a,3,1,'direct',m).levels,2);
  assert.throws(()=>estimateAccess(a,b,-1,1,'direct',m));
  assert.throws(()=>estimateAccess(a,b,3,1.5,'direct',m));
});

test('reference pairs match coordinates and unknown floors never become ground-floor estimates',()=>{
  assert.equal(data.points.length,11);assert.equal(data.pairs.length,55);
  assert.ok(Math.abs(pinDistance(point('mca'),point('canteen'))-81.3)<0.1);
  for(const pair of data.pairs){
    const a=point(pair.from),b=point(pair.to);
    assert.equal(pair.walking_distance_verified,false);
    if(a.floor===null||b.floor===null){assert.equal(pair.floor_inclusive_model_metres,null);continue;}
    const result=estimateAccess(a,b,a.floor,b.floor,'via_ground',data.floorEstimateModel);
    assert.deepEqual(pair.floor_inclusive_model_metres,[result.min,result.max]);
  }
});
