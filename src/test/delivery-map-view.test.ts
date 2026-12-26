import {describe,it,expect} from 'vitest';
import {DEFAULT_DISTRICTS} from '@/lib/eunapolis-delivery';
import {boundsForMapPoints,cityMapAspectRatio,cityMapConstraints,URBAN_CITY_BOUNDS,coverageBounds,insideContour,insideCoverage,shouldFitCityOnLoad,urbanFitPadding,districtOverlayAppearance,URBAN_MAP_STYLES} from '@/lib/delivery-map-view';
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
  expect(shouldFitCityOnLoad('fallback','saved',true)).toBe(true);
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
 it('não aumenta os limites urbanos em telas largas ou no celular',()=>{
   for(const [width,height] of [[880,620],[390,500],[1920,1080]] as const){
     expect(cityMapConstraints(URBAN_CITY_BOUNDS,width,height).restrictionBounds).toEqual(URBAN_CITY_BOUNDS);
   }
 });
 it('usa proporção estreita para caber toda a cidade sem sobrar laterais',()=>{
   const bounds=URBAN_CITY_BOUNDS;
   const ratio=cityMapAspectRatio(bounds);
   expect(ratio).toBeGreaterThan(0.7);expect(ratio).toBeLessThan(0.9);
   for(const height of [500,640,1000]){
     const width=height*ratio;
     const {minZoom}=cityMapConstraints(bounds,width,height);
     const visibleLongitude=width*360/(256*2**minZoom);
     expect(visibleLongitude).toBeCloseTo(bounds.east-bounds.west,8);
   }
 });
 it('impede afastamento para além da largura da cidade mesmo em tela cheia',()=>{
   const {minZoom}=cityMapConstraints(URBAN_CITY_BOUNDS,1920,1080);
   expect(1920*360/(256*2**minZoom)).toBeLessThanOrEqual(URBAN_CITY_BOUNDS.east-URBAN_CITY_BOUNDS.west+1e-10);
 });
 it('contornos editados não mudam o enquadramento urbano',()=>{
   const original=structuredClone(DEFAULT_DISTRICTS);
   const edited=original.map(z=>({...z,contour:[{lat:0,lng:0},{lat:1,lng:0},{lat:1,lng:1}]}));
   expect(coverageBounds(edited)).not.toEqual(URBAN_CITY_BOUNDS);
   expect(URBAN_CITY_BOUNDS).toEqual({north:-16.326,south:-16.408,west:-39.62,east:-39.55});
   expect(DEFAULT_DISTRICTS).toEqual(original);
 });
});
