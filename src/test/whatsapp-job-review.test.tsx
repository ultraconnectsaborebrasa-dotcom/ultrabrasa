import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {WhatsAppJobReview} from '@/components/pdv/WhatsAppJobReview';
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
vi.mock('@/lib/confirm-action',()=>({confirmAction:vi.fn().mockResolvedValue(true)}));
vi.mock('sonner',()=>({toast:{success:vi.fn(),error:vi.fn()}}));
const job={id:'00000000-0000-0000-0000-000000000010',phone:'557300000001',kind:'text',state:'unknown',created_at:'2026-12-22T12:00:00Z',attempts:1,reviewed_at:null,outcome:'gateway',message_status:null,http_status:'503'};
let archived=false;
beforeEach(()=>{archived=false;rpc.mockReset();rpc.mockImplementation(async(name:string,args?:{_limit:number;_archived:boolean})=>{
 if(name==='wa_archive_job_review'){archived=true;return {data:true,error:null};}
 if(name==='wa_reconcile_job_reviews')return {data:1,error:null};
 const total=args?._archived?(archived?1:0):(archived?39:40);
 return {data:{total,items:args?._limit && (args._archived===archived)?[job]:[]},error:null};
});});
afterEach(cleanup);
describe('Painel de revisão',()=>{
 it('conta todos os registros sem baixar detalhes quando fechado',async()=>{
  render(<WhatsAppJobReview onOpenConversation={vi.fn()}/>);
  expect(await screen.findByText('Envios que precisam de revisão · 40')).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('wa_read_job_reviews',{_offset:0,_limit:0,_archived:false});
  fireEvent.click(screen.getByRole('button',{name:/Envios que precisam/}));
  expect(await screen.findByText(/Instabilidade do gateway/)).toBeTruthy();
  expect(rpc).toHaveBeenCalledWith('wa_read_job_reviews',{_offset:0,_limit:10,_archived:false});
  fireEvent.click(screen.getByRole('button',{name:'Próxima'}));
  await waitFor(()=>expect(rpc).toHaveBeenCalledWith('wa_read_job_reviews',{_offset:10,_limit:10,_archived:false}));
 });
 it('concilia e arquiva sem acionar qualquer método de envio',async()=>{
  render(<WhatsAppJobReview onOpenConversation={vi.fn()}/>);
  await screen.findByText('Envios que precisam de revisão · 40');
  fireEvent.click(screen.getByRole('button',{name:/Envios que precisam/}));
  await screen.findByText(/Instabilidade do gateway/);
  fireEvent.click(screen.getByRole('button',{name:'Conciliar status recebidos'}));
  await waitFor(()=>expect(rpc).toHaveBeenCalledWith('wa_reconcile_job_reviews'));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Arquivar revisado'})).not.toBeDisabled());
  fireEvent.click(screen.getByRole('button',{name:'Arquivar revisado'}));
  await waitFor(()=>expect(rpc).toHaveBeenCalledWith('wa_archive_job_review',{_id:job.id,_archive:true}));
  expect(await screen.findByText('Envios que precisam de revisão · 39')).toBeTruthy();
  expect(rpc.mock.calls.every(([name])=>['wa_read_job_reviews','wa_archive_job_review','wa_reconcile_job_reviews'].includes(name))).toBe(true);
 });
});
