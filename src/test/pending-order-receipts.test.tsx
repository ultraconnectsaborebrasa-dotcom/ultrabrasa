import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/integrations/supabase/client';
import { readPendingOrderReceipts, receiptOrderIds, usePendingOrderReceipts, type PendingReceipt } from '@/lib/pending-order-receipts';
import type { ReactNode } from 'react';

vi.mock('@/integrations/supabase/client',()=>({supabase:{from:vi.fn()}}));
function receipt(id:string,order_id:string|null,state='review'):PendingReceipt {
  return {id,order_id,state,message_id:id,phone:'5500000000000',request_id:null,storage_path:null,file_hash:null,transaction_id:null,evidence:{},reason:'',amount:10,received_at:'2026-12-27T00:00:00Z',reviewed_at:null,reviewed_by:null};
}
afterEach(()=>{cleanup();vi.clearAllMocks();});

describe('consultas compartilhadas de comprovantes por pedido',()=>{
  it('normaliza IDs, sem leitura de listas vazias',async()=>{
    expect(receiptOrderIds(['b','a','b',''])).toEqual(['a','b']);
    const read=vi.fn();
    expect(await readPendingOrderReceipts([],read)).toEqual(new Map());
    expect(read).not.toHaveBeenCalled();
  });
  it('agrupa dez cartões em uma única leitura, sem misturar pedidos ou estados',async()=>{
    const ids=Array.from({length:10},(_,i)=>'o'+i);
    const read=vi.fn(async()=>[receipt('r1','o1'),receipt('r2','o2','unverified'),receipt('paid','o1','confirmed'),receipt('other','other'),receipt('unlinked',null)]);
    const result=await readPendingOrderReceipts(ids,read);
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.get('o1')?.map(r=>r.id)).toEqual(['r1']);
    expect(result.get('o2')?.map(r=>r.id)).toEqual(['r2']);
    expect(result.size).toBe(2);
  });
  it('pagina os resultados agregados e limita a 100 por cartão como antes',async()=>{
    const rows=[...Array.from({length:105},(_,i)=>receipt('r'+i,'a')),receipt('second','b')];
    const read=vi.fn(async(_ids:string[],from:number,to:number)=>rows.slice(from,to+1));
    const result=await readPendingOrderReceipts(['a','b'],read);
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.get('a')).toHaveLength(100);
    expect(result.get('b')?.map(r=>r.id)).toEqual(['second']);
  });
  it('divide listas grandes em grupos seguros e propaga erros sem devolver resultado parcial',async()=>{
    const ids=Array.from({length:52},(_,i)=>'order-'+i);
    const read=vi.fn(async(_group:string[],_from:number,_to:number)=>[] as PendingReceipt[]);
    await readPendingOrderReceipts(ids,read);
    expect(read.mock.calls.map(call=>call[0].length)).toEqual([25,25,2]);
    read.mockRejectedValueOnce(new Error('rede fora'));
    await expect(readPendingOrderReceipts(ids,read)).rejects.toThrow('rede fora');
  });
  it('não consulta quando desativado e usa uma chamada ao abrir dez cartões',async()=>{
    const values=[receipt('r1','o1'),receipt('r2','o2')];
    const query={select:vi.fn(),in:vi.fn(),order:vi.fn(),range:vi.fn(),abortSignal:vi.fn().mockResolvedValue({data:values,error:null})};
    query.select.mockReturnValue(query);query.in.mockReturnValue(query);query.order.mockReturnValue(query);query.range.mockReturnValue(query);
    vi.mocked(supabase.from).mockReturnValue(query as never);
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
    const wrapper=({children}:{children:ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const ids=Array.from({length:10},(_,i)=>'o'+i);
    const {result,rerender,unmount}=renderHook(({enabled})=>usePendingOrderReceipts(ids,enabled),{wrapper,initialProps:{enabled:false}});
    expect(supabase.from).not.toHaveBeenCalled();
    rerender({enabled:true});
    await waitFor(()=>expect(result.current.byOrder?.get('o2')).toHaveLength(1));
    expect(supabase.from).toHaveBeenCalledTimes(1);
    expect(query.in).toHaveBeenCalledWith('state',['unverified','review']);
    expect(query.in).toHaveBeenCalledWith('order_id',receiptOrderIds(ids));
    rerender({enabled:false});
    unmount();client.clear();
  });
});
