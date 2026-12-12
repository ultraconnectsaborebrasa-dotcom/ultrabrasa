import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchSessionRecovery } from '@/lib/session-recovery';

const auth = vi.hoisted(() => ({ startAutoRefresh: vi.fn(), getSession: vi.fn(), signOut: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth } }));
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });

describe('retomada da conta móvel', () => {
  it('retoma ao desbloquear sem sair da conta e remove os listeners ao desmontar', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    auth.getSession.mockResolvedValue({ data: { session: {} } });
    const stop = watchSessionRecovery();
    expect(auth.getSession).not.toHaveBeenCalled();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(auth.startAutoRefresh).toHaveBeenCalledTimes(1);
    expect(auth.getSession).toHaveBeenCalledTimes(1);
    expect(auth.signOut).not.toHaveBeenCalled();
    stop(); window.dispatchEvent(new Event('focus'));
    expect(auth.getSession).toHaveBeenCalledTimes(1);
  });
  it('não desconecta na falha de rede e tenta novamente ao reconectar', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    auth.getSession.mockRejectedValueOnce(new Error('Sem rede')).mockResolvedValue({ data: { session: {} } });
    const stop = watchSessionRecovery();
    await Promise.resolve(); await Promise.resolve();
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    expect(auth.getSession).toHaveBeenCalledTimes(2);
    expect(auth.signOut).not.toHaveBeenCalled();
    stop();
  });
  it('não duplica renovação enquanto uma retomada está em andamento', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    auth.getSession.mockReturnValue(new Promise(() => {}));
    const stop = watchSessionRecovery();
    window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online'));
    expect(auth.getSession).toHaveBeenCalledTimes(1);
    stop();
  });
});