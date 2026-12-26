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
  it('não solicita QR pela manhã sem observação nem para pedido de balcão',async()=>{
    expect(await receiptDeliveryQr('order',{type:'Delivery',createdAt:Date.parse('2026-12-23T14:00:00Z')})).toBeUndefined();
    expect(await receiptDeliveryQr('order',{type:'Balcão',createdAt:Date.parse('2026-12-23T22:00:00Z')})).toBeUndefined();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('gera QR para marmita com observação no almoço, mas não para observações automáticas',async()=>{
    mocks.rpc.mockResolvedValue({data:'UBDEL1:550e8400-e29b-41d4-a716-446655440000',error:null});
    const order={type:'Delivery',createdAt:Date.parse('2026-12-23T14:00:00Z'),items:[{name:'Marmita',qty:1}]};
    expect(await receiptDeliveryQr('order',{...order,note:'Sem feijão'})).toContain('<svg');
    expect(await receiptDeliveryQr('order',{...order,note:'Pagamento: Pix'})).toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it('gera QR com refrigerante e marmita mesmo sem observação',async()=>{
    mocks.rpc.mockResolvedValue({data:'UBDEL1:550e8400-e29b-41d4-a716-446655440000',error:null});
    const order={type:'Delivery',createdAt:Date.parse('2026-12-23T14:00:00Z'),items:[{name:'Marmita',qty:1},{name:'Coca-Cola',qty:1}]};
    expect(await receiptDeliveryQr('order',order)).toContain('<svg');
    expect(mocks.rpc).toHaveBeenCalledWith('issue_night_delivery_qr',{p_order_id:'order'});
  });
  it('não imprime código de um pedido antigo e não esconde falha de geração',async()=>{
    mocks.rpc.mockResolvedValueOnce({data:null,error:null}).mockResolvedValueOnce({data:null,error:{message:'Sem permissão'}});
    const order={created_at:'2026-12-23T22:00:00Z'};
    expect(await receiptDeliveryQr('order',order)).toBeUndefined();
    await expect(receiptDeliveryQr('order',order)).rejects.toThrow('Sem permissão');
  });
});
