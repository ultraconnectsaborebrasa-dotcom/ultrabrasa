import { describe, expect, it } from 'vitest';
import { deliveryQrToken, isNightDeliveryQr, isDeliveryQrEligible } from '@/lib/delivery-qr';
describe('QR das entregas noturnas', () => {
  it('aceita somente o código de comanda, nunca telefone, endereço ou QR externo', () => {
    expect(deliveryQrToken('UBDEL1:550e8400-e29b-41d4-a716-446655440000')).toBe('550e8400-e29b-41d4-a716-446655440000');
    for (const value of ['https://site/pedido/1', 'UBDEL1:1', '5573999999999', 'Rua 1']) expect(deliveryQrToken(value)).toBeNull();
  });
  it('usa o início da noite às 16h na Bahia, não um turno antigo do sistema', () => {
    expect(isNightDeliveryQr({type:'Delivery',createdAt:Date.parse('2026-12-23T18:59:59Z'),kitchen:{number:1,shift:'night',shiftId:'antigo',openedAt:0}})).toBe(false);
    expect(isNightDeliveryQr({type:'Delivery',createdAt:Date.parse('2026-12-23T19:00:00Z')})).toBe(true);
  });
  it('inclui marmitas de entrega com observação geral ou no item também no almoço', () => {
    const base = {type:'Delivery',createdAt:Date.parse('2026-12-23T14:00:00Z'),items:[{name:'Marmita completa',qty:1}]};
    expect(isDeliveryQrEligible({...base,note:'Sem salada'})).toBe(true);
    expect(isDeliveryQrEligible({...base,items:[{name:'Marmita completa',qty:1,note:'Sem arroz'}]})).toBe(true);
    expect(isDeliveryQrEligible(base)).toBe(false);
    expect(isDeliveryQrEligible({...base,note:'Marmita do Dia — cardápio público — pedido C1715 · Pagamento: Pix'})).toBe(false);
    expect(isDeliveryQrEligible({...base,note:'Pagamento: Pix · Origem: BOT AUTOMÁTICO · Levar a maquininha de cartão'})).toBe(false);
    expect(isDeliveryQrEligible({...base,note:'Sem salada',type:'Retirada'})).toBe(false);
    expect(isDeliveryQrEligible({...base,note:'Sem cebola',items:[{name:'Lanche',qty:1}]})).toBe(false);
  });
  it('inclui marmita com refrigerante mesmo sem observação, sem incluir bebida sozinha', () => {
    const base = {type:'Delivery',createdAt:Date.parse('2026-12-23T14:00:00Z'),items:[{name:'Marmita completa',qty:1},{name:'Guaraná 350 ml',qty:1}]};
    expect(isDeliveryQrEligible(base)).toBe(true);
    expect(isDeliveryQrEligible({...base,note:'Pagamento: Pix'})).toBe(true);
    expect(isDeliveryQrEligible({...base,items:[{name:'Marmita',qty:1},{name:'Coca-Cola',qty:0}]})).toBe(false);
    expect(isDeliveryQrEligible({...base,items:[{name:'Marmita',qty:1},{name:'Água',qty:1}]})).toBe(false);
    expect(isDeliveryQrEligible({...base,items:[{name:'Coca-Cola',qty:1}]})).toBe(false);
    expect(isDeliveryQrEligible({...base,type:'Retirada'})).toBe(false);
  });
  it('não inclui balcão ou mesa e aceita o horário da projeção de entrega', () => {
    expect(isNightDeliveryQr({type:'Balcão',createdAt:Date.parse('2026-12-23T22:00:00Z')})).toBe(false);
    expect(isNightDeliveryQr({created_at:'2026-12-23T22:00:00Z'})).toBe(true);
    expect(isNightDeliveryQr({created_at:'inválido'})).toBe(false);
  });
});
