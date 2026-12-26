import {describe,it,expect} from 'vitest';
import {patchCourierLocation,type CourierOperations} from '@/lib/courier-operations';
import {readFileSync} from 'node:fs';
const state:CourierOperations={base:null,current_courier_id:null,time_entries:[],locations:[{courier_id:'a',name:'A',latitude:-16,longitude:-39,accuracy_meters:12,located_at:'2026-12-26T12:00:00Z',consent_at:'2026-12-26T11:00:00Z'}]};
describe('performance operacional',()=>{
 it('atualiza somente o marcador autorizado, preservando ponto e base',()=>{
  const next=patchCourierLocation(state,{...state.locations[0],latitude:-16.1,located_at:'2026-12-26T12:00:05Z'});
  expect(next?.locations[0]?.latitude).toBe(-16.1);expect(next?.time_entries).toBe(state.time_entries);expect(state.locations[0]?.latitude).toBe(-16);
 });
 it('descarta GPS antigo e exige reconciliar motoristas desconhecidos ou sem consentimento',()=>{
  expect(patchCourierLocation(state,{...state.locations[0],located_at:'2026-12-26T11:59:00Z'})).toBe(state);
  expect(patchCourierLocation(state,{...state.locations[0],courier_id:'b'})).toBeUndefined();
  expect(patchCourierLocation(state,{...state.locations[0],consent_at:null})).toBeUndefined();
 });
 it('prioriza número comercial antes do limite e mantém a proteção do RPC',()=>{
  const sql=readFileSync('drizzle/migrations/0214_operation_performance.sql','utf8');
  expect(sql).toMatch(/page AS \(SELECT o FROM matched ORDER BY CASE WHEN numeric_only AND o->>'number'=/);
  expect(sql).toContain('LIMIT 25');
  expect(sql).toContain('REVOKE ALL ON FUNCTION public.read_delivery_board_scoped(boolean) FROM PUBLIC,anon');
  expect(sql).toContain("NOT coalesce(p_active_only,false) OR d.status NOT IN ('Entregue','Cancelado')");
 });
});
