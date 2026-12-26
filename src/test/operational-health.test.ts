import {describe,it,expect,vi} from 'vitest';
import {readAdminOperationalHealth,operationalHealthSchema} from '@/lib/operational-health';
import {fixture} from './operational-health-fixture';
describe('diagnóstico operacional protegido',()=>{
 it('não executa leitura privilegiada para caixa, operador, entregador ou função com erro',async()=>{
  const read=vi.fn(async()=>({data:fixture,error:null}));
  for(const role of [{data:false,error:null},{data:null,error:{message:'test'}}]){
   await expect(readAdminOperationalHealth(async()=>role,read)).rejects.toThrow('Somente o administrador');
  }
  expect(read).not.toHaveBeenCalled();
 });
 it('permite somente dados agregados validados para administrador',async()=>{
  const health={...fixture,secret:'must not leak',queues:{...fixture.queues,phone:'must not leak'}};
  const result=await readAdminOperationalHealth(async()=>({data:true,error:null}),async()=>({data:health,error:null}));
  expect(result).toEqual({status:'ok',health:fixture});
 });
 it('não inventa zeros se banco ou função não estiver disponível',async()=>{
  expect(await readAdminOperationalHealth(async()=>({data:true,error:null}),async()=>({data:null,error:{code:'PGRST202'}}))).toEqual({status:'not_configured'});
  expect(await readAdminOperationalHealth(async()=>({data:true,error:null}),async()=>({data:{queues:{}},error:null}))).toEqual({status:'unavailable'});
  expect(operationalHealthSchema.safeParse({...fixture,database:null,pdv:null,robot:null}).success).toBe(true);
 });
});
