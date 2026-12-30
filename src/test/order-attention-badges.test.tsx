import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderAttentionBadges } from '@/components/pdv/OrderAttentionBadges';

describe('avisos visíveis da comanda', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it('mostra o horário original e atualiza o tempo mesmo sem observação', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T15:14:00Z'));
    render(<OrderAttentionBadges createdAt={Date.parse('2026-12-25T15:00:00Z')} note="Levar maquininha · Pagamento: Cartão" items={[]}/>);
    expect(screen.getByText('12:00')).toBeVisible();
    expect(screen.getByText('Há 14 min')).toBeVisible();
    expect(screen.queryByText('Tem observação')).toBeNull();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText('Há 15 min')).toBeVisible();
    expect(screen.getByText('12:00')).toBeVisible();
  });
  it('mostra o horário de uma entrega com data textual sem inventar observações', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T15:14:00Z'));
    render(<OrderAttentionBadges createdAt="2026-12-25T14:00:00Z" items={[{name:'Marmita',qty:1,note:'Pagamento: Pix'}]}/>);
    expect(screen.getByText('11:00')).toBeVisible();
    expect(screen.getByText('Há 1h 14min')).toBeVisible();
    expect(screen.queryByText('Tem observação')).toBeNull();
  });
  it('avisa observação geral mesmo sem refrigerante', () => {
    render(<OrderAttentionBadges note="Entregar depois das 18h" items={[{ name: 'Marmita completa', qty: 1 }]} />);
    expect(screen.getByText('Tem observação')).toBeVisible();
    expect(screen.queryByText(/Tem refrigerante/)).toBeNull();
  });
  it('reconhece observação escrita somente em um item', () => {
    render(<OrderAttentionBadges items={[{ name: 'Ultra Burguer', qty: 1, note: 'Sem cebola' }]} />);
    expect(screen.getByText('Tem observação')).toBeVisible();
  });
  it('mostra refrigerantes e soma suas quantidades junto da observação', () => {
    render(<OrderAttentionBadges note="Não tocar a campainha" items={[{ name: 'Coca-Cola 350 ml', qty: 2 }, { name: 'Guaraná 1 L', qty: 1 }, { name: 'Marmita completa', qty: 3 }]} />);
    expect(screen.getByText('Tem observação')).toBeVisible();
    expect(screen.getByText('Tem refrigerante · 3 un.')).toBeVisible();
    expect(screen.getByText('2× Coca-Cola 350 ml · 1× Guaraná 1 L')).toBeVisible();
  });
  it('não ocupa espaço quando não há observação nem refrigerante', () => {
    const { container } = render(<OrderAttentionBadges note="   " items={[{ name: 'Água', qty: 1, note: ' ' }]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('não trata origem do robô e pagamento como observação', () => {
    const { container } = render(<OrderAttentionBadges note="Origem: BOT AUTOMÁTICO · Pagamento: Pix — aguardando pagamento" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('não trata Levar maquininha como observação', () => {
    const { container } = render(<OrderAttentionBadges note="Origem: BOT AUTOMÁTICO · Levar maquininha · Pagamento: Cartão" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it('destaca instruções reais junto dos metadados sem mostrar origem nem Levar maquininha no aviso', () => {
    render(<OrderAttentionBadges note="Origem: BOT AUTOMÁTICO · Levar maquininha · Pagamento: Cartão" items={[{ name: 'Hambúrguer', qty: 1, note: 'Sem cebola' }]} />);
    expect(screen.getByText('Tem observação')).toBeVisible();
    expect(screen.getByText('Hambúrguer: Sem cebola')).toBeVisible();
    expect(screen.queryByText(/Origem:/)).toBeNull();
    expect(screen.queryByText(/Levar maquininha/i)).toBeNull();
  });
  it('mostra os metadados do catálogo de forma discreta, sem alerta de observação', () => {
    render(<OrderAttentionBadges note="Catálogo digital — pedido C1838 · Pagamento na entrega (pendente): Crédito · Levar maquininha" items={[]}/>);
    expect(screen.getByText(/Catálogo digital — pedido C1838/)).toHaveClass('text-muted-foreground');
    expect(screen.queryByText('Tem observação')).toBeNull();
  });
  it('destaca somente o que o cliente escreveu após os metadados', () => {
    render(<OrderAttentionBadges note="Catálogo digital — pedido C1838 · Pagamento na entrega (pendente): Crédito · Levar maquininha · Sem cebola" items={[]}/>);
    expect(screen.getByText('Tem observação')).toBeVisible();
    expect(screen.getByText('Sem cebola')).toBeVisible();
    expect(screen.getByText(/Catálogo digital — pedido C1838/)).toHaveClass('text-muted-foreground');
  });
});
