import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReceiptReview, ReceiptReviewPanel } from '@/components/pdv/ReceiptReview';
import { supabase } from '@/integrations/supabase/client';
import { confirmAction, promptAction } from '@/lib/confirm-action';
import type { Database } from '@/integrations/supabase/types';

type Receipt = Database['public']['Tables']['payment_receipts']['Row'];
type Query = {
  select: () => Query;
  eq: (column?:string,value?:string) => Query;
  in: (column?:string,values?:string[]) => Query;
  order: () => Query;
  range: (from: number,to: number) => Promise<{ data: Receipt[]; error: null; count:number }>;
};

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(), rpc: vi.fn(), storage: { from: vi.fn() } },
}));
vi.mock('@/lib/confirm-action', () => ({ confirmAction: vi.fn(), promptAction: vi.fn() }));
vi.mock('@/components/pdv/ReceiptRegistration', () => ({ ReceiptRegistration: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

let rows: Receipt[] = [];
const receipt = (id: string, linked: boolean): Receipt => ({
  id,
  message_id: `message-${id}`,
  phone: '5573999999999',
  request_id: linked ? `request-${id}` : null,
  order_id: null,
  storage_path: null,
  file_hash: null,
  transaction_id: null,
  evidence: { isPixReceipt: false },
  state: 'review',
  reason: 'Arquivo recebido — verificar',
  amount: 19.9,
  received_at: '2026-11-22T03:00:00Z',
  reviewed_at: null,
  reviewed_by: null,
});

function query(): Query {
  let filtered=rows;
  const q: Query = {
    select: () => q,
    eq: (column?: string,value?: string) => { if(column==='state')filtered=filtered.filter(r=>r.state===value);return q; },
    in: (column?: string,values?: string[]) => { if(column==='state')filtered=filtered.filter(r=>values?.includes(r.state));return q; },
    order: () => q,
    range: async (from,to) => ({ data: filtered.slice(from,to+1), error: null,count:filtered.length }),
  };
  return q;
}

describe('Baixa em lote na conferência de comprovantes', () => {
  beforeEach(() => {
    rows = [receipt('r1', true), receipt('r2', true), receipt('r3', false)];
    vi.mocked(supabase.from).mockImplementation(() => query() as never);
    vi.mocked(supabase.rpc).mockReset().mockResolvedValue({ data: { confirmed: 2, amount: 39.8, skipped: [] }, error: null } as never);
    vi.mocked(confirmAction).mockReset().mockResolvedValue(true);
  });

  afterEach(cleanup);

  it('confirma todos os arquivos como Pix, incluindo os que não têm pedido vinculado', async () => {
    render(<ReceiptReview />);
    const button = await screen.findByRole('button', { name: 'Dar baixa em todos (3)' });
    fireEvent.click(button);

    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('confirm_receipt_payments_batch', { _ids: ['r1', 'r2', 'r3'], _method: 'Pix' }));
    expect(confirmAction).toHaveBeenCalledWith(expect.stringContaining('1 arquivo(s) sem pedido'), 'Dar baixa em todos');
    expect(screen.getByText(/1 arquivo\(s\) sem pedido serão apenas confirmados/)).toBeInTheDocument();
  });

  it('filtra antes de paginar e mantém os pendentes antigos acessíveis', async()=>{
    rows=[...Array.from({length:100},(_,i)=>({...receipt('paid'+i,true),state:'confirmed'})),...Array.from({length:104},(_,i)=>receipt('pending'+i,true))];
    render(<ReceiptReview/>);
    expect(await screen.findByRole('button',{name:'Dar baixa em todos (100)'})).toBeEnabled();
    expect(screen.getByText(/104 precisam de conferência/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Próxima'}));
    expect(await screen.findByRole('button',{name:'Dar baixa em todos (4)'})).toBeEnabled();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
  it('não conta arquivo arquivado como pendência e permite reabrir pelo histórico', async () => {
    rows=[{...receipt('archived',false),state:'archived'}];
    render(<ReceiptReview/>);
    expect(await screen.findByRole('button',{name:'Dar baixa em todos (0)'})).toBeDisabled();
    await waitFor(()=>expect(screen.queryByText(/precisam de conferência/)).not.toBeInTheDocument());
    fireEvent.change(screen.getByRole('combobox',{name:'Filtro de comprovantes'}),{target:{value:'archived'}});
    const reopen=await screen.findByRole('button',{name:'Reabrir conferência'});
    expect(screen.getByText('Arquivado — sem confirmação financeira')).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Conferir e dar baixa'})).not.toBeInTheDocument();
    fireEvent.click(reopen);
    await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith('reopen_archived_receipt',{_id:'archived'}));
  });
  it('arquiva arquivo sem vínculo sem invocar baixa Pix', async () => {
    rows=[receipt('file',false)];
    render(<ReceiptReview/>);
    fireEvent.click(await screen.findByRole('button',{name:'Arquivar sem confirmar'}));
    await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith('archive_unlinked_receipt',{_id:'file'}));
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
  });
  it('permite confirmar individualmente um arquivo sem pedido sem alterar vendas', async () => {
    rows = [receipt('r3', false)];
    vi.mocked(supabase.rpc).mockResolvedValue({ data: { withoutOrder: true, confirmed: true, amount: 0 }, error: null } as never);
    render(<ReceiptReview />);
    const button = await screen.findByRole('button', { name: 'Conferir e dar baixa' });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('confirm_receipt_without_order', { _id: 'r3', _method: 'Pix' }));
    expect(supabase.rpc).not.toHaveBeenCalledWith('confirm_receipt_payment', expect.anything());
  });
});

describe('consultas da conferência em cartões e painéis recolhidos',()=>{
  beforeEach(()=>{
    rows=[receipt('r1',true)];
    vi.clearAllMocks();
    vi.mocked(supabase.from).mockImplementation(()=>query() as never);
  });
  afterEach(()=>{cleanup();vi.useRealTimers();});
  it('não faz consultas próprias em cartões compartilhados e atualiza após divergência',async()=>{
    const refresh=vi.fn().mockResolvedValue(undefined);
    const linked={...receipt('r1',true),order_id:'o1'};
    vi.mocked(promptAction).mockResolvedValue('Pagamento não localizado');
    vi.mocked(supabase.rpc).mockResolvedValue({data:null,error:null} as never);
    render(<><ReceiptReview orderId="o1" viewOnly shared={{rows:[linked],refresh}}/><ReceiptReview orderId="o2" viewOnly shared={{rows:[],refresh}}/></>);
    expect(supabase.from).not.toHaveBeenCalled();
    expect(screen.queryByRole('button',{name:'Conferir e dar baixa'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Divergência'}));
    await waitFor(()=>expect(refresh).toHaveBeenCalledTimes(1));
    expect(supabase.rpc).toHaveBeenCalledWith('review_payment_receipt',{_id:'r1',_confirm:false,_reason:'Pagamento não localizado'});
    expect(supabase.from).not.toHaveBeenCalled();
  });
  it('pausa leituras ao recolher o painel e volta a ler imediatamente quando aberto',async()=>{
    vi.useFakeTimers();
    const {container}=render(<ReceiptReviewPanel title="Histórico" className="" summaryClassName=""/>);
    const details=container.querySelector('details')!;
    await act(async()=>{await vi.advanceTimersByTimeAsync(12000);});
    expect(supabase.from).not.toHaveBeenCalled();
    details.open=true;
    fireEvent(details,new Event('toggle'));
    await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
    expect(supabase.from).toHaveBeenCalledTimes(1);
    details.open=false;
    fireEvent(details,new Event('toggle'));
    await act(async()=>{await vi.advanceTimersByTimeAsync(12000);});
    expect(supabase.from).toHaveBeenCalledTimes(1);
    details.open=true;
    fireEvent(details,new Event('toggle'));
    await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
    expect(supabase.from).toHaveBeenCalledTimes(2);
  });
});
