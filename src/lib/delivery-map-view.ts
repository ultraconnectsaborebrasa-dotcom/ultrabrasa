import type { DeliveryDistrict, DistrictPoint } from './eunapolis-delivery';
export type MapBounds = {north:number;south:number;east:number;west:number};
export function validMapPoint(p:DistrictPoint):boolean {
  return Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180;
}
export function boundsForMapPoints(points:readonly DistrictPoint[]):MapBounds|null {
  const valid=points.filter(validMapPoint);
  if(!valid.length)return null;
  return {north:Math.max(...valid.map(p=>p.lat)),south:Math.min(...valid.map(p=>p.lat)),east:Math.max(...valid.map(p=>p.lng)),west:Math.min(...valid.map(p=>p.lng))};
}
/** Saved polygons define an operational view, not legal neighborhood boundaries. */
export function coverageBounds(districts:readonly DeliveryDistrict[],base?:DistrictPoint):MapBounds|null {
  const points=districts.flatMap(z=>z.contour);
  if(base&&validMapPoint(base))points.push(base);
  return boundsForMapPoints(points);
}
function mercatorY(lat:number):number {
  const sin=Math.sin(Math.max(-85,Math.min(85,lat))*Math.PI/180);
  return 0.5-Math.log((1+sin)/(1-sin))/(4*Math.PI);
}
/** Small margin around the urban footprint so pins on the border stay clickable. */
export function expandMapBounds(bounds:MapBounds,ratio=0.08,minPad=0.004):MapBounds {
  const latPad=Math.max((bounds.north-bounds.south)*ratio,minPad);
  const lngPad=Math.max((bounds.east-bounds.west)*ratio,minPad);
  return {
    north:Math.min(85,bounds.north+latPad),
    south:Math.max(-85,bounds.south-latPad),
    east:Math.min(180,bounds.east+lngPad),
    west:Math.max(-180,bounds.west-lngPad),
  };
}
/** Locks pan and minimum zoom to the city area (with small edge margin),
 * matching the viewport aspect ratio so wide screens still show the full city. */
export function cityMapConstraints(bounds:MapBounds,width:number,height:number):{restrictionBounds:MapBounds;minZoom:number} {
  const padded=expandMapBounds(bounds);
  const w=Math.max(200,width||400),h=Math.max(200,height||460);
  const pad=urbanFitPadding(w,h);
  const usableW=Math.max(120,w-pad*2),usableH=Math.max(120,h-pad*2);
  const latFrac=Math.max(1e-6,Math.abs(mercatorY(padded.south)-mercatorY(padded.north)));
  const lngFrac=Math.max(1e-6,(padded.east-padded.west)/360);
  const zoomLat=Math.log2(usableH/(256*latFrac));
  const zoomLng=Math.log2(usableW/(256*lngFrac));
  const fitZoom=Math.max(11,Math.min(16,Math.min(zoomLat,zoomLng)));
  const visLngSpan=(w*360)/(256*Math.pow(2,fitZoom));
  const visLatSpan=Math.max(padded.north-padded.south,(h/w)*visLngSpan*Math.cos(((padded.north+padded.south)/2)*Math.PI/180));
  const midLat=(padded.north+padded.south)/2,midLng=(padded.east+padded.west)/2;
  const halfLat=Math.max((padded.north-padded.south)/2,visLatSpan/2);
  const halfLng=Math.max((padded.east-padded.west)/2,visLngSpan/2);
  return {
    minZoom:Number(Math.max(11,fitZoom-0.05).toFixed(2)),
    restrictionBounds:{
      north:Math.min(85,midLat+halfLat),
      south:Math.max(-85,midLat-halfLat),
      east:Math.min(180,midLng+halfLng),
      west:Math.max(-180,midLng-halfLng),
    },
  };
}
function pointOnEdge(p:DistrictPoint,a:DistrictPoint,b:DistrictPoint):boolean{
  const cross=(p.lng-a.lng)*(b.lat-a.lat)-(p.lat-a.lat)*(b.lng-a.lng);
  return Math.abs(cross)<1e-10&&p.lat>=Math.min(a.lat,b.lat)-1e-9&&p.lat<=Math.max(a.lat,b.lat)+1e-9&&p.lng>=Math.min(a.lng,b.lng)-1e-9&&p.lng<=Math.max(a.lng,b.lng)+1e-9;
}
export function insideContour(p:DistrictPoint,polygon:readonly DistrictPoint[]):boolean {
  if(!validMapPoint(p)||polygon.length<3)return false;
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i]!,b=polygon[j]!;
    if(pointOnEdge(p,a,b))return true;
    if((a.lat>p.lat)!==(b.lat>p.lat)&&p.lng<(b.lng-a.lng)*(p.lat-a.lat)/(b.lat-a.lat)+a.lng)inside=!inside;
  }
  return inside;
}
export function insideCoverage(p:DistrictPoint,districts:readonly DeliveryDistrict[]):boolean{
  return districts.some(z=>insideContour(p,z.contour));
}
/** Refit only at startup, or once when the cloud catalog replaces the fallback. */
export function shouldFitCityOnLoad(previous:string,next:string,cityFocus:boolean):boolean{
  return !previous||(previous==='fallback'&&next==='saved'&&cityFocus);
}
/** Use the smallest viewport dimension: on a wide display the city is north–south,
 * so a horizontal-only margin unnecessarily shrinks the urban footprint. */
export function urbanFitPadding(width:number,height:number):number {
  return Math.max(8,Math.min(20,Math.round(Math.min(width||400,height||460)*.025)));
}
/** No mask or fill in view mode: streets remain visible even between districts. */
export function districtOverlayAppearance(visible:boolean,editing:boolean){
  return {visible:visible||editing,fillOpacity:editing ? .13 : 0,outlineOpacity:editing ? .95 : .82};
}
export const URBAN_MAP_STYLES=[
  {elementType:'geometry',stylers:[{color:'#161d25'}]},
  {elementType:'labels.text.fill',stylers:[{color:'#c9d0d8'}]},
  {elementType:'labels.text.stroke',stylers:[{color:'#14181e'},{weight:2}]},
  {featureType:'administrative.locality',elementType:'labels.text.fill',stylers:[{color:'#ffffff'}]},
  {featureType:'administrative.neighborhood',elementType:'labels',stylers:[{visibility:'on'}]},
  {featureType:'administrative.neighborhood',elementType:'labels.text.fill',stylers:[{color:'#eef2f6'}]},
  {featureType:'road',elementType:'labels.text.fill',stylers:[{color:'#e2e7ec'}]},
  {featureType:'road',elementType:'labels.text.stroke',stylers:[{color:'#151b22'},{weight:2}]},
  {featureType:'road.local',elementType:'geometry.fill',stylers:[{color:'#43505d'}]},
  {featureType:'road.local',elementType:'geometry.stroke',stylers:[{color:'#262e38'}]},
  {featureType:'road.local',elementType:'labels',stylers:[{visibility:'on'}]},
  {featureType:'road.arterial',elementType:'geometry.fill',stylers:[{color:'#627181'}]},
  {featureType:'road.highway',elementType:'geometry.fill',stylers:[{color:'#b49a65'}]},
  {featureType:'road.highway',elementType:'geometry.stroke',stylers:[{color:'#695937'}]},
  {featureType:'water',elementType:'geometry',stylers:[{color:'#182b39'}]},
  {featureType:'landscape.natural',elementType:'geometry',stylers:[{color:'#182129'}]},
  {featureType:'administrative.land_parcel',elementType:'labels',stylers:[{visibility:'off'}]},
  {featureType:'poi',stylers:[{visibility:'off'}]},
  {featureType:'transit',stylers:[{visibility:'off'}]},
];
