import { type DeliveryDistrict, type DistrictPoint } from './eunapolis-delivery';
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
/** Fixed camera envelope around the store's hand-drawn districts: a small margin
 * above Sapucaeira and just below Vivendas Costa Azul / Dinah Borges. */
export const URBAN_CITY_BOUNDS:MapBounds = {north:-16.311,south:-16.401,west:-39.63,east:-39.535};
export function cityMapAspectRatio(bounds:MapBounds):number {
  return Math.max(1e-6,(bounds.east-bounds.west)/360)/Math.max(1e-6,Math.abs(mercatorY(bounds.south)-mercatorY(bounds.north)));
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
function latitudeAtMercatorY(y:number):number {
  return Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI;
}
/** Fit the entire city, including north and south; wide screens retain natural sides. */
export function cityMapConstraints(bounds:MapBounds,width:number,height:number,fractional=true):{restrictionBounds:MapBounds;minZoom:number} {
  const w=Math.max(40,width||400),h=Math.max(40,height||460);
  const padding=urbanFitPadding(w,h);
  const latFrac=Math.max(1e-6,Math.abs(mercatorY(bounds.south)-mercatorY(bounds.north)));
  const lngFrac=Math.max(1e-6,(bounds.east-bounds.west)/360);
  const zoomLat=Math.log2((h-padding*2)/(256*latFrac));
  const zoomLng=Math.log2((w-padding*2)/(256*lngFrac));
  // Fractional zoom is explicitly enabled on Google Maps. Round down to avoid clipping
  // a boundary because of floating point precision. Keep an integer fallback.
  const fitZoom=Math.min(19,zoomLat,zoomLng);
  const minZoom=Math.max(0,fractional?Math.floor(fitZoom*100)/100:Math.floor(fitZoom));
  const scale=256*2**minZoom;
  const centerY=(mercatorY(bounds.north)+mercatorY(bounds.south))/2;
  const centerLng=(bounds.east+bounds.west)/2;
  // The viewport is computed at the minimum zoom, not from individual polygons.
  return {
    minZoom,
    restrictionBounds:{
      north:latitudeAtMercatorY(centerY-h/(2*scale)),
      south:latitudeAtMercatorY(centerY+h/(2*scale)),
      east:centerLng+w*180/scale,
      west:centerLng-w*180/scale,
    },
  };
}
/** Use the projected midpoint so north and south have equal screen margins. */
export function cityMapCenter(bounds:MapBounds):DistrictPoint {
  return {lat:latitudeAtMercatorY((mercatorY(bounds.north)+mercatorY(bounds.south))/2),lng:(bounds.west+bounds.east)/2};
}
export function mapBoundsContains(outer:MapBounds,inner:MapBounds):boolean {
  return inner.north<=outer.north&&inner.south>=outer.south&&inner.east<=outer.east&&inner.west>=outer.west;
}
export function urbanNavigationOptions(bounds:MapBounds,width:number,height:number,free:boolean,fractional=true) {
  const {minZoom,restrictionBounds}=cityMapConstraints(bounds,width,height,fractional);
  // strictBounds can force a higher zoom to fit the restriction, cutting the city.
  // The minimum zoom and home-center guard enforce the intended overview instead.
  return {minZoom,restriction:{latLngBounds:restrictionBounds,strictBounds:false},scrollwheel:free};
}
/** Prefer the actual renderer's fit; if its reported viewport clips any side,
 * use the conservative integer level rather than locking a cropped camera. */
export function measuredUrbanMinimum(bounds:MapBounds,width:number,height:number,zoom:number|undefined,visible:MapBounds|null):number {
  return typeof zoom==='number'&&Number.isFinite(zoom)&&visible&&mapBoundsContains(visible,bounds)
    ? zoom : cityMapConstraints(bounds,width,height,false).minZoom;
}
/** On desktop, fit into the visible space beneath the actual toolbar/header. */
export function urbanMapHeight(viewportHeight:number,top:number):number {
  return Math.max(320,Math.floor(viewportHeight-Math.max(0,top)-16));
}
/** Desktop frame with the same shape as the served area, as tall as the screen allows,
 * so neither the north/south ends are cut nor the surroundings fill the sides. */
export function urbanMapFrame(viewportHeight:number,top:number,availableWidth:number,aspect=cityMapAspectRatio(URBAN_CITY_BOUNDS)):{width:number;height:number} {
  const tall=urbanMapHeight(viewportHeight,top);
  const width=Math.max(320,Math.min(Math.floor(availableWidth),Math.round(tall*aspect)));
  return {width,height:Math.max(320,Math.min(tall,Math.round(width/aspect)))};
}
/** Only a deliberate resize at whole-city scale recenters the camera. */
export function shouldRecenterOnResize(zoom:number|undefined,previousMin:number,free:boolean):boolean {
  return !free&&typeof zoom==='number'&&zoom<=previousMin+.015;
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
/** The fixed urban camera does not depend on the cloud catalog or live positions. */
export function shouldFitCityOnLoad(previous:string,_next:string,_cityFocus:boolean):boolean{
  return !previous;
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
