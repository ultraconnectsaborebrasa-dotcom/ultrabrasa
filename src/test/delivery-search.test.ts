import { describe, expect, it } from 'vitest';
import { emptyAddress, type Delivery } from '@/lib/delivery';
import { matchesDeliverySearch } from '@/lib/delivery-search';
import { customerObservation } from '@/lib/order-observation';

const delivery: Pick<Delivery, 'number' | 'customer' | 'address' | 'phone' | 'status'> = { number: 1387, customer: 'João da Silva', phone: '5573999960702', status: 'Entregue', address: { ...emptyAddress(), street: 'Rua São José', number: '25', neighborhood: 'Centro' } };
describe('consulta de entregas', () => {
  it('encontra nome sem exigir acento e permite várias palavras', () => expect(matchesDeliverySearch(delivery, 'joao silva')).toBe(true));
  it('encontra endereço', () => expect(matchesDeliverySearch(delivery, 'sao jose 25')).toBe(true));
  it('encontra telefone formatado', () => expect(matchesDeliverySearch(delivery, '(73) 99996-0702')).toBe(true));
  it('encontra pedido e motoboy', () => { expect(matchesDeliverySearch(delivery, '1387')).toBe(true); expect(matchesDeliverySearch(delivery, 'Daniel', 'Daniel')).toBe(true); });
  it('mantém concluídas pesquisáveis', () => expect(matchesDeliverySearch(delivery, 'entregue')).toBe(true));
  it('não mostra registros quando busca vazia ou não corresponde', () => { expect(matchesDeliverySearch(delivery, '')).toBe(false); expect(matchesDeliverySearch(delivery, 'Maria')).toBe(false); });
});
describe('observação sem metadados', () => {
  it('oculta os recados automáticos separados por linha ou barra', () => {
    expect(customerObservation('Origem: BOT AUTOMATICO!\nLevar a maquininha de cartão. | Pagamento na entrega: Cartão')).toBe('');
  });
  it('preserva somente a instrução humana junto dos recados automáticos', () => {
    expect(customerObservation('BOT AUTOMÁTICO · Levar maquininha · Sem cebola e tocar a campainha · Pagamento: Pix')).toBe('Sem cebola e tocar a campainha');
  });
  it('não apaga uma instrução humana que apenas menciona a maquininha', () => {
    expect(customerObservation('Não esquecer a maquininha, vou pagar no portão')).toBe('Não esquecer a maquininha, vou pagar no portão');
  });
  it('retira origem e pagamento sem apagar instrução do cliente', () => expect(customerObservation('Origem: BOT AUTOMÁTICO · Sem salada · Pagamento: Pix')).toBe('Sem salada'));
  it('não alerta pelo resumo automático do cardápio', () => expect(customerObservation('Marmita do Dia — cardápio público — pedido C1715 · Pagamento na entrega (pendente): Pix')).toBe(''));
});