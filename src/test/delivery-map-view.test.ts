import {describe,it,expect} from 'vitest';
import {DEFAULT_DISTRICTS} from '@/lib/eunapolis-delivery';
import {boundsForMapPoints,cityMapConstraints,cityMapCenter,mapBoundsContains,urbanNavigationOptions,measuredUrbanMinimum,urbanMapHeight,urbanMapFrame,cityMapAspectRatio,shouldRecenterOnResize,URBAN_CITY_BOUNDS,coverageBounds,insideContour,insideCoverage,shouldFitCityOnLoad,urbanFitPadding,districtOverlayAppearance,URBAN_MAP_STYLES} from '@/lib/delivery-map-view';
describe('visão operacional da cidade',()=>{
 it('enquadra todos os distritos mesmo sem pedidos ou entregadores',()=>{
  const bounds=coverageBounds(DEFAULT_DISTRICTS)!;
  expect(bounds.north).toBe(-16.326);expect(bounds.south).toBe(-16.408);
  expect(bounds.west).toBe(-39.62);expect(bounds.east).toBe(-39.55);
 });
 it('usa contornos editados e inclui a base sem depender do GPS',()=>{
  const base={lat:-16.42,lng:-39.57};
  const changed=DEFAULT_DISTRICTS.map((z,i)=>i===0?{...z,contour:[...z.contour,{lat:-16.30,lng:-39.58}]}:z);
  expect(coverageBounds(changed,base)).toMatchObject({north:-16.30,south:-16.42});
 });
 it('considera união de polígonos e deixa pontos externos consultáveis',()=>{
  expect(insideCoverage({lat:-16.363,lng:-39.57},DEFAULT_DISTRICTS)).toBe(true);
  expect(insideCoverage({lat:-16.25,lng:-39.5},DEFAULT_DISTRICTS)).toBe(false);
  expect(insideContour(DEFAULT_DISTRICTS[0]!.contour[0]!,DEFAULT_DISTRICTS[0]!.contour)).toBe(true);
  expect(insideContour({lat:0,lng:0},[{lat:1,lng:1},{lat:2,lng:2}])).toBe(false);
 });
 it('ignora coordenadas inválidas e suporta localização única',()=>{
  expect(boundsForMapPoints([{lat:NaN,lng:1}])).toBeNull();
  expect(boundsForMapPoints([{lat:-16.37,lng:-39.58}])).toEqual({north:-16.37,south:-16.37,east:-39.58,west:-39.58});
 });
 it('não muda a câmera após novas entregas ou atualizações GPS',()=>{
  expect(shouldFitCityOnLoad('','saved',true)).toBe(true);
  expect(shouldFitCityOnLoad('saved','saved',true)).toBe(false);
  expect(shouldFitCityOnLoad('fallback','saved',true)).toBe(false);
  expect(shouldFitCityOnLoad('fallback','saved',false)).toBe(false);
 });
 it('mantém nomes dos bairros e ruas e oculta pontos comerciais',()=>{
  expect(URBAN_MAP_STYLES).toContainEqual({featureType:'administrative.neighborhood',elementType:'labels',stylers:[{visibility:'on'}]});
  expect(URBAN_MAP_STYLES).toContainEqual({featureType:'road.local',elementType:'labels',stylers:[{visibility:'on'}]});
  expect(URBAN_MAP_STYLES).toContainEqual({featureType:'poi',stylers:[{visibility:'off'}]});
 });
});

describe('mapa urbano limpo',()=>{
 it('ajusta a margem pelo menor lado, sem recortar distritos em tela larga',()=>{
   expect(urbanFitPadding(1400,660)).toBe(17);
   expect(urbanFitPadding(390,650)).toBe(10);
   expect(urbanFitPadding(200,200)).toBe(8);
 });
 it('não produz preenchimento no modo normal, e oculta todos os contornos',()=>{
   expect(districtOverlayAppearance(true,false)).toMatchObject({visible:true,fillOpacity:0});
   expect(districtOverlayAppearance(false,false)).toMatchObject({visible:false,fillOpacity:0});
   expect(districtOverlayAppearance(false,true)).toMatchObject({visible:true,fillOpacity:.13});
 });
 it('mostra Sapucaeira até o final sem cortar topo ou base em telas largas',()=>{
   const y=(lat:number)=>0.5-Math.log((1+Math.sin(lat*Math.PI/180))/(1-Math.sin(lat*Math.PI/180)))/(4*Math.PI);
   const bounds=URBAN_CITY_BOUNDS;
   for(const [width,height] of [[880,620],[390,500],[1920,1080]] as const){
     const {minZoom,restrictionBounds}=cityMapConstraints(bounds,width,height);
     expect(minZoom).toBeGreaterThanOrEqual(0);
     const scale=256*2**minZoom;
     expect((y(bounds.south)-y(bounds.north))*scale).toBeLessThanOrEqual(height-2*urbanFitPadding(width,height)+1e-8);
     expect((bounds.east-bounds.west)/360*scale).toBeLessThanOrEqual(width-2*urbanFitPadding(width,height)+1e-8);
     expect(restrictionBounds.north).toBeGreaterThan(bounds.north);
     expect(restrictionBounds.south).toBeLessThan(bounds.south);
     expect((y(restrictionBounds.south)-y(restrictionBounds.north))*scale).toBeCloseTo(height,7);
     expect((restrictionBounds.east-restrictionBounds.west)/360*scale).toBeCloseTo(width,7);
   }
 });
 it('mantém afastamento mínimo no enquadramento completo, não na largura da tela',()=>{
   const narrow=cityMapConstraints(URBAN_CITY_BOUNDS,880,620);
   const wide=cityMapConstraints(URBAN_CITY_BOUNDS,1920,620);
   expect(wide.minZoom).toBeCloseTo(narrow.minZoom,8);
   expect(wide.restrictionBounds.east-wide.restrictionBounds.west).toBeGreaterThan(narrow.restrictionBounds.east-narrow.restrictionBounds.west);
 });
 it('contornos editados não mudam o enquadramento urbano',()=>{
   const original=structuredClone(DEFAULT_DISTRICTS);
   const edited=original.map(z=>({...z,contour:[{lat:0,lng:0},{lat:1,lng:0},{lat:1,lng:1}]}));
   expect(coverageBounds(edited)).not.toEqual(URBAN_CITY_BOUNDS);
   expect(URBAN_CITY_BOUNDS).toEqual({north:-16.311,south:-16.401,west:-39.63,east:-39.535});
   expect(DEFAULT_DISTRICTS).toEqual(original);
 });
 it('inclui a ponta norte, a ponta sul e os quatro distritos de referência',()=>{
   // Extremos dos contornos desenhados pela loja (Sapucaeira ao norte, Vivendas/Dinah Borges ao sul).
   const drawn={north:-16.3153,south:-16.3979,west:-39.6272,east:-39.5378};
   expect(mapBoundsContains(URBAN_CITY_BOUNDS,drawn)).toBe(true);
   expect(URBAN_CITY_BOUNDS.north-drawn.north).toBeGreaterThanOrEqual(0.004);
   // A base fica próxima da marcação, sem sobra grande abaixo dela.
   expect(drawn.south-URBAN_CITY_BOUNDS.south).toBeLessThanOrEqual(0.004);
   for(const [width,height] of [[916,447],[900,560],[880,620],[390,500],[1920,1080]] as const){
     const framing=cityMapConstraints(URBAN_CITY_BOUNDS,width,height);
     expect(mapBoundsContains(framing.restrictionBounds,URBAN_CITY_BOUNDS)).toBe(true);
   }
 });
});

describe('controle de navegação urbana',()=>{
 it('usa zoom fracionário mais próximo da área e fallback inteiro quando necessário',()=>{
   for(const [w,h] of [[880,620],[390,500],[1920,1080]] as const){
     const fine=cityMapConstraints(URBAN_CITY_BOUNDS,w,h);
     const coarse=cityMapConstraints(URBAN_CITY_BOUNDS,w,h,false);
     expect(fine.minZoom).toBeGreaterThanOrEqual(coarse.minZoom);
     expect(fine.minZoom-coarse.minZoom).toBeLessThan(1);
     expect(Number.isInteger(coarse.minZoom)).toBe(true);
     expect(mapBoundsContains(fine.restrictionBounds,URBAN_CITY_BOUNDS)).toBe(true);
   }
 });
 it('libera apenas a rodinha sem permitir afastamento além da área vermelha',()=>{
   const locked=urbanNavigationOptions(URBAN_CITY_BOUNDS,900,600,false);
   expect(locked.minZoom).toBeGreaterThan(10);
   expect(locked.restriction?.strictBounds).toBe(false);
   expect(locked.scrollwheel).toBe(false);
   expect(urbanNavigationOptions(URBAN_CITY_BOUNDS,900,600,true)).toEqual({...locked,scrollwheel:true});
   expect(urbanNavigationOptions(URBAN_CITY_BOUNDS,900,600,false)).toEqual(locked);
   expect(cityMapCenter(URBAN_CITY_BOUNDS).lat).toBeLessThan(URBAN_CITY_BOUNDS.north);
 });
 it('preserva o zoom enquanto o operador está aproximado ou com navegação livre',()=>{
   expect(shouldRecenterOnResize(13.5,13.5,false)).toBe(true);
   expect(shouldRecenterOnResize(16,13.5,false)).toBe(false);
   expect(shouldRecenterOnResize(13.5,13.5,true)).toBe(false);
   expect(shouldRecenterOnResize(undefined,13.5,false)).toBe(false);
 });
 it('distingue destino externo da área de operação sem depender dos distritos desenhados',()=>{
   expect(mapBoundsContains(URBAN_CITY_BOUNDS,{north:-16.35,south:-16.35,east:-39.58,west:-39.58})).toBe(true);
   expect(mapBoundsContains(URBAN_CITY_BOUNDS,{north:-16.25,south:-16.25,east:-39.58,west:-39.58})).toBe(false);
 });
});

describe('regressão: área vermelha sem corte',()=>{
 it('trava no zoom que o Google realmente enquadrou e nunca no zoom de uma vista cortada',()=>{
   const visible={north:-16.31,south:-16.42,east:-39.53,west:-39.65};
   expect(measuredUrbanMinimum(URBAN_CITY_BOUNDS,916,447,12.75,visible)).toBe(12.75);
   expect(measuredUrbanMinimum(URBAN_CITY_BOUNDS,916,447,14,{...visible,south:-16.39})).toBe(cityMapConstraints(URBAN_CITY_BOUNDS,916,447,false).minZoom);
   expect(measuredUrbanMinimum(URBAN_CITY_BOUNDS,916,447,14,{...visible,north:-16.34})).toBe(cityMapConstraints(URBAN_CITY_BOUNDS,916,447,false).minZoom);
 });
 it('aproveita a altura disponível abaixo do cabeçalho, inclusive na dimensão da captura',()=>{
   expect(urbanMapHeight(641,169)).toBe(456);
   expect(urbanMapHeight(900,240)).toBe(644);
   expect(urbanMapHeight(300,200)).toBe(320);
 });
 it('gives the desktop map the shape of the served area instead of a wide frame',()=>{
   const frame=urbanMapFrame(768,200,1300);
   expect(frame.height).toBe(552);
   expect(Math.abs(frame.width/frame.height-cityMapAspectRatio(URBAN_CITY_BOUNDS))).toBeLessThan(0.01);
   const fit=cityMapConstraints(URBAN_CITY_BOUNDS,frame.width,frame.height);
   const spanLng=fit.restrictionBounds.east-fit.restrictionBounds.west;
   expect(spanLng/(URBAN_CITY_BOUNDS.east-URBAN_CITY_BOUNDS.west)).toBeLessThan(1.12);
   const tight=urbanMapFrame(768,200,420);
   expect(tight.width).toBe(420);
   expect(tight.height).toBeLessThanOrEqual(552);
 });
});
