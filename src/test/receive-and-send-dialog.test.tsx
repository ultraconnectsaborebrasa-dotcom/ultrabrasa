import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ReceiveAndSendDialog } from '@/components/pdv/ReceiveAndSendDialog';

afterEach(cleanup);

describe('recebimento no lançamento do pedido', () => {
  it('divide Dinheiro e Pix e calcula o restante em centavos', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ReceiveAndSendDialog total={39.8} methods={['Pix', 'Dinheiro', 'Crédito']} busy={false} onClose={() => undefined} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText('Forma de pagamento do novo pedido'), { target: { value: 'Dinheiro' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Valor da primeira forma'), { target: { value: '20,00' } });
    fireEvent.change(screen.getByLabelText('Segunda forma de pagamento'), { target: { value: 'Pix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receber, imprimir e finalizar' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Dinheiro', [{ method: 'Dinheiro', amount: 20 }, { method: 'Pix', amount: 19.8 }]));
  });

  it('não confirma parcelas sem valor positivo nas duas formas', () => {
    const onConfirm = vi.fn();
    render(<ReceiveAndSendDialog total={39.8} methods={['Pix', 'Dinheiro']} busy={false} onClose={() => undefined} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText('Forma de pagamento do novo pedido'), { target: { value: 'Dinheiro' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByLabelText('Segunda forma de pagamento'), { target: { value: 'Pix' } });
    for (const value of ['0', '39,80', '40', 'inválido']) {
      fireEvent.change(screen.getByLabelText('Valor da primeira forma'), { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: 'Receber, imprimir e finalizar' }));
    }
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirma a forma escolhida e mostra o total do pedido', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <ReceiveAndSendDialog
        total={39.8}
        methods={['Pix', 'Dinheiro', 'Cartão']}
        busy={false}
        onClose={() => undefined}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByText(/R\$\s*39,80/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Forma de pagamento do novo pedido'), { target: { value: 'Pix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receber, imprimir e finalizar' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Pix'));
  });

  it('recebe, imprime e finaliza sem oferecer envio à cozinha', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <ReceiveAndSendDialog
        total={19.9}
        methods={['Pix', 'Dinheiro']}
        busy={false}
        onClose={() => undefined}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Receber pagamento' })).toBeInTheDocument();
    expect(screen.getByText(/sem enviar à cozinha/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /enviar/i })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Forma de pagamento do novo pedido'), { target: { value: 'Dinheiro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receber, imprimir e finalizar' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Dinheiro'));
  });
});
