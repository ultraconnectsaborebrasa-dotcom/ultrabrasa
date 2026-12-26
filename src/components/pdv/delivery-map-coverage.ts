import type { DeliveryDistrict } from '@/lib/eunapolis-delivery';
/** One transparent overlay dims the complement of the UNION of saved polygons.
 * No tiles, requests or map credentials beyond the existing Google Maps instance.
 */
export function createCoverageShade(google:any,map:any,districts:readonly DeliveryDistrict[]){
  const overlay=new google.maps.OverlayView();
  let canvas:HTMLCanvasElement|null=null;
  let resize:ResizeObserver|null=null;
  overlay.onAdd=()=>{
    canvas=document.createElement('canvas');
    canvas.style.position='absolute';
    canvas.style.pointerEvents='none';
    canvas.setAttribute('aria-hidden','true');
    overlay.getPanes()?.overlayLayer.appendChild(canvas);
    if(typeof ResizeObserver!=='undefined'){
      resize=new ResizeObserver(()=>overlay.draw());
      resize.observe(map.getDiv());
    }
  };
  overlay.draw=()=>{
    const projection=overlay.getProjection();
    if(!canvas||!projection)return;
    const div=map.getDiv();
    const width=div.clientWidth,height=div.clientHeight;
    if(!width||!height)return;
    const topLeft=projection.fromContainerPixelToLatLng(new google.maps.Point(0,0));
    const origin=topLeft&&projection.fromLatLngToDivPixel(topLeft);
    if(!origin)return;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const pixelWidth=Math.round(width*dpr),pixelHeight=Math.round(height*dpr);
    if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
    if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
    canvas.style.width=width+'px';canvas.style.height=height+'px';
    canvas.style.left=origin.x+'px';canvas.style.top=origin.y+'px';
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.globalCompositeOperation='source-over';ctx.clearRect(0,0,width,height);
    ctx.fillStyle='rgba(9,12,16,0.88)';ctx.fillRect(0,0,width,height);
    ctx.globalCompositeOperation='destination-out';
    for(const district of districts){
      const points=district.contour.map(p=>projection.fromLatLngToDivPixel(new google.maps.LatLng(p.lat,p.lng))).filter(Boolean);
      if(points.length<3)continue;
      ctx.beginPath();
      points.forEach((point:any,i:number)=>i===0?ctx.moveTo(point.x-origin.x,point.y-origin.y):ctx.lineTo(point.x-origin.x,point.y-origin.y));
      ctx.closePath();ctx.fill();
    }
    ctx.globalCompositeOperation='source-over';
  };
  overlay.onRemove=()=>{resize?.disconnect();resize=null;canvas?.remove();canvas=null;};
  overlay.setMap(map);
  return ()=>overlay.setMap(null);
}
