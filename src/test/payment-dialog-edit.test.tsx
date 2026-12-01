import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ManualPaymentDialog } from '@/components/pdv/ManualPaymentDialog';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), pay: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@/lib/manual-payment', () => ({ submitManualPayment: mocks.pay }));

describe('edição antes de receber', () => {
  afterEach(cleanup);
  it('abre a edição sem dar baixa ou registrar um pagamento', () => {
    const edit = vi.fn();
    const paid = vi.fn();
    render(<ManualPaymentDialog order={{id:'mesma-comanda',number:1194,total:19.9}} methods={['Pix']} onClose={vi.fn()} onPaid={paid} onEdit={edit}/>);
    fireEvent.click(screen.getByRole('button',{name:'Editar comanda'}));
    expect(edit).toHaveBeenCalledOnce();
    expect(paid).not.toHaveBeenCalled();
    expect(mocks.pay).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});