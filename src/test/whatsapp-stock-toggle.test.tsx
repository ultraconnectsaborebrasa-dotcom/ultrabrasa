import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WhatsAppRobotToggle } from '@/components/pdv/WhatsAppRobotToggle';

const { autoReply, stockExhausted, temporaryStock } = vi.hoisted(() => ({ autoReply: vi.fn(), stockExhausted: vi.fn(), temporaryStock: vi.fn() }));
vi.mock('@/lib/whatsapp-robot-toggle.functions', () => ({ whatsappSetAutoReply: 'auto-reply', whatsappSetStockExhausted: 'stock-exhausted', whatsappSetTemporaryStock: 'temporary-stock' }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: string) => fn === 'auto-reply' ? autoReply : fn === 'temporary-stock' ? temporaryStock : stockExhausted }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('controles do robô e estoque esgotado', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it.each([
    { stockExhausted: false, circuitPaused: false },
    { stockExhausted: true, circuitPaused: false },
    { stockExhausted: false, circuitPaused: true },
  ])('desliga o robô em qualquer modo: %j', async (mode) => {
    const onChange = vi.fn();
    autoReply.mockResolvedValue({ enabled: false });
    render(<WhatsAppRobotToggle enabled {...mode} circuitReason="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Desligar robô do WhatsApp' }));
    await waitFor(() => expect(autoReply).toHaveBeenCalledWith({ data: { enabled: false } }));
    expect(onChange).toHaveBeenCalledWith({ enabled: false, stockExhausted: false, circuitPaused: false });
    expect(stockExhausted).not.toHaveBeenCalled();
  });

  it('religa o robô desligado', async () => {
    const onChange = vi.fn();
    autoReply.mockResolvedValue({ enabled: true });
    render(<WhatsAppRobotToggle enabled={false} stockExhausted={false} circuitPaused={false} circuitReason="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ligar robô do WhatsApp' }));
    await waitFor(() => expect(autoReply).toHaveBeenCalledWith({ data: { enabled: true } }));
    expect(onChange).toHaveBeenCalledWith({ enabled: true, stockExhausted: false, circuitPaused: false });
  });

  it('ativa somente o aviso para novos contatos e mantém o robô ligado', async () => {
    const onChange = vi.fn();
    stockExhausted.mockResolvedValue({ stockExhausted: true });
    render(<WhatsAppRobotToggle enabled={false} stockExhausted={false} circuitPaused={false} circuitReason="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ativar aviso de estoque esgotado' }));
    await waitFor(() => expect(stockExhausted).toHaveBeenCalledWith({ data: { enabled: true } }));
    expect(onChange).toHaveBeenCalledWith({ enabled: true, stockExhausted: true, circuitPaused: false });
    expect(autoReply).not.toHaveBeenCalled();
  });

  it('Ativar robô encerra o modo esgotado e restaura o fluxo normal', async () => {
    const onChange = vi.fn();
    autoReply.mockResolvedValue({ enabled: true });
    render(<WhatsAppRobotToggle enabled stockExhausted circuitPaused={false} circuitReason="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ativar robô do WhatsApp' }));
    await waitFor(() => expect(autoReply).toHaveBeenCalledWith({ data: { enabled: true } }));
    expect(onChange).toHaveBeenCalledWith({ enabled: true, stockExhausted: false, circuitPaused: false });
  });

  it('programa três horas separadamente do encerramento manual', async () => {
    const onChange = vi.fn();
    temporaryStock.mockResolvedValue({ stockExhausted: true, stockUntil: '2026-12-13T07:00:00Z' });
    render(<WhatsAppRobotToggle enabled stockExhausted={false} circuitPaused={false} circuitReason="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Estoque encerrado por 3 horas' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ enabled: true, stockExhausted: true, circuitPaused: false, stockUntil: '2026-12-13T07:00:00Z' }));
    expect(temporaryStock).toHaveBeenCalledTimes(1);
    expect(stockExhausted).not.toHaveBeenCalled();
  });
  it('troca o temporário por manual sem reabrir o atendimento', async () => {
    const onChange = vi.fn();
    stockExhausted.mockResolvedValue({ stockExhausted: true });
    render(<WhatsAppRobotToggle enabled stockExhausted stockUntil="2026-12-13T07:00:00Z" circuitPaused={false} circuitReason="" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Manter estoque encerrado até retomar manualmente' }));
    await waitFor(() => expect(stockExhausted).toHaveBeenCalledWith({ data: { enabled: true } }));
    expect(onChange).toHaveBeenCalledWith({ enabled: true, stockExhausted: true, circuitPaused: false });
  });

  it('mostra o bloqueio do WhatsApp e permite reativar o fluxo normal', async () => {
    const onChange = vi.fn();
    autoReply.mockResolvedValue({ enabled: true });
    render(<WhatsAppRobotToggle enabled stockExhausted={false} circuitPaused circuitReason="Configure a moeda da conta." onChange={onChange} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Configure a moeda da conta.');
    fireEvent.click(screen.getByRole('button', { name: 'Ativar robô do WhatsApp' }));
    await waitFor(() => expect(autoReply).toHaveBeenCalledWith({ data: { enabled: true } }));
    expect(onChange).toHaveBeenCalledWith({ enabled: true, stockExhausted: false, circuitPaused: false });
  });
});
