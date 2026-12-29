import { appendContourPoint, canSaveContours, changeDistrictContour, undoContourPoint } from '@/lib/district-contour-edit';
import { DEFAULT_DISTRICTS, neighborhoodKey, type DeliveryDistrict } from '@/lib/eunapolis-delivery';
import { boundsForMapPoints, cityMapConstraints, cityMapCenter, mapBoundsContains, urbanNavigationOptions, measuredUrbanMinimum, urbanMapFrame, shouldRecenterOnResize, URBAN_CITY_BOUNDS, insideCoverage, shouldFitCityOnLoad, urbanFitPadding, districtOverlayAppearance, URBAN_MAP_STYLES, validMapPoint, type MapBounds } from '@/lib/delivery-map-view';
import { useDistrictCatalog, useSaveDistricts } from '@/lib/delivery-district-cloud';
import { courierMapColor, courierColorText } from '@/lib/courier-map-color';
import { toast } from 'sonner';
import { addressText } from '@/lib/delivery';
import { useEffect, useRef, useState } from 'react';
import { Check, Crosshair, Layers, LoaderCircle, MapPinned, Lock, LockOpen, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { deliveryCoordinates, deliveryMarmitaQuantity, isCourierAvailable, type Courier, type Delivery } from '@/lib/delivery';
import { decodeRoutePolyline, isCourierLocationStale, type CourierLiveLocation, type DeliveryBase, type DeliveryRouteCalculation } from '@/lib/courier-operations';

type GoogleApi = any;
type MarkerEntry = {marker:GoogleApi; position:{lat:number;lng:number}; title:string; signature:string; onClick?:(()=>void)|undefined; onDragEnd?:((position:{latitude:number;longitude:number})=>void)|undefined};
export type DeliveryMapFocus = { type: 'all' | 'base' | 'courier' | 'delivery' | 'district'; districtId?: string; neighborhood?: string; courierId?: string | undefined; deliveryId?: string | undefined; token: number };
export type DeliveryLocationDraft = { deliveryId: string; latitude: number; longitude: number; touched: boolean };
let mapsLoader: Promise<GoogleApi> | null = null;

function loadGoogleMaps(): Promise<GoogleApi> {
  if (window.google?.maps) return Promise.resolve(window.google);
  if (mapsLoader) return mapsLoader;
  const key = import.meta.env['VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY'];
  const channel = import.meta.env['VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID'];
  if (!key) return Promise.reject(new Error('A chave pública do Google Maps ainda não está configurada.'));
  mapsLoader = new Promise<GoogleApi>((resolve, reject) => {
    window.__ultrabrasaMapsReady = () => { if (window.google?.maps) resolve(window.google); else reject(new Error('O mapa não pôde ser iniciado.')); };
    window.gm_authFailure = () => reject(new Error('O Google Maps não autorizou este endereço. Configure uma chave própria para o domínio da loja.'));
    const script = document.createElement('script');
    const params = new URLSearchParams({ key, loading: 'async', callback: '__ultrabrasaMapsReady', language: 'pt-BR', region: 'BR' });
    if (channel) params.set('channel', channel);
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    script.async = true;
    script.onerror = () => reject(new Error('Não foi possível carregar o Google Maps. Verifique a conexão e a chave.'));
    document.head.appendChild(script);
  });
  return mapsLoader;
}

const tokenColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

function markerIcon(api: GoogleApi, kind: 'base' | 'courier' | 'circle', color: string, selected: boolean) {
  const foreground = tokenColor('primary-foreground');
  const drawing = kind === 'courier'
    ? `<g fill="none" stroke="${courierColorText(color)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="17" cy="43" r="7"/><circle cx="47" cy="43" r="7"/><path d="M17 43l10-15 10 15H17m20 0 7-18h-8m-13 3h11"/></g>`
    : `<g fill="none" stroke="${foreground}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15 29l17-13 17 13v21H15z"/><path d="M24 50V35h16v15M11 29h42"/></g>`;
  if (kind === 'circle') {
    const width = selected ? 50 : 42;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="64" viewBox="0 0 72 64"><path d="M36 3C19 3 6 15 6 30c0 14 14 21 30 31 16-10 30-17 30-31C66 15 53 3 36 3Z" fill="${(color.startsWith('hsl(')||color.startsWith('#')?color:tokenColor(color))}" stroke="#111820" stroke-width="3"/></svg>`;
    return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize: new api.maps.Size(width, width * 64 / 72), anchor: new api.maps.Point(width / 2, width * 59 / 72), labelOrigin: new api.maps.Point(width / 2, width * 29 / 72) };
  }
  const size = selected ? 49 : 42;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="${(color.startsWith('hsl(')||color.startsWith('#')?color:tokenColor(color))}" stroke="${tokenColor(selected ? 'warning' : 'background')}" stroke-width="${selected ? 5 : 3}"/>${drawing}</svg>`;
  return { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`, scaledSize: new api.maps.Size(size, size), anchor: new api.maps.Point(size / 2, size / 2), labelOrigin: new api.maps.Point(size / 2, kind === 'courier' ? size * .27 : 72) };
}

export function LiveDeliveryMap({ base, locations, deliveries, couriers, admin = false, orderNumbers, showMarmitas = true, route, focus, selectedDeliveryId, selectedDeliveryIds, editingLocation = null, savingLocation = false, onSelectCourier, onSelectDelivery, onDeliveryPositionChange, onSaveDeliveryPosition, onCancelDeliveryPosition, onContourEditingChange, onFocusDistrict }: {
  base: DeliveryBase | null;
  admin?: boolean;
  orderNumbers?: ReadonlyMap<string,number>;
  locations: CourierLiveLocation[];
  deliveries: Delivery[];
  couriers: Courier[];
  showMarmitas?: boolean;
  route: (DeliveryRouteCalculation & { routeId: string }) | null;
  focus?: DeliveryMapFocus | null;
  selectedDeliveryId?: string | null;
  selectedDeliveryIds?: string[];
  editingLocation?: DeliveryLocationDraft | null;
  savingLocation?: boolean;
  onSelectCourier?: (courierId: string) => void;
  onSelectDelivery?: (deliveryId: string) => void;
  onDeliveryPositionChange?: (position: { latitude: number; longitude: number }) => void;
  onSaveDeliveryPosition?: () => void;
  onCancelDeliveryPosition?: () => void;
  onContourEditingChange?: ((editing:boolean)=>void) | undefined;
  onFocusDistrict?: (districtId:string,neighborhood?:string)=>void;
}) {
  const config=useDistrictCatalog();
  const saveDistricts=useSaveDistricts();
  const [showContours,setShowContours]=useState(true);
  const [freeNavigation,setFreeNavigation]=useState(false);
  const freeNavigationRef=useRef(false);
  const cancelHomeFit=useRef<(()=>void)|null>(null);
  const homeFitting=useRef(false);
  const fittedMinimum=useRef<number|null>(null);
  const [contourDraft,setContourDraft]=useState<{revision:number; districts:DeliveryDistrict[]}|null>(null);
  const [contourBusy,setContourBusy]=useState(false);
  const [districtId,setDistrictId]=useState('distrito-1');
  const [drawMode,setDrawMode]=useState(false);
  const [pointCount,setPointCount]=useState(0);
  const [removeVertex,setRemoveVertex]=useState(0);
  const drawing=Boolean(admin&&contourDraft&&drawMode);
  const shownZones=contourDraft?.districts??config.districts;
  const selectedDistrict=contourDraft?.districts.find(z=>z.id===districtId);
  const shapes=useRef<any[]>([]);
  const contourRefs=useRef<any[]>([]);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<GoogleApi>(null);
  const markers = useRef(new Map<string,MarkerEntry>());
  const infoWindow=useRef<GoogleApi>(null);
  const infoKey=useRef<string|null>(null);
  const routeLineKey=useRef('');
  const lastRoute=useRef('');
  const [mapVersion,setMapVersion]=useState(0);
  const line = useRef<GoogleApi>(null);
  const fitted = useRef('');
  const lastFocus = useRef(-1);
  const editingCentered = useRef('');
  const [api, setApi] = useState<GoogleApi>(null);
  const [error, setError] = useState('');
  const editingDelivery = editingLocation ? deliveries.find(delivery => delivery.id === editingLocation.deliveryId) : undefined;

  useEffect(() => {
    let active = true;
    if (!base || !container.current) return;
    void loadGoogleMaps().then(google => {
      if (!active || !container.current) return;
      window.gm_authFailure = () => { if (active) setError('O Google Maps não autorizou este endereço. Configure uma chave própria para o domínio da loja.'); };
      const cityBounds=URBAN_CITY_BOUNDS;
      const {minZoom}=cityMapConstraints(cityBounds,container.current.clientWidth,container.current.clientHeight);
      map.current = new google.maps.Map(container.current, {
        center: cityMapCenter(cityBounds), zoom: minZoom, clickableIcons: false,
        mapTypeControl: false, streetViewControl: false, fullscreenControl: true, zoomControl: true,
        gestureHandling: window.matchMedia('(pointer: coarse)').matches ? 'cooperative' : 'greedy',
        ...urbanNavigationOptions(cityBounds,container.current.clientWidth,container.current.clientHeight,freeNavigationRef.current),
        maxZoom: 19, isFractionalZoomEnabled: true, backgroundColor:'#161d25',
        styles: URBAN_MAP_STYLES,
      });
      fitted.current='';fittedMinimum.current=null;lastFocus.current=-1;lastRoute.current='';
      infoWindow.current=new google.maps.InfoWindow({disableAutoPan:true});
      setApi(google);setMapVersion(v=>v+1);
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o mapa.'); });
    return () => { active = false;cancelHomeFit.current?.(); infoWindow.current?.close();infoWindow.current=null;infoKey.current=null;markers.current.forEach(entry=>{window.google?.maps.event.clearInstanceListeners(entry.marker);entry.marker.setMap(null);});markers.current.clear();line.current?.setMap(null);line.current=null;routeLineKey.current='';map.current=null; };
  }, [base?.id, base?.base_latitude, base?.base_longitude]);

  function stopHomeFit(){
    cancelHomeFit.current?.();
    cancelHomeFit.current=null;
    homeFitting.current=false;
  }
  function applyNavigationMode(free:boolean,reset=false){
    stopHomeFit();
    freeNavigationRef.current=free;
    setFreeNavigation(free);
    const instance=map.current,element=container.current;
    if(!instance||!element)return;
    const fractional=instance.get('isFractionalZoomEnabled')!==false;
    const options=urbanNavigationOptions(URBAN_CITY_BOUNDS,element.clientWidth,element.clientHeight,free,fractional);
    if(!reset){instance.setOptions({...options,minZoom:fittedMinimum.current??options.minZoom});return;}
    if(!element.clientWidth||!element.clientHeight)return;
    // Fit with no previous constraints. Lock only after the actual renderer confirms
    // what fits on this screen (including fractional/raster rounding and fullscreen).
    homeFitting.current=true;
    instance.setOptions({minZoom:0,restriction:null,scrollwheel:false});
    let listener:GoogleApi=null,timer:number|undefined;
    const cancel=()=>{listener?.remove();if(timer!==undefined)window.clearTimeout(timer);homeFitting.current=false;};
    cancelHomeFit.current=cancel;
    const finish=()=>{
      if(cancelHomeFit.current!==cancel||map.current!==instance)return;
      const visible=instance.getBounds()?.toJSON()??null;
      const zoom=measuredUrbanMinimum(URBAN_CITY_BOUNDS,element.clientWidth,element.clientHeight,instance.getZoom(),visible);
      fittedMinimum.current=zoom;
      const fittedCorrectly=visible&&mapBoundsContains(visible,URBAN_CITY_BOUNDS);
      cancel();cancelHomeFit.current=null;
      // Non-strict restriction will not silently zoom in to enforce its edges.
      instance.setOptions({...urbanNavigationOptions(URBAN_CITY_BOUNDS,element.clientWidth,element.clientHeight,freeNavigationRef.current,fractional),minZoom:zoom});
      if(!fittedCorrectly){instance.setCenter(cityMapCenter(URBAN_CITY_BOUNDS));instance.setZoom(zoom);}
    };
    listener=instance.addListener('idle',finish);
    // fitBounds can be a no-op when already at the exact framing.
    timer=window.setTimeout(finish,1800);
    instance.fitBounds(URBAN_CITY_BOUNDS,urbanFitPadding(element.clientWidth,element.clientHeight));
  }
  function restoreUrbanView(){applyNavigationMode(false,true);}
  function allowExternalFocus(bounds:MapBounds){
    if(homeFitting.current)applyNavigationMode(false);
    // Explicit selections never disable the area's minimum zoom or geographic limit.
    if(!freeNavigationRef.current&&!mapBoundsContains(URBAN_CITY_BOUNDS,bounds)){
      toast.info('Este ponto fica fora da área atendida. O mapa mantém o limite da cidade.');
    }
  }
  useEffect(()=>{
    if(!api||!map.current||!container.current)return;
    const element=container.current;
    const blockWheel=(event:WheelEvent)=>{
      if(!freeNavigationRef.current)event.stopImmediatePropagation();
    };
    element.addEventListener('wheel',blockWheel,{capture:true});
    return()=>element.removeEventListener('wheel',blockWheel,{capture:true});
  },[api,mapVersion]);

  useEffect(()=>{
    const element=container.current;
    if(!element)return;
    const layout=element.closest<HTMLElement>('[data-delivery-layout]');
    // Keep the frame viewport-sized even when the page uses document scrolling.
    const scroller=element.closest<HTMLElement>('main');
    const adjust=()=>{
      element.style.removeProperty('width');
      if(document.fullscreenElement){element.style.removeProperty('height');return;}
      const mainTop=scroller?Math.max(0,scroller.getBoundingClientRect().top+window.scrollY):0;
      const availableHeight=Math.min(scroller?.clientHeight??window.innerHeight,window.innerHeight-mainTop);
      if(layout&&window.matchMedia('(min-width: 1024px)').matches){
        const size=urbanMapFrame(availableHeight,8,layout.clientWidth-352);
        layout.style.setProperty('--delivery-map-width',size.width+'px');
        element.style.height=size.height+'px';
        return;
      }
      layout?.style.removeProperty('--delivery-map-width');
      if(window.matchMedia('(min-width: 768px)').matches){
        // Single column on tablets: keep the served-area shape, centered, instead of a wide frame.
        const size=urbanMapFrame(availableHeight,8,element.parentElement?.clientWidth??element.clientWidth);
        element.style.height=size.height+'px';element.style.width=size.width+'px';
      }else element.style.removeProperty('height');
    };
    const frame=window.requestAnimationFrame(adjust);
    window.addEventListener('resize',adjust);
    document.addEventListener('fullscreenchange',adjust);
    const observer=typeof ResizeObserver==='undefined'||!scroller?null:new ResizeObserver(adjust);
    if(scroller)observer?.observe(scroller);
    return()=>{observer?.disconnect();layout?.style.removeProperty('--delivery-map-width');window.cancelAnimationFrame(frame);window.removeEventListener('resize',adjust);document.removeEventListener('fullscreenchange',adjust);};
  },[mapVersion,Boolean(base),Boolean(error)]);
  useEffect(()=>{
    const instance=map.current,element=container.current;
    if(!api||!instance||!element)return;
    let previousSize='',previousMin=Number(instance.get('minZoom'));
    const apply=()=>{
      if(map.current!==instance||!element.clientWidth||!element.clientHeight)return;
      const fractional=instance.get('isFractionalZoomEnabled')!==false;
      const size=element.clientWidth+':'+element.clientHeight+':'+fractional;
      if(size===previousSize)return;
      previousSize=size;
      // Read the actual current minimum, since the user may have unlocked/relocked.
      previousMin=Number(instance.get('minZoom'))||previousMin;
      const wholeCity=homeFitting.current||shouldRecenterOnResize(instance.getZoom(),previousMin,false);
      if(wholeCity){restoreUrbanView();}
      else {
        const options=urbanNavigationOptions(URBAN_CITY_BOUNDS,element.clientWidth,element.clientHeight,freeNavigationRef.current,fractional);
        instance.setOptions(options);
        fittedMinimum.current=options.minZoom;
        previousMin=options.minZoom;
      }
    };
    apply();
    const listener=instance.addListener('isfractionalzoomenabled_changed',apply);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(apply);
    observer?.observe(element);
    const homeCenter=instance.addListener('idle',()=>{
      if(homeFitting.current||!shouldRecenterOnResize(instance.getZoom(),Number(instance.get('minZoom')),false))return;
      const center=instance.getCenter(),home=cityMapCenter(URBAN_CITY_BOUNDS);
      if(center&&(Math.abs(center.lat()-home.lat)>0.000005||Math.abs(center.lng()-home.lng)>0.000005))instance.setCenter(home);
    });
    return()=>{observer?.disconnect();api.maps.event.removeListener(listener);api.maps.event.removeListener(homeCenter);stopHomeFit();};
  },[api,mapVersion]);

  useEffect(()=>{onContourEditingChange?.(Boolean(contourDraft));return()=>onContourEditingChange?.(false);},[Boolean(contourDraft),onContourEditingChange]);
  function snapshotDraft(){
    if(!contourDraft)return null;
    return {...contourDraft,districts:contourDraft.districts.map(z=>{
      const shape=contourRefs.current.find(p=>p.id===z.id)?.polygon;
      return {...z,contour:shape?shape.getPath().getArray().map((p:any)=>({lat:p.lat(),lng:p.lng()})):z.contour};
    })};
  }
  function changeSelected(change:(z:DeliveryDistrict)=>Partial<Pick<DeliveryDistrict,'color'|'contour'>>){
    const snap=snapshotDraft();if(!snap)return;
    const districts=changeDistrictContour(snap.districts,districtId,change);
    setContourDraft({...snap,districts});
  }
  useEffect(()=>{
    if(!api||!map.current)return;
    const editing=Boolean(admin&&contourDraft);
    const appearance=districtOverlayAppearance(showContours,editing);
    if(!appearance.visible)return;
    contourRefs.current=[];
    for(const z of shownZones){
      const editable=editing&&!drawing&&z.id===districtId;
      const polygon=new api.maps.Polygon({map:map.current,paths:z.contour,fillColor:z.color,fillOpacity:appearance.fillOpacity,strokeColor:z.color,strokeOpacity:editable?0.8:0,strokeWeight:1.5,editable,clickable:editable});
      const pathLine=(points:any[])=>points.length>2?[...points,points[0]]:points;
      const border=new api.maps.Polyline({map:map.current,path:pathLine(z.contour),strokeOpacity:0,clickable:false,icons:[{icon:{path:'M 0,-1 0,1',strokeOpacity:appearance.outlineOpacity,strokeColor:z.color,scale:1.5},offset:'0',repeat:'9px'}]});
      shapes.current.push(polygon,border);contourRefs.current.push({id:z.id,polygon});
      if(z.contour.length){
       const center={lat:z.contour.reduce((a,p)=>a+p.lat,0)/z.contour.length,lng:z.contour.reduce((a,p)=>a+p.lng,0)/z.contour.length};
       const label=new api.maps.Marker({map:map.current,position:center,clickable:false,icon:{path:api.maps.SymbolPath.CIRCLE,scale:0},label:{text:z.name,color:z.color,fontSize:'11px',fontWeight:'bold'}});
       shapes.current.push(label);
      }
      if(editable){const path=polygon.getPath();setPointCount(path.getLength());
       for(const event of ['set_at','insert_at','remove_at'])path.addListener(event,()=>{const points=path.getArray();border.setPath(pathLine(points));setPointCount(points.length);});
       polygon.addListener('contextmenu',(event:any)=>{if(typeof event.vertex==='number'&&path.getLength()>3)path.removeAt(event.vertex);});
      }else if(editing&&z.id===districtId)setPointCount(z.contour.length);
      if(drawing&&z.id===districtId)z.contour.forEach((point,index)=>{const mark=new api.maps.Marker({map:map.current,position:point,clickable:false,label:{text:String(index+1),color:'#ffffff',fontSize:'10px'},icon:{path:api.maps.SymbolPath.CIRCLE,scale:6,fillColor:z.color,fillOpacity:1,strokeColor:'#fff',strokeWeight:1}});shapes.current.push(mark);});
    }
    return()=>{shapes.current.forEach(shape=>{api.maps.event.clearInstanceListeners(shape);if(shape.getPath)api.maps.event.clearInstanceListeners(shape.getPath());shape.setMap(null);});shapes.current=[];contourRefs.current=[];};
  },[api,mapVersion,shownZones,showContours,admin,Boolean(contourDraft),districtId,drawing,base?.id,base?.base_latitude,base?.base_longitude]);
  useEffect(()=>{
    if(!api||!map.current||!drawing||editingLocation)return;
    map.current.setOptions({draggableCursor:'crosshair'});
    const listener=map.current.addListener('click',(event:GoogleApi)=>{
      const lat=event.latLng?.lat(),lng=event.latLng?.lng();
      if(typeof lat!=='number'||typeof lng!=='number')return;
      try{changeSelected(z=>({contour:appendContourPoint(z.contour,{lat,lng})}));}catch(e){toast.error(e instanceof Error?e.message:'Ponto inválido');}
    });
    return()=>{api.maps.event.removeListener(listener);map.current?.setOptions({draggableCursor:null});};
  },[api,mapVersion,drawing,editingLocation,contourDraft,districtId]);
  async function commitContours(){const snap=snapshotDraft();if(!snap||!admin)return;if(!canSaveContours(snap.districts)){toast.error('Cada distrito precisa de 3 a 200 pontos.');return;}setContourBusy(true);try{await saveDistricts(snap.districts,snap.revision);setContourDraft(null);setDrawMode(false);toast.success('Contornos e cores salvos.');}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível salvar');}finally{setContourBusy(false);}}
  useEffect(() => {
    if (!api || !map.current || !editingLocation) return;
    map.current.setOptions({ draggableCursor: 'crosshair' });
    const listener = map.current.addListener('click', (event: GoogleApi) => {
      const latitude = event.latLng?.lat();
      const longitude = event.latLng?.lng();
      if (typeof latitude === 'number' && typeof longitude === 'number') onDeliveryPositionChange?.({ latitude, longitude });
    });
    return () => { api.maps.event.removeListener(listener); map.current?.setOptions({ draggableCursor: null }); };
  }, [api,mapVersion, editingLocation?.deliveryId, onDeliveryPositionChange]);

  useEffect(() => {
    if (!api || !map.current || !base) return;
    const seen = new Set<string>();
    const addMarker = (key:string,position: { lat: number; lng: number }, title: string, label: string, color: string, _scale: number, onClick?: () => void, selected = false, kind: 'circle' | 'base' | 'courier' = 'circle', onDragEnd?: (position: { latitude: number; longitude: number }) => void) => {
      if(!validMapPoint(position))return;
      seen.add(key);
      const signature=JSON.stringify([label,color,selected,kind,Boolean(onDragEnd)]);
      let entry=markers.current.get(key);
      const options=()=>({title,label:kind!=='base'?{text:label,color:color.startsWith('#')?courierColorText(color):tokenColor('primary-foreground'),fontWeight:'700',fontSize:'14px'}:null,zIndex:selected?20:kind==='courier'?10:1,draggable:Boolean(onDragEnd),icon:markerIcon(api,kind,color,selected)});
      if(!entry){
        const marker=new api.maps.Marker({map:map.current,position,...options()});
        entry={marker,position,title,signature};
        markers.current.set(key,entry);
        marker.addListener('click',()=>{
          const current=markers.current.get(key);if(!current)return;
          const content=document.createElement('div');content.style.cssText='color:#18202a;font-weight:600;font-size:13px;max-width:260px;white-space:normal;';
          content.textContent=current.title;
          infoWindow.current?.setContent(content);infoWindow.current?.open(map.current,marker);infoKey.current=key;
          current.onClick?.();
        });
        marker.addListener('dragend',()=>{
          const point=marker.getPosition(),current=markers.current.get(key);
          if(point&&current?.onDragEnd)current.onDragEnd({latitude:point.lat(),longitude:point.lng()});
        });
      }else{
        if(entry.position.lat!==position.lat||entry.position.lng!==position.lng){
          entry.marker.setPosition(position);entry.position=position;
        }
        if(entry.signature!==signature){
          entry.marker.setOptions(options());entry.signature=signature;
        }
        if(entry.title!==title){entry.marker.setTitle(title);if(infoKey.current===key){const content=document.createElement('div');content.className='delivery-map-info';content.textContent=title;infoWindow.current?.setContent(content);}}
        entry.title=title;
      }
      entry.onClick=onClick;entry.onDragEnd=onDragEnd;
    };
    const basePosition = { lat: base.base_latitude, lng: base.base_longitude };
    addMarker('base',basePosition, `BASE · ${base.base_address}`, 'B', 'success', 11, undefined, false, 'base');
    locations.forEach(location => {
      const driver = couriers.find(item => item.id === location.courier_id);
      if (!driver || !driver.active || driver.deleted_at || !isCourierAvailable(driver)) return;
      const assigned = deliveries.filter(delivery => delivery.courier_id === location.courier_id);
      const marmitas = assigned.reduce((total, delivery) => total + deliveryMarmitaQuantity(delivery), 0);
      const available = driver?.available_quantity;
      const stock = available === null || available === undefined ? 'carga não registrada' : `${available} marmita(s) disponível(is) para novas entregas`;
      addMarker(
        'courier:'+location.courier_id,{ lat: location.latitude, lng: location.longitude },
        `${location.name} · ${isCourierLocationStale(location.located_at) ? 'GPS DESATUALIZADO' : 'GPS AO VIVO'} · ${assigned.length} entrega(s) aberta(s)${showMarmitas ? ` · ${stock} · ${marmitas} marmita(s)` : ''} · atualizado ${new Date(location.located_at).toLocaleTimeString('pt-BR')}`,
        location.name.trim().charAt(0).toUpperCase() || '?',
        courierMapColor(location.courier_id,driver.map_color), 10,
        () => onSelectCourier?.(location.courier_id),
        focus?.type === 'courier' && focus.courierId === location.courier_id,
        'courier',
      );
    });
    const routeStops = new Map(route?.stops.map(stop => [stop.delivery_id, stop]) ?? []);
    const pointForDelivery = (delivery: Delivery) => {
      if (editingLocation?.deliveryId === delivery.id) return { latitude: editingLocation.latitude, longitude: editingLocation.longitude };
      const saved = deliveryCoordinates(delivery);
      if (saved) return saved;
      const routed = routeStops.get(delivery.id);
      if (routed) return { latitude: routed.latitude, longitude: routed.longitude };
      return null;
    };
    deliveries.forEach(delivery => {
      const point = pointForDelivery(delivery);
      if (!point) return;
      const available = !delivery.route_id && delivery.status === 'Pronto para entrega';
      const selected = delivery.id === selectedDeliveryId || selectedDeliveryIds?.includes(delivery.id) || delivery.id === editingLocation?.deliveryId;
      const editing = delivery.id === editingLocation?.deliveryId;
      addMarker(
        'delivery:'+delivery.id,{ lat: point.latitude, lng: point.longitude },
        `#${delivery.number} · ${delivery.customer} · ${editing ? 'PONTO EM CORREÇÃO · ' : available ? 'DISPONÍVEL · ' : ''}${showMarmitas && deliveryMarmitaQuantity(delivery) > 0 ? `${deliveryMarmitaQuantity(delivery)} marmita(s) · ` : ''}${delivery.status} · ${addressText(delivery.address)}`,
        orderNumbers?.has(delivery.id) ? String(orderNumbers.get(delivery.id)) : `#${delivery.number}`, editing ? 'destructive' : delivery.courier_id ? courierMapColor(delivery.courier_id,couriers.find(c=>c.id===delivery.courier_id)?.map_color) : available ? 'ember' : 'warning', available ? 8 : 6,
        !editingLocation ? () => onSelectDelivery?.(delivery.id) : undefined, selected, 'circle',
        editing ? onDeliveryPositionChange : undefined,
      );
    });
    for(const [key,entry] of markers.current){
      if(seen.has(key))continue;
      if(infoKey.current===key){infoWindow.current?.close();infoKey.current=null;}
      api.maps.event.clearInstanceListeners(entry.marker);entry.marker.setMap(null);markers.current.delete(key);
    }
    const path=route?.polyline?decodeRoutePolyline(route.polyline).map(p=>({lat:p.latitude,lng:p.longitude})).filter(validMapPoint):[];
    const lineKey=route?.polyline??'';
    if(routeLineKey.current!==lineKey){
      line.current?.setMap(null);line.current=null;routeLineKey.current=lineKey;
      if(path.length)line.current=new api.maps.Polyline({map:map.current,path,strokeWeight:4,strokeOpacity:.9,strokeColor:tokenColor('primary')});
    }
    // Never auto-fit on arriving orders or changing GPS positions.
    const fit=(bounds:MapBounds|null,zoom=16)=>{
      if(!bounds)return;
      allowExternalFocus(bounds);
      if(bounds.north===bounds.south&&bounds.east===bounds.west){
        map.current.panTo({lat:bounds.north,lng:bounds.east});map.current.setZoom(zoom);
      }else map.current.fitBounds(bounds,urbanFitPadding(container.current?.clientWidth??400,container.current?.clientHeight??460));
    };
    const reveal=(p:{lat:number;lng:number},zoom=16)=>{
      if(!validMapPoint(p))return;
      allowExternalFocus({north:p.lat,south:p.lat,east:p.lng,west:p.lng});
      map.current.panTo(p);map.current.setZoom(zoom);
    };
    const city=()=>restoreUrbanView();
    const focusChanged=Boolean(focus&&focus.token!==lastFocus.current);
    const routeChanged=Boolean(route&&lastRoute.current!==route.routeId);
    lastRoute.current=route?.routeId??'';
    const configKey=config.revision>0?'saved':'fallback';
    if(editingLocation){
      if(editingCentered.current!==editingLocation.deliveryId){
        reveal({lat:editingLocation.latitude,lng:editingLocation.longitude},17);
        editingCentered.current=editingLocation.deliveryId;
      }
    }else{
      editingCentered.current='';
      if(focusChanged&&focus){
        let applied=true;
        if(focus.type==='courier'){
          const loc=locations.find(l=>l.courier_id===focus.courierId);
          if(loc)reveal({lat:loc.latitude,lng:loc.longitude});else applied=false;
        }else if(focus.type==='delivery'){
          const delivery=deliveries.find(d=>d.id===focus.deliveryId);
          const point=delivery?pointForDelivery(delivery):null;
          if(point)reveal({lat:point.latitude,lng:point.longitude});else applied=false;
        }else if(focus.type==='base')reveal(basePosition,15);
        else if(focus.type==='district'){
          const zone=config.districts.find(z=>z.id===focus.districtId);
          if(zone){
            if(focus.neighborhood){
              const points=deliveries.filter(d=>neighborhoodKey(d.address.neighborhood)===neighborhoodKey(focus.neighborhood)).flatMap(d=>{const p=pointForDelivery(d);return p?[{lat:p.latitude,lng:p.longitude}]:[];}).filter(validMapPoint).filter(p=>insideCoverage(p,[zone]));
              if(points.length)fit(boundsForMapPoints(points));
              else {fit(boundsForMapPoints(zone.contour));toast.info('Sem entregas localizadas nesse bairro. Mostrando o distrito.');}
            }else fit(boundsForMapPoints(zone.contour));
          }
        }else if(routeChanged&&path.length){
          fit(boundsForMapPoints(path));
        }else city();
        if(applied)lastFocus.current=focus.token;
      }else if(shouldFitCityOnLoad(fitted.current,configKey,!focus||focus.type==='all')){
        city();
      }
      fitted.current=configKey;
    }
  }, [api,mapVersion, base, locations, deliveries, couriers, showMarmitas, route, focus, selectedDeliveryId, selectedDeliveryIds, orderNumbers, editingLocation, onSelectCourier, onSelectDelivery, onDeliveryPositionChange,config.districts,config.revision]);

  if (!base) return <p className="rounded-lg border p-4 text-sm text-muted-foreground">A base ainda não foi configurada.</p>;
  return <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-card p-2">
      <Button size="sm" variant={!freeNavigation&&(!focus||focus.type==='all')?'default':'outline'} disabled={!api||Boolean(error)||Boolean(contourDraft)||Boolean(editingLocation)} onClick={()=>{if(onFocusDistrict)onFocusDistrict('');else restoreUrbanView();}}><Crosshair size={15}/>Área atendida</Button>
      <Button size="sm" variant={freeNavigation?'secondary':'outline'} aria-pressed={freeNavigation} disabled={!api||Boolean(error)||(freeNavigation&&Boolean(contourDraft||editingLocation))} onClick={()=>applyNavigationMode(!freeNavigation)}>{freeNavigation?<Lock size={15}/>:<LockOpen size={15}/>} {freeNavigation?'Travar zoom do mouse':'Liberar zoom do mouse'}</Button>
      {onFocusDistrict&&<label className="min-w-40 flex-1 text-xs text-muted-foreground"><span className="sr-only">Localizar distrito ou bairro</span><select aria-label="Localizar distrito ou bairro" className="field w-full" disabled={!api||Boolean(error)||Boolean(contourDraft)||Boolean(editingLocation)} value={focus?.type==='district'?JSON.stringify([focus.districtId,focus.neighborhood??'']):''} onChange={e=>{if(!e.target.value){onFocusDistrict('');return;}const [id,bairro]=JSON.parse(e.target.value) as [string,string];onFocusDistrict(id,bairro||undefined);}}><option value="">Localizar distrito ou bairro</option>{config.districts.map(z=><optgroup key={z.id} label={z.name}><option value={JSON.stringify([z.id,''])}>Todo o {z.name}</option>{z.neighborhoods.map(n=><option key={n} value={JSON.stringify([z.id,n])}>{n}</option>)}</optgroup>)}</select></label>}
      <Button size="sm" variant={showContours?'secondary':'outline'} aria-pressed={showContours} disabled={Boolean(contourDraft)} onClick={()=>setShowContours(v=>!v)}><Layers size={15}/>{showContours?"Ocultar contornos":"Mostrar contornos"}</Button>{admin&&!contourDraft&&<Button size="sm" variant="outline" disabled={!config.revision||Boolean(editingLocation)||!api||Boolean(error)} onClick={()=>{setShowContours(true);setDrawMode(false);setContourDraft({revision:config.revision,districts:structuredClone(config.districts)});}}>Editar contornos</Button>}
    </div>
    {contourDraft&&selectedDistrict&&<section aria-label="Editor de contorno do distrito" className="space-y-2 rounded-lg border bg-card p-3">
     <div className="flex flex-wrap items-end gap-2"><label className="flex-1 text-xs">Distrito<select aria-label="Distrito do contorno" className="field mt-1" value={districtId} disabled={contourBusy} onChange={e=>{const snap=snapshotDraft();if(snap)setContourDraft(snap);setDistrictId(e.target.value);setRemoveVertex(0);setDrawMode(false);}}>{contourDraft.districts.map(z=><option key={z.id} value={z.id}>{z.name}</option>)}</select></label><label className="text-xs">Cor do distrito<input aria-label="Cor do distrito no mapa" className="block h-10 w-16" type="color" value={selectedDistrict.color} disabled={contourBusy} onChange={e=>changeSelected(()=>({color:e.target.value}))}/></label><span className="text-xs text-muted-foreground">{pointCount}/200 pontos</span></div>
     <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={drawing?'default':'outline'} disabled={contourBusy} onClick={()=>{changeSelected(()=>({contour:[]}));setDrawMode(true);}}>Desenhar novo contorno</Button>
      <Button size="sm" variant="outline" disabled={contourBusy||pointCount===0} onClick={()=>changeSelected(z=>({contour:undoContourPoint(z.contour)}))}>Desfazer último ponto</Button>
      <Button size="sm" variant="outline" disabled={contourBusy} onClick={()=>{changeSelected(()=>({contour:[]}));setDrawMode(true);}}>Limpar desenho</Button>
      <Button size="sm" variant={!drawing?'default':'outline'} disabled={contourBusy||pointCount<3} onClick={()=>{const snap=snapshotDraft();if(snap)setContourDraft(snap);setDrawMode(false);}}>Ajustar pontos</Button>
      <Button size="sm" variant="outline" disabled={contourBusy} onClick={()=>{changeSelected(z=>({contour:structuredClone(DEFAULT_DISTRICTS.find(d=>d.id===z.id)!.contour)}));setDrawMode(false);}}>Restaurar contorno inicial</Button>
     </div>
     {!drawing&&pointCount>3&&<div className="flex flex-wrap items-center gap-2"><label className="text-xs">Vértice <select aria-label="Vértice para remover" className="field w-24" value={Math.min(removeVertex,pointCount-1)} onChange={e=>setRemoveVertex(Number(e.target.value))}>{Array.from({length:pointCount},(_,i)=><option key={i} value={i}>{i+1}</option>)}</select></label><Button size="sm" variant="outline" disabled={contourBusy} onClick={()=>{changeSelected(z=>({contour:z.contour.filter((_,i)=>i!==Math.min(removeVertex,z.contour.length-1))}));setRemoveVertex(0);}}>Remover vértice</Button></div>}
     <p className="text-xs text-muted-foreground">{drawing?'Clique no mapa para adicionar pontos ao redor da área.':'Arraste vértices, use os pontos intermediários para inserir e clique com o botão direito em um vértice para remover.'} O distrito do pedido continua definido pelo bairro.</p>
     <div className="flex gap-2"><Button size="sm" disabled={contourBusy} onClick={()=>void commitContours()}>Salvar contornos e cores</Button><Button size="sm" variant="outline" disabled={contourBusy} onClick={()=>{setContourDraft(null);setDrawMode(false);}}>Descartar</Button></div>
    </section>}
    {editingLocation && editingDelivery && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary bg-primary/10 p-3" role="region" aria-label={`Correção do ponto do pedido ${editingDelivery.number}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Pencil size={17} /></span>
      <div className="min-w-52 flex-1"><b className="text-sm">Corrigindo o ponto do pedido #{editingDelivery.number}</b><p className="text-xs text-muted-foreground">Toque no local correto ou arraste o alfinete. O endereço escrito não muda.</p></div>
      <Button size="sm" variant="outline" disabled={savingLocation} onClick={onCancelDeliveryPosition}><X size={14} />Cancelar</Button>
      <Button size="sm" disabled={!editingLocation.touched || savingLocation} onClick={onSaveDeliveryPosition}>{savingLocation ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}{savingLocation ? 'Salvando…' : 'Salvar ponto'}</Button>
    </div>}
    {error ? <div role="alert" className="order-first grid h-[360px] place-items-center rounded-xl border bg-muted p-6 text-center md:h-[480px]"><div><MapPinned className="mx-auto mb-3 text-muted-foreground" /><p className="max-w-lg text-sm text-muted-foreground">{error}</p><p className="mt-2 text-xs text-muted-foreground">Os endereços e os botões para abrir a navegação continuam disponíveis.</p></div></div> : <div ref={container} className="order-first mx-auto h-[500px] w-full max-w-full overflow-hidden rounded-xl border border-border bg-[#161d25] shadow-sm md:h-[max(320px,calc(100dvh-270px))]" aria-label="Mapa da base, entregadores e entregas" />}
  </div>;
}

declare global {
  interface Window {
    google?: GoogleApi;
    __ultrabrasaMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}
