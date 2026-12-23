export const maxCampusAccuracy = 50;
export const maxLandmarkDistance = 60;

export async function loadCampusPins() {
  const response = await fetch('reference-data/landmark-distance-estimates.json');
  if (!response.ok) throw new Error('Campus reference pins are unavailable.');
  const {points} = await response.json();
  return points.filter(point=>Number.isFinite(point.latitude)&&Number.isFinite(point.longitude));
}

export function requestCampusFix() {
  return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,
    {enableHighAccuracy:true,timeout:12000,maximumAge:0}));
}

export function closestCampusPin(points, fix) {
  let closest;
  for (const point of points) {
    const distance = pinDistance(point, fix);
    if (!closest || distance < closest.distance) closest = {point, distance};
  }
  return closest;
}

export function pinDistance(a, b) {
  if (![a.latitude,b.latitude,a.longitude,b.longitude].every(Number.isFinite)) throw new Error('Missing geographic coordinates.');
  const rad = x => x * Math.PI / 180;
  const lat1 = rad(a.latitude), lat2 = rad(b.latitude);
  const h = Math.sin((lat2-lat1)/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
