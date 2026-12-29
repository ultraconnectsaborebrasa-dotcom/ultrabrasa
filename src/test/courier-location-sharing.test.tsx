import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor, fireEvent, screen } from '@testing-library/react';
import { CourierLocationSharing } from '@/components/pdv/CourierLocationSharing';

const { rpc, data, createPair } = vi.hoisted(() => ({
  rpc: vi.fn().mockResolvedValue({ error: null }),
  createPair: vi.fn().mockImplementation(() => Promise.resolve({ code: 'a'.repeat(32), expiresAt: Date.now() + 300000 })),
  data: { current_courier_id: 'courier', locations: [], time_entries: [{ courier_id: 'courier', exit_at: null }] as { courier_id: string; exit_at: string | null }[] },
}));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data, error: null }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('@/lib/android-device.functions', () => ({ createAndroidDevicePair: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => createPair }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  data.locations = [];
  data.time_entries = [{ courier_id: 'courier', exit_at: null }];
});

function gps() {
  const get = vi.fn((success: (position: unknown) => void) => success({ timestamp: Date.now(), coords: { latitude: -16, longitude: -39, accuracy: 10 } }));
  const watch = vi.fn(() => 1);
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get, watchPosition: watch, clearWatch: vi.fn() } });
  return { get, watch };
}

function android(version = '1.7') {
  const assign = vi.fn();
  vi.stubGlobal('navigator', { geolocation: navigator.geolocation, userAgent: `UltraconnectEntregas/${version}` });
  vi.stubGlobal('window', { ...window, document, location: { assign } });
  return assign;
}

describe('Localização obrigatória durante o turno', () => {
  it('conecta o Android antes do ponto e ativa explicitamente quando a entrada abre', async () => {
    data.time_entries = [];
    const assign = android();
    const view = render(<CourierLocationSharing />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/android-login#courier-device=' + 'a'.repeat(32) + '&activate=0'));
    expect(screen.getByRole('button', { name: 'Desativar localização' })).toBeInTheDocument();
    data.time_entries = [{ courier_id: 'courier', exit_at: null }];
    view.rerender(<CourierLocationSharing />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/android-login#courier-device=' + 'a'.repeat(32) + '&activate=1'));
    expect(createPair).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Desativar localização' })).not.toBeInTheDocument();
    expect(screen.getByText(/Obrigatória até a saída/)).toBeInTheDocument();
    view.unmount();
    expect(assign).toHaveBeenCalledWith('/android-login#courier-gps=stop');
  });

  it('informa a continuidade do GPS em segundo plano apenas na v13 ou posterior', async () => {
    android('1.12.0');
    render(<CourierLocationSharing />);
    await screen.findByText(/durante o turno, mesmo em segundo plano/);
  });

  it('permite tentar novamente após falha de conexão automática', async () => {
    const assign = android();
    createPair.mockRejectedValueOnce(new Error('offline'));
    render(<CourierLocationSharing />);
    await screen.findByText('Não foi possível conectar. Confira a internet e toque em Ativar localização.');
    expect(assign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ativar localização' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/android-login#courier-device=' + 'a'.repeat(32) + '&activate=1'));
  });

  it('só permite desativar o Android depois da saída', async () => {
    android();
    const view = render(<CourierLocationSharing />);
    await waitFor(() => expect(createPair).toHaveBeenCalledOnce());
    expect(screen.queryByRole('button', { name: 'Desativar localização' })).not.toBeInTheDocument();
    data.time_entries = [{ courier_id: 'courier', exit_at: '2026-12-12T20:00:00Z' }];
    view.rerender(<CourierLocationSharing />);
    fireEvent.click(screen.getByRole('button', { name: 'Desativar localização' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('disable_courier_location'));
  });

  it('versões antigas orientam atualização e não enviam vínculo incompatível', async () => {
    android('1.6');
    render(<CourierLocationSharing />);
    await screen.findByText('Instale a versão atualizada do aplicativo para ativar a localização automaticamente, sem copiar códigos.');
    expect(createPair).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Copiar código' })).not.toBeInTheDocument();
  });

  it('solicita GPS de alta precisão sem depender de abrir o mapa', async () => {
    const { get, watch } = gps();
    render(<CourierLocationSharing />);
    await waitFor(() => expect(get).toHaveBeenCalledOnce());
    expect(get).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), expect.objectContaining({ enableHighAccuracy: true, maximumAge: 0 }));
    expect(watch).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), expect.objectContaining({ enableHighAccuracy: true, maximumAge: 0 }));
    expect(screen.queryByRole('button', { name: 'Desativar localização' })).not.toBeInTheDocument();
  });

  it('ignora uma pausa antiga salva no navegador quando o turno está aberto', async () => {
    localStorage.setItem('courier-gps-courier', 'off');
    const { get, watch } = gps();
    render(<CourierLocationSharing />);
    await waitFor(() => expect(get).toHaveBeenCalledOnce());
    expect(watch).toHaveBeenCalledOnce();
    expect(localStorage.getItem('courier-gps-courier')).toBeNull();
    expect(rpc).not.toHaveBeenCalledWith('disable_courier_location');
  });

  it('desativa pelo navegador somente depois da saída', async () => {
    data.time_entries = [{ courier_id: 'courier', exit_at: '2026-12-12T20:00:00Z' }];
    gps();
    render(<CourierLocationSharing />);
    const disable = await screen.findByRole('button', { name: 'Desativar localização' });
    fireEvent.click(disable);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('disable_courier_location'));
    expect(localStorage.getItem('courier-gps-courier')).toBe('off');
  });

  it('começa automaticamente quando o ponto abre, sem coletar antes', async () => {
    data.time_entries = [];
    const { get, watch } = gps();
    const view = render(<CourierLocationSharing />);
    await screen.findByRole('button', { name: 'Desativar localização' });
    expect(get).not.toHaveBeenCalled();
    expect(watch).not.toHaveBeenCalled();
    data.time_entries = [{ courier_id: 'courier', exit_at: null }];
    view.rerender(<CourierLocationSharing />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('update_courier_location', expect.objectContaining({ p_latitude: -16 })));
  });

  it('recupera envio com falha ao voltar a conexão e pede posição nova', async () => {
    rpc.mockResolvedValueOnce({ error: { message: 'offline' } });
    const { get } = gps();
    render(<CourierLocationSharing />);
    await screen.findByText('Sem conexão com a loja. Tentando reconectar automaticamente…');
    fireEvent(window, new Event('online'));
    await screen.findByText(/Atualizado às/);
    expect(get).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.filter(call => call[0] === 'update_courier_location')).toHaveLength(2);
  });

  it('não envia posições antigas como localização ao vivo', async () => {
    const { get } = gps();
    get.mockImplementation(success => success({ timestamp: Date.now() - 120000, coords: { latitude: -16, longitude: -39, accuracy: 10 } }));
    render(<CourierLocationSharing />);
    await waitFor(() => expect(get).toHaveBeenCalledOnce());
    expect(rpc).not.toHaveBeenCalled();
  });
});
