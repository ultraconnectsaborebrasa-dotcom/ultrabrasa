import { afterEach, describe, expect, it, vi } from 'vitest';
import { printBrowserReceipt } from '@/services/browserPrinter';
import { connectPrinter } from '@/services/thermalPrinter';
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ''; });
describe('impressão pelo sistema sem QZ Tray', () => {
  it('não faz conexão de rede nem carrega ponte para conectar', async () => {
    const fetch = vi.spyOn(window, 'fetch');
    await connectPrinter();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('usa print do navegador e libera a fila ao encerrar o diálogo', async () => {
    vi.useFakeTimers();
    const result = printBrowserReceipt('COMANDA Nº 01\nTOTAL: R$ 19,90', 80);
    const frame = document.querySelector('iframe');
    const child = frame?.contentWindow;
    if (!child) throw new Error('Janela de impressão não criada');
    expect(frame?.contentDocument?.head.innerHTML).toContain('padding:0 5mm 0 6mm');
    expect(frame?.contentDocument?.head.innerHTML).toContain('font-size:7.5pt');
    vi.spyOn(child, 'focus').mockImplementation(() => undefined);
    const print = vi.spyOn(child, 'print').mockImplementation(() => { child.dispatchEvent(new Event('afterprint')); });
    await vi.advanceTimersByTimeAsync(100);
    await result;
    expect(print).toHaveBeenCalledTimes(1);
    expect(frame?.isConnected).toBe(false);
  });
  it('usa margem esquerda segura também no papel de 58 mm', async () => {
    vi.useFakeTimers();
    const result = printBrowserReceipt('COMANDA Nº 03\nTOTAL: R$ 19,90', 58);
    const frame = document.querySelector('iframe');
    const child = frame?.contentWindow;
    if (!child) throw new Error('Janela de impressão não criada');
    expect(frame?.contentDocument?.head.innerHTML).toContain('padding:0 3mm 0 4mm');
    vi.spyOn(child, 'focus').mockImplementation(() => undefined);
    vi.spyOn(child, 'print').mockImplementation(() => { child.dispatchEvent(new Event('afterprint')); });
    await vi.advanceTimersByTimeAsync(100);
    await result;
  });
  it('imprime QR local com área de leitura e sem alterar o texto do cupom', async () => {
    vi.useFakeTimers();
    const result = printBrowserReceipt('COMANDA Nº 01', 80, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50"><path d="M0 0h50v50H0z"/></svg>');
    const frame = document.querySelector('iframe');const child = frame?.contentWindow;
    if (!child) throw new Error('Janela não criada');
    expect(frame?.contentDocument?.querySelector('svg')?.getAttribute('width')).toBe('38mm');
    expect(frame?.contentDocument?.querySelector('pre')?.textContent).toBe('COMANDA Nº 01');
    vi.spyOn(child, 'focus').mockImplementation(() => undefined);
    vi.spyOn(child, 'print').mockImplementation(() => { child.dispatchEvent(new Event('afterprint')); });
    await vi.advanceTimersByTimeAsync(100);await result;
  });
  it('não abre impressão para conteúdo vazio' , async () => {
    await expect(printBrowserReceipt('   ', 80)).rejects.toThrow('Não há conteúdo');
  });
  it('rejeita falha do navegador e limpa a janela do cupom', async () => {
    vi.useFakeTimers();
    const result = printBrowserReceipt('COMANDA Nº 02', 80);
    const child = document.querySelector('iframe')?.contentWindow;
    if (!child) throw new Error('Janela de impressão não criada');
    vi.spyOn(child, 'focus').mockImplementation(() => undefined);
    vi.spyOn(child, 'print').mockImplementation(() => { throw new Error('Bloqueado'); });
    const rejection = expect(result).rejects.toThrow('Não foi possível abrir');
    await vi.advanceTimersByTimeAsync(100);
    await rejection;
  });
});
