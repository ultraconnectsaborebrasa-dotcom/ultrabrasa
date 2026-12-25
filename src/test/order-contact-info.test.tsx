import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderContactInfo } from '@/components/pdv/OrderContactInfo';
import { registerWhatsAppOpener } from '@/lib/whatsapp-open';

describe('WhatsApp da comanda', () => {
  afterEach(cleanup);
  it('abre a conversa interna do cliente sem enviar mensagem', () => {
    const open = vi.fn();
    const unregister = registerWhatsAppOpener(open);
    try {
      render(<OrderContactInfo phone="(73) 99999-1234" />);
      fireEvent.click(screen.getByRole('button', { name: 'Abrir WhatsApp (73) 99999-1234' }));
      expect(open).toHaveBeenCalledExactlyOnceWith('5573999991234');
    } finally { unregister(); }
  });
  it('mantém um único atalho quando o entregador relata pagamento', () => {
    render(<OrderContactInfo phone="5573999991234" claimedAt="2026-12-25T15:00:00Z" />);
    expect(screen.getByRole('status')).toHaveTextContent('Entregador avisou que o cliente falou que pagou');
    expect(screen.getByRole('status')).toHaveTextContent('confira o comprovante antes de dar baixa');
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
  it('fecha a janela de recebimento depois de abrir a conversa', () => {
    const close = vi.fn();
    const open = vi.fn();
    const unregister = registerWhatsAppOpener(open);
    try {
      render(<OrderContactInfo phone="5573999991234" onOpen={close} />);
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }));
      expect(open).toHaveBeenCalledOnce();
      expect(close).toHaveBeenCalledOnce();
    } finally { unregister(); }
  });
  it('preserva o aviso sem inventar telefone quando não há contato', () => {
    render(<OrderContactInfo claimedAt="2026-12-25T15:00:00Z" />);
    expect(screen.getByRole('status')).toBeVisible();
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('button')).toHaveTextContent('Telefone não cadastrado na comanda');
  });
});