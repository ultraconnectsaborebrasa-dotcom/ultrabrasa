import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getState, replaceState, updateDraft } from '@/lib/pdv-store';
import { SellView } from '@/components/pdv/SellView';

vi.mock('@/lib/pdv-cloud', () => ({ useSyncStatus: () => 'live' }));
vi.mock('@/services/thermalPrinter', () => ({ printOrder: vi.fn(), printerPreferences: { autoPrintEnabled: false } }));
vi.mock('@/lib/pix-payment-print', () => ({ autoPrintPaidReceipt: vi.fn() }));
vi.mock('@/lib/kitchen-print', () => ({ shouldAutoPrintSubmittedOrder: () => false }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn(), from: () => ({ select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: null, error: null }) }) }) }) } }));

const original = structuredClone(getState());
const phone = '557398597458';

afterEach(() => { cleanup(); replaceState(structuredClone(original)); });

describe('número do WhatsApp na comanda montada pelo robô', () => {
  it('mostra o número da conversa em um pedido de balcão', () => {
    replaceState(structuredClone(original));
    updateDraft({ type: 'Balcão', customerPhone: phone });
    render(<SellView admin />);
    const field = screen.getByPlaceholderText('WhatsApp do cliente (opcional)');
    expect(field).toHaveValue(phone);
  });

  it('mantém o número editável e normalizado ao sair do campo', () => {
    replaceState(structuredClone(original));
    updateDraft({ type: 'Retirada', customerPhone: '' });
    render(<SellView admin />);
    const field = screen.getByPlaceholderText('WhatsApp do cliente (opcional)');
    fireEvent.change(field, { target: { value: '73 99999-0001' } });
    expect(getState().draft.customerPhone).toBe('73 99999-0001');
    fireEvent.blur(field);
    expect(getState().draft.customerPhone).toBe('5573999990001');
  });

  it('não duplica o número quando o pedido é de entrega', () => {
    replaceState(structuredClone(original));
    updateDraft({ type: 'Delivery', customerPhone: phone });
    render(<SellView admin />);
    expect(screen.queryByPlaceholderText('WhatsApp do cliente (opcional)')).toBeNull();
    expect(screen.getAllByDisplayValue(phone).length).toBe(1);
  });
});
