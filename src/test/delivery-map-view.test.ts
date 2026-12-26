import {describe,it,expect} from 'vitest';
import {DEFAULT_DISTRICTS} from '@/lib/eunapolis-delivery';
import {boundsForMapPoints,cityMapConstraints,URBAN_CITY_BOUNDS,coverageBounds,insideContour,insideCoverage,shouldFitCityOnLoad,urbanFitPadding,districtOverlayAppearance,URBAN_MAP_STYLES} from '@/lib/delivery-map-view';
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
 it('mostra Sapucaeira até o final sem cortar topo ou base em telas largas',()=>{
   const y=(lat:number)=>0.5-Math.log((1+Math.sin(lat*Math.PI/180))/(1-Math.sin(lat*Math.PI/180)))/(4*Math.PI);
   const bounds=URBAN_CITY_BOUNDS;
   for(const [width,height] of [[880,620],[390,500],[1920,1080]] as const){
     const {minZoom,restrictionBounds}=cityMapConstraints(bounds,width,height);
     expect(Number.isInteger(minZoom)).toBe(true);
     const scale=256*2**minZoom;
     expect((y(bounds.south)-y(bounds.north))*scale).toBeLessThanOrEqual(height-24+1e-8);
     expect((bounds.east-bounds.west)/360*scale).toBeLessThanOrEqual(width-24+1e-8);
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
   expect(URBAN_CITY_BOUNDS).toEqual({north:-16.318,south:-16.400,west:-39.62,east:-39.55});
   expect(DEFAULT_DISTRICTS).toEqual(original);
 });
 it('desloca a vista para norte, dando folga a Sapucaeira e reduzindo a sobra abaixo de Vivendas',()=>{
   const previous=coverageBounds(DEFAULT_DISTRICTS)!;
   expect(URBAN_CITY_BOUNDS.north-previous.north).toBeCloseTo(.008,8);
   expect(URBAN_CITY_BOUNDS.south-previous.south).toBeCloseTo(.008,8);
   for(const [width,height] of [[900,560],[880,620],[390,500]] as const){
     const before=cityMapConstraints(previous,width,height);
     const after=cityMapConstraints(URBAN_CITY_BOUNDS,width,height);
     expect(after.minZoom).toBe(before.minZoom);
     expect(after.restrictionBounds.north).toBeGreaterThan(before.restrictionBounds.north);
     expect(after.restrictionBounds.south).toBeGreaterThan(before.restrictionBounds.south);
   }
 });
});
