import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CourierSignOutButton } from '@/components/pdv/CourierSignOutButton';

afterEach(cleanup);
describe('saída segura do entregador', () => {
  it('não encerra a sessão por toque ou toque duplo e permite cancelar', () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    render(<CourierSignOutButton signOut={signOut} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(signOut).not.toHaveBeenCalled();
  });
  it('confirma uma única vez, mesmo com dois toques', async () => {
    let resolve!: () => void;
    const signOut = vi.fn(() => new Promise<void>(done => { resolve = done; }));
    render(<CourierSignOutButton signOut={signOut} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    const confirm = screen.getByRole('button', { name: 'Sair', exact: true });
    fireEvent.click(confirm); fireEvent.click(confirm);
    expect(signOut).toHaveBeenCalledTimes(1);
    resolve();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });
  it('permite tentar novamente se a saída falhar', async () => {
    const signOut = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    render(<CourierSignOutButton signOut={signOut} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sair', exact: true }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível sair');
    fireEvent.click(screen.getByRole('button', { name: 'Sair', exact: true }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(signOut).toHaveBeenCalledTimes(2);
  });
});
