import { beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmAction } from '@/lib/confirm-action';
import { confirmIndividualDelivery } from '@/lib/manual-delivery-completion';

vi.mock('@/lib/confirm-action', () => ({ confirmAction: vi.fn() }));
const delivery = { id: 'delivery-1', number: 575, customer: 'Cliente', status: 'Em rota' as const };
describe('baixa individual de entrega pela loja', () => {
  beforeEach(() => vi.clearAllMocks());
  it('não conclui ao cancelar a confirmação', async () => {
    vi.mocked(confirmAction).mockResolvedValue(false);
    const complete = vi.fn();
    expect(await confirmIndividualDelivery(delivery, complete)).toBe(false);
    expect(complete).not.toHaveBeenCalled();
  });
  it('conclui somente o ID confirmado', async () => {
    vi.mocked(confirmAction).mockResolvedValue(true);
    const complete = vi.fn(async () => undefined);
    expect(await confirmIndividualDelivery(delivery, complete)).toBe(true);
    expect(complete.mock.calls).toEqual([['delivery-1']]);
  });
  it.each(['Entregue', 'Cancelado'] as const)('não reabre entrega %s', async status => {
    const complete = vi.fn();
    expect(await confirmIndividualDelivery({ ...delivery, status }, complete)).toBe(false);
    expect(complete).not.toHaveBeenCalled();
    expect(confirmAction).not.toHaveBeenCalled();
  });
});