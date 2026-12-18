import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pinDistance} from '../src/landmark-estimates.js';
const data=JSON.parse(await readFile(new URL('../reference-data/landmark-distance-estimates.json',import.meta.url),'utf8'));
const point=id=>data.points.find(p=>p.id===id);

test('landmark pins have valid coordinates for GPS and destination links',()=>{
  assert.equal(data.points.length,11);
  for(const landmark of data.points){
    assert.equal(pinDistance(landmark,landmark),0);
  }
  const mca=point('mca'),canteen=point('canteen');
  const distance=pinDistance(mca,canteen);
  assert.ok(Math.abs(distance-81.3)<0.1);
  assert.equal(pinDistance(canteen,mca),distance);
  assert.throws(()=>pinDistance(mca,{latitude:null,longitude:canteen.longitude}));
});
