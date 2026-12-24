import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc}}));
import { receiptDeliveryQr } from '@/services/deliveryQr';
beforeEach(()=>vi.clearAllMocks());
describe('QR impresso da entrega',()=>{
  it('gera SVG local do código privado do servidor para impressão e reimpressão',async()=>{
    mocks.rpc.mockResolvedValue({data:'UBDEL1:550e8400-e29b-41d4-a716-446655440000',error:null});
    const order={type:'Delivery',createdAt:Date.parse('2026-12-23T22:00:00Z')};
    expect(await receiptDeliveryQr('order',order)).toContain('<svg');
    expect(await receiptDeliveryQr('order',order)).toContain('<svg');
    expect(mocks.rpc).toHaveBeenCalledWith('issue_night_delivery_qr',{p_order_id:'order'});
  });
  it('não solicita QR pela manhã nem para pedido de balcão',async()=>{
    expect(await receiptDeliveryQr('order',{type:'Delivery',createdAt:Date.parse('2026-12-23T14:00:00Z')})).toBeUndefined();
    expect(await receiptDeliveryQr('order',{type:'Balcão',createdAt:Date.parse('2026-12-23T22:00:00Z')})).toBeUndefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('não imprime código de um pedido antigo e não esconde falha de geração',async()=>{
    mocks.rpc.mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({data:null,error:{message:'Sem permissão'}});
    const order={created_at:'2026-12-23T22:00:00Z'};
    expect(await receiptDeliveryQr('order',order)).toBeUndefined();
    await expect(receiptDeliveryQr('order',order)).rejects.toThrow('Sem permissão');
  });
});
