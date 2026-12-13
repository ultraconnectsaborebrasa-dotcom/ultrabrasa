import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppManualOrderCard } from '@/components/pdv/WhatsAppManualOrderCard';

describe('pedido manual pelo WhatsApp', () => {
  afterEach(cleanup);
  it('preenche o nome do WhatsApp e telefone, sem inventar outros dados', () => {
    const build = vi.fn();
    render(<WhatsAppManualOrderCard phone="5573999990000" whatsappName="  Ana Elisa  " onBuildOrder={build} />);
    fireEvent.click(screen.getByRole('button', { name: 'Montar pedido' }));
    expect(build).toHaveBeenCalledWith({ phone: '5573999990000', customer: 'Ana Elisa', type: null, delivery: undefined, paymentLabel: '' });
  });
  it.each([undefined, null, '', 'ok tbem', '5573999990000'])('deixa o nome em branco quando o perfil não fornece nome válido: %s', (whatsappName) => {
    const build = vi.fn();
    render(<WhatsAppManualOrderCard phone="5573999990000" whatsappName={whatsappName} onBuildOrder={build} />);
    fireEvent.click(screen.getByRole('button', { name: 'Montar pedido' }));
    expect(build).toHaveBeenCalledWith({ phone: '5573999990000', customer: '', type: null, delivery: undefined, paymentLabel: '' });
  });
});
