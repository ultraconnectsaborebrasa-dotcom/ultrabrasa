import {describe,it,expect,vi} from 'vitest';
import {parseRecoveryWork,readRecoveryWork,runRecoveryWork} from '@/lib/operations-recovery';
import {readFileSync} from 'node:fs';
const idle={webhooks:false,flows:false,push:false,service_returns:false,jobs:false};
const all={webhooks:true,flows:true,push:true,service_returns:true,jobs:true};
const callbacks=()=>({recoverWebhooks:vi.fn(async()=>{}),prepareReturns:vi.fn(async()=>{}),processJobs:vi.fn(async()=>{}),processFlows:vi.fn(async()=>{}),processPush:vi.fn(async()=>{})});
describe('recuperação de automações sem consultas inúteis',()=>{
 it('não executa nenhum worker quando todas as filas estão vazias',async()=>{
  const c=callbacks();await runRecoveryWork(idle,c);for(const fn of Object.values(c))expect(fn).not.toHaveBeenCalled();
 });
 it('mantém a recuperação original em falha ou dados incompletos da consulta',async()=>{
  expect(parseRecoveryWork({jobs:false})).toEqual(all);
  expect(await readRecoveryWork(async()=>({data:idle,error:{code:'PGRST202'}}))).toEqual(all);
  expect(await readRecoveryWork(async()=>{throw Error('offline')})).toEqual(all);
  expect(await readRecoveryWork(async()=>({data:idle,error:null}))).toEqual(idle);
 });
 it('webhook recuperado ainda dispara tarefas dependentes e não perde push',async()=>{
  const c=callbacks();await runRecoveryWork({...idle,webhooks:true},c);
  for(const fn of Object.values(c))expect(fn).toHaveBeenCalledTimes(1);
  expect(c.recoverWebhooks.mock.invocationCallOrder[0]!).toBeLessThan(c.prepareReturns.mock.invocationCallOrder[0]!);
  expect(c.prepareReturns.mock.invocationCallOrder[0]!).toBeLessThan(c.processJobs.mock.invocationCallOrder[0]!);
 });
 it('retorno agendado processa os novos jobs mesmo que antes estivesse vazio',async()=>{
  const c=callbacks();await runRecoveryWork({...idle,service_returns:true},c);
  expect(c.prepareReturns).toHaveBeenCalledOnce();expect(c.processJobs).toHaveBeenCalledOnce();expect(c.processPush).not.toHaveBeenCalled();
 });
 it('falha de uma fila não impede a recuperação das demais',async()=>{
  const c=callbacks();c.recoverWebhooks.mockRejectedValueOnce(Error('test'));c.processPush.mockRejectedValueOnce(Error('test'));
  await expect(runRecoveryWork(all,c)).rejects.toThrow('Recovery tasks failed');
  expect(c.processJobs).toHaveBeenCalledOnce();expect(c.processFlows).toHaveBeenCalledOnce();
 });
 it('inclui recuperação de leases, fechamento temporário e expiração de push',()=>{
  const sql=readFileSync('docs/operational-monitoring.sql','utf8');
  expect(sql).toContain("state='running' AND lease_until<now()");
  expect(sql).toContain("state='sending' AND updated_at<now()-interval '5 minutes'");
  expect(sql).toContain('stock_exhausted_until<=now()');
  expect(sql).toContain("public.courier_push_jobs WHERE state='pending'");
  expect(sql).toContain("created_at<now()-interval '15 days'");
  expect(sql).toContain('SECURITY INVOKER');
  for(const name of ['ultrabrasa_read_recovery_work_v1','ultrabrasa_read_operational_health_v1']){
   expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${name}() FROM PUBLIC, anon, authenticated`);
   expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${name}() TO service_role`);
  }
 });
});
