import {describe,it,expect} from 'vitest';
import {DEFAULT_DISTRICTS} from '@/lib/eunapolis-delivery';
import {boundsForMapPoints,cityMapConstraints,coverageBounds,expandMapBounds,insideContour,insideCoverage,shouldFitCityOnLoad,urbanFitPadding,districtOverlayAppearance,URBAN_MAP_STYLES} from '@/lib/delivery-map-view';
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
 it('trava o mapa na área urbana com pequena folga nas bordas sem deixar afastar para fora da cidade',()=>{
   const bounds=coverageBounds(DEFAULT_DISTRICTS)!;
   const padded=expandMapBounds(bounds);
   expect(padded.north).toBeGreaterThan(bounds.north);
   expect(padded.south).toBeLessThan(bounds.south);
   expect(padded.east).toBeGreaterThan(bounds.east);
   expect(padded.west).toBeLessThan(bounds.west);
   expect(padded.north-bounds.north).toBeLessThan(0.01);
   const desktop=cityMapConstraints(bounds,880,620);
   expect(desktop.minZoom).toBeGreaterThanOrEqual(12.5);
   expect(desktop.restrictionBounds.north).toBeGreaterThanOrEqual(padded.north);
   expect(desktop.restrictionBounds.south).toBeLessThanOrEqual(padded.south);
   expect(desktop.restrictionBounds.east).toBeGreaterThanOrEqual(padded.east);
   expect(desktop.restrictionBounds.west).toBeLessThanOrEqual(padded.west);
   const mobile=cityMapConstraints(bounds,390,500);
   expect(mobile.minZoom).toBeGreaterThanOrEqual(12);
   expect(mobile.restrictionBounds.east-mobile.restrictionBounds.west).toBeLessThan(0.12);
 });
});
