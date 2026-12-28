import { beforeEach,describe,it,expect,vi } from 'vitest';
import { defaultBusiness } from '@/lib/whatsapp-business';
vi.mock('@/lib/whatsapp.server',()=>({gateway:vi.fn(),sendText:vi.fn(),sendTyping:vi.fn()}));
import {processFlowRuns,startKeywordFlow} from '@/lib/whatsapp-flows.server';
import {sendText,sendTyping} from '@/lib/whatsapp.server';
function fixture({enabled=true,closed=false,existing=false,transfer=false,typing=0,second=false,automatic=false}={}) {
 let claim=false;const updates:Record<string,unknown>[]=[];
 const step={kind:'text',text:'Olá!',path:'',delay:30,typing};
 const db={rpc:vi.fn(async()=>({data:claim?[]:(claim=true,[{id:'run',flow_id:'flow',phone:'5573000000000',started_by:'actor',automatic,step_index:0,steps:second?[step,step]:[step]}]),error:null})),from(table:string){const q={select:()=>q,eq:()=>q,is:()=>q,neq:()=>q,order:()=>q,limit:()=>q,update:(v:Record<string,unknown>)=>{updates.push(v);return q;},single:async()=>({data:table==='whatsapp_flows'?{enabled}:table==='whatsapp_settings'?{business:{...defaultBusiness,hours:[{day:2,lunchEnd:"14:20",nightStart:"16:00",nightEnd:"22:10"}],stockExhausted:closed},account_state:'ok',auto_reply_enabled:true}:{last_inbound_at:new Date().toISOString(),assigned_to:transfer?'other':automatic?null:'actor',automation_paused:false},error:null}),then:(resolve:(v:unknown)=>unknown)=>Promise.resolve({data:table==='whatsapp_messages'?(existing?[{id:'saved'}]:[]):null,error:null}).then(resolve)};return q;}};
 return {db:db as unknown as Parameters<typeof processFlowRuns>[0],updates};
}
beforeEach(()=>{vi.clearAllMocks();vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-15T15:00:00Z'));});
describe('Execução persistida de fluxos',()=>{
 it('envia e conclui uma etapa individual',async()=>{const f=fixture();vi.mocked(sendText).mockResolvedValue('wamid');await processFlowRuns(f.db);expect(sendText).toHaveBeenCalledTimes(1);expect(f.updates).toContainEqual(expect.objectContaining({state:'completed',step_index:1}));});
 it('agenda a próxima etapa sem enviá-la antecipadamente',async()=>{const f=fixture({second:true});await processFlowRuns(f.db);expect(sendText).toHaveBeenCalledTimes(1);expect(f.updates).toContainEqual(expect.objectContaining({state:'pending',step_index:1}));});
 it.each([{enabled:false},{closed:true},{transfer:true}])('interrompe sem enviar %j',async opts=>{const f=fixture(opts);await processFlowRuns(f.db);expect(sendText).not.toHaveBeenCalled();expect(f.updates).toContainEqual(expect.objectContaining({state:'cancelled'}));});
 it('sinaliza fluxo automático interrompido pelo estoque sem repetir mensagem',async()=>{
  const f=fixture({closed:true,automatic:true});await processFlowRuns(f.db);
  expect(sendText).not.toHaveBeenCalled();
  expect(f.updates).toContainEqual(expect.objectContaining({state:'cancelled'}));
  expect(f.updates).toContainEqual({attendance_status:'needs_reply'});
 });
 it('não conclui fluxo sem identificador do provedor',async()=>{
  const f=fixture();vi.mocked(sendText).mockResolvedValueOnce(undefined as never);
  await processFlowRuns(f.db);expect(f.updates).toContainEqual(expect.objectContaining({state:'unknown'}));
  expect(f.updates).not.toContainEqual(expect.objectContaining({state:'completed'}));
 });
 it('não repete envio existente',async()=>{const f=fixture({existing:true});await processFlowRuns(f.db);expect(sendText).not.toHaveBeenCalled();});
 it('falha ambígua exige conferência e não repete',async()=>{const f=fixture();vi.mocked(sendText).mockRejectedValueOnce(new Error('Conexão perdida'));await processFlowRuns(f.db);expect(sendText).toHaveBeenCalledTimes(1);expect(f.updates).toContainEqual(expect.objectContaining({state:'unknown'}));expect(sendTyping).not.toHaveBeenCalled();});
});

describe('Início por palavra-chave',()=>{
 it('salva uma única execução automática com identidade da mensagem',async()=>{
  let saved:unknown;const step={kind:'text',text:'Olá!',path:'',delay:30,typing:0};
  const db={from(table:string){const q={select:()=>q,eq:()=>q,in:()=>q,gte:()=>q,limit:()=>q,insert:(v:unknown)=>{saved=v;return q;},single:async()=>({data:table==='whatsapp_settings'?{business:{...defaultBusiness,hours:[{day:2,lunchEnd:'14:20',nightStart:'16:00',nightEnd:'22:10'}]},account_state:'ok',auto_reply_enabled:true}:{last_inbound_at:new Date().toISOString(),assigned_to:null,automation_paused:false},error:null}),then:(resolve:(v:unknown)=>unknown)=>Promise.resolve({data:table==='whatsapp_flows'?[{id:'12345678-1234-4234-8234-123456789abc',name:'Cardápio',enabled:true,keyword:'cardapio',steps:[step]}]:[],error:null}).then(resolve)};return q;}};
  expect(await startKeywordFlow(db as unknown as Parameters<typeof startKeywordFlow>[0],'5573000000000','wamid.in','CARDAPIO')).toBe(true);
  expect(saved).toEqual(expect.objectContaining({automatic:true,inbound_id:'wamid.in',flow_id:'12345678-1234-4234-8234-123456789abc'}));
 });
});
