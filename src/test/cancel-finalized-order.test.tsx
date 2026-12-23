import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {CancelOrderButton} from '@/components/pdv/CancelOrderButton';
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
describe('cancelamento de venda finalizada',()=>{
 afterEach(cleanup);
 beforeEach(()=>rpc.mockReset().mockResolvedValue({error:null}));
 it('exige motivo e confirmação antes de cancelar sem enviar pagamentos',async()=>{
  const done=vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><CancelOrderButton orderId="finalizada" number={42} hadPayment label="Cancelar venda" onDone={done}/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Cancelar venda'}));
  expect(screen.getByRole('button',{name:'Confirmar cancelamento'})).toBeDisabled();
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Pedido duplicado'}});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar cancelamento'}));
  await waitFor(()=>expect(done).toHaveBeenCalledOnce());
  expect(rpc).toHaveBeenCalledExactlyOnceWith('close_pdv_order',{_id:'finalizada',_reason:'Pedido duplicado'});
 });
 it('mantém confirmação aberta quando o sistema recusa o cancelamento',async()=>{
  rpc.mockResolvedValue({error:{message:'Regularize a nota fiscal'}});
  const done=vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><CancelOrderButton orderId="finalizada" number={42} onDone={done}/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'Correção'}});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar cancelamento'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Confirmar cancelamento'})).toBeEnabled());
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(done).not.toHaveBeenCalled();
 });
});
