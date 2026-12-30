import {describe,it,expect} from 'vitest';
import {chatReadLimit,chatWindow,historyPage,CHAT_MAX_LIMIT} from '@/lib/bounded-history';
import {photoTarget,shouldOptimizeCatalogPhoto,optimizeCatalogPhoto} from '@/lib/catalog-photo-optimization';
describe('bounded history without loss',()=>{
 it('polls 101 rows rather than 500 by default and keeps chronological order',()=>{
  const data=Array.from({length:500},(_,i)=>500-i);
  const initial=chatWindow(data.slice(0,chatReadLimit(100)),100);
  expect(initial.messages).toEqual(Array.from({length:100},(_,i)=>401+i));
  expect(initial.hasOlder).toBe(true);
  expect(chatReadLimit(CHAT_MAX_LIMIT)).toBe(500);
  expect(chatWindow(data,500).messages).toEqual([...data].reverse());
 });
 it('all 1478 orders remain reachable in fixed 50-row pages, without omissions',()=>{
  const rows=Array.from({length:1478},(_,i)=>i);
  expect(historyPage(rows,0).pageCount).toBe(30);
  expect(Array.from({length:30},(_,p)=>historyPage(rows,p).rows).flat()).toEqual(rows);
  expect(historyPage(rows,99).rows).toHaveLength(28);
  expect(historyPage([],99)).toEqual({pageCount:1,currentPage:0,rows:[]});
 });
});
describe('new catalog photo optimization',()=>{
 it('preserves aspect ratio and does not upscale small images',()=>{
  expect(photoTarget(4000,3000)).toEqual({width:1800,height:1350});
  expect(photoTarget(2000,4000)).toEqual({width:900,height:1800});
  expect(photoTarget(700,700)).toBeNull();
 });
 it('only large JPEGs are eligible; preserves small originals and PNGs',async()=>{
  expect(shouldOptimizeCatalogPhoto({type:'image/jpeg',size:2000000})).toBe(true);
  expect(shouldOptimizeCatalogPhoto({type:'image/png',size:2000000})).toBe(false);
  const file=new File(['small'],'test.jpg',{type:'image/jpeg'});
  expect(await optimizeCatalogPhoto(file)).toBe(file);
 });
});
