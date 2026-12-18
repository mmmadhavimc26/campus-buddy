export function pinDistance(a, b) {
  if (![a.latitude,b.latitude,a.longitude,b.longitude].every(Number.isFinite)) throw new Error('Missing geographic coordinates.');
  const rad = x => x * Math.PI / 180;
  const lat1 = rad(a.latitude), lat2 = rad(b.latitude);
  const h = Math.sin((lat2-lat1)/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 6371008.8 * 2 * Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
