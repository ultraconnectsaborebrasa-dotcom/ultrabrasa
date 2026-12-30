import { describe, expect, it } from 'vitest';
import { customerObservation, replaceCatalogObservation, splitCatalogOrderNote } from '@/lib/order-observation';

const credit = 'Catálogo digital — pedido C1838 · Pagamento na entrega (pendente): Crédito · Levar maquininha';
describe('separação das observações do catálogo', () => {
  it('separa código, pagamento e maquininha sem gerar observação', () => {
    expect(splitCatalogOrderNote(credit)).toEqual({metadata: ['Catálogo digital — pedido C1838', 'Pagamento na entrega (pendente): Crédito', 'Levar maquininha'], observation: ''});
    expect(customerObservation(credit)).toBe('');
  });
  it('preserva integralmente as instruções do cliente após os dados automáticos', () => {
    const instruction = 'Sem cebola · Pagamento: quero dividir\nLevar maquininha';
    expect(customerObservation(credit + ' · ' + instruction)).toBe(instruction);
    expect(replaceCatalogObservation(credit + ' · Sem cebola', 'Sem tomate')).toBe(credit + ' · Sem tomate');
    expect(replaceCatalogObservation(credit + ' · Sem cebola', '')).toBe(credit);
    expect(replaceCatalogObservation(credit, '')).toBe(credit);
  });
  it('reconhece a marmita do dia, retirada, horário e troco', () => {
    expect(customerObservation('Marmita do Dia — cardápio público — pedido C1839 · Horário solicitado: 12:30 · Pagamento na retirada (pendente): Dinheiro · Troco para R$ 50.00')).toBe('');
    expect(customerObservation('Catálogo digital — pedido C1840 · Pagamento na entrega (pendente): Pix · Sem farofa')).toBe('Sem farofa');
  });
  it('mantém notas manuais e as referências escritas pelo cliente', () => {
    expect(splitCatalogOrderNote('Entregar na portaria · Sem salada')).toEqual({metadata: [], observation: 'Entregar na portaria · Sem salada'});
    expect(customerObservation('Entrega após 18h')).toBe('Entrega após 18h');
    expect(customerObservation('Origem: BOT AUTOMÁTICO · Levar maquininha · Pagamento: Cartão')).toBe('');
  });
});
