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
