import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CourierColorControl } from '@/components/pdv/CourierColorControl';
import type { Courier } from '@/lib/delivery';
const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
vi.mock('sonner',()=>({toast:{error:vi.fn(),success:vi.fn()}}));
const courier:Courier={id:'a',name:'Carlos',phone:'',active:true,user_id:null,map_color:'#ef4444'};
afterEach(()=>{cleanup();rpc.mockReset();});
describe('cor personalizada do entregador',()=>{
 it('seleciona, salva e invalida a central sem acionar designação',async()=>{
  rpc.mockResolvedValue({error:null});
  const client=new QueryClient();
  const invalidate=vi.spyOn(client,'invalidateQueries');
  render(<QueryClientProvider client={client}><CourierColorControl courier={courier}/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Alterar cor de Carlos'}));
  fireEvent.click(screen.getByRole('button',{name:'Escolher cor #22c55e'}));
  fireEvent.click(screen.getByRole('button',{name:'Salvar cor'}));
  await waitFor(()=>expect(rpc).toHaveBeenCalledWith('set_delivery_courier_color',{p_courier_id:'a',p_color:'#22c55e'}));
  await waitFor(()=>expect(invalidate).toHaveBeenCalledWith({queryKey:['delivery-board']}));
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button',{name:'Alterar cor de Carlos'}));
  fireEvent.click(screen.getByRole('button',{name:'Cor automática'}));
  await waitFor(()=>expect(rpc).toHaveBeenCalledWith('set_delivery_courier_color',{p_courier_id:'a',p_color:null}));
 });
 it('não fecha a configuração quando o banco recusa a alteração',async()=>{
  rpc.mockResolvedValue({error:{message:'Sem permissão'}});
  render(<QueryClientProvider client={new QueryClient()}><CourierColorControl courier={courier}/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Alterar cor de Carlos'}));
  fireEvent.click(screen.getByRole('button',{name:'Salvar cor'}));
  await waitFor(()=>expect(rpc).toHaveBeenCalled());
  await waitFor(()=>expect(screen.getByRole('button',{name:'Salvar cor'})).toBeEnabled());
  expect(screen.getByRole('dialog')).toBeVisible();
 });
});
