import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectPrinter, disconnectPrinter, formatReceipt, isPrinterConnected, listPrinters, printOrder, testPrinter } from '@/services/thermalPrinter';
import type { Order } from '@/lib/pdv-store';
// These tests cover the unsigned path: QZ Tray itself asks for authorization.
vi.mock('@/lib/qz-signing.functions', () => ({
  qzSigningStatus: vi.fn(async () => ({ available: false })),
  signQzPrintRequest: vi.fn(),
}));
const print = vi.fn().mockResolvedValue(undefined);
const create = vi.fn((name: string, options: Record<string, unknown>) => ({ name, options }));
const find = vi.fn().mockResolvedValue(['Microsoft Print to PDF', 'EPSON TM-T20 Receipt', 'Atomo MO-5812']);
const connect = vi.fn().mockResolvedValue(undefined);
const disconnect = vi.fn().mockResolvedValue(undefined);
const active = vi.fn().mockReturnValue(true);
const order: Order = {
  id: 'pedido-ficticio-80mm', number: 9999, type: 'Balcão', customer: 'Cliente teste',
  items: [{ uid: 'item-1', productId: 'produto-1', name: 'Marmita completa com arroz e farofa', price: 19.9, qty: 1, note: '' }],
  note: '', discount: 0, fee: 0, serviceFee: false, payments: [], status: 'aberta', createdAt: 1796817600000,
};
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  active.mockReturnValue(true);
  window.qz = { websocket: { connect, disconnect, isActive: active }, printers: { find }, configs: { create }, print, security: { setCertificatePromise: vi.fn(), setSignatureAlgorithm: vi.fn(), setSignaturePromise: vi.fn() } };
  localStorage.setItem('ultrabrasa-printer-selectedPrinter', 'EPSON TM-T20 Receipt');
  localStorage.setItem('ultrabrasa-printer-printerModel', 'epson-tm-t20');
});
afterEach(() => { localStorage.clear(); delete window.qz; });
const content = () => (print.mock.calls.at(-1)?.[1] as { data: string }[] | undefined)?.[0]?.data;
describe('Epson pelo QZ Tray', () => {
  it('envia teste diretamente ao QZ com 80 mm, 42 colunas e margens preservadas', async () => {
    const browserPrint = vi.spyOn(window, 'print');
    await testPrinter();
    expect(print).toHaveBeenCalledTimes(1);
    expect(content()).toContain('PAPEL 80 MM / 42 COLUNAS');
    expect(create).toHaveBeenCalledWith('EPSON TM-T20 Receipt', expect.objectContaining({ size: { width: 80 }, margins: { top: 0, right: 5, bottom: 0, left: 6 } }));
    expect(browserPrint).not.toHaveBeenCalled();
    browserPrint.mockRestore();
  });
  it('mantém 58 mm e 28 colunas', async () => {
    localStorage.setItem('ultrabrasa-printer-selectedPrinter', 'Atomo MO-5812');
    localStorage.setItem('ultrabrasa-printer-printerModel', 'thermal-58');
    await testPrinter();
    expect(content()).toContain('PAPEL 58 MM / 28 COLUNAS');
    expect(create).toHaveBeenCalledWith('Atomo MO-5812', expect.objectContaining({ size: { width: 58 }, margins: { top: 0, right: 3, bottom: 0, left: 4 } }));
  });
  it('preserva o cupom e reimprime sem alterar a comanda', async () => {
    await printOrder(order, 0, { manual: true });
    await printOrder(order, 0, { manual: true });
    expect(print).toHaveBeenCalledTimes(2);
    expect(content()).toContain(formatReceipt(order, 0, 42));
    expect(content()).toMatch(/TOTAL:\s+R\$ 19,90/);
  });
  it('mantém número e turno operacionais', async () => {
    const numbered: Order = { ...order, kitchen: { number: 7, shiftId: 'turno-teste', shift: 'night', openedAt: order.createdAt } };
    await printOrder(numbered, 0, { manual: true });
    expect(content()).toContain('COMANDA N? 07');
    expect(content()).toContain('TURNO: NOITE');
  });
  it('não substitui uma Epson indisponível', async () => {
    find.mockResolvedValueOnce(['Microsoft Print to PDF']);
    await expect(testPrinter()).rejects.toThrow('Nenhum cupom foi enviado a outra impressora');
    expect(print).not.toHaveBeenCalled();
  });
  it('escolhe a Epson sem selecionar PDF quando não há destino salvo', async () => {
    localStorage.removeItem('ultrabrasa-printer-selectedPrinter');
    await testPrinter();
    expect(localStorage.getItem('ultrabrasa-printer-selectedPrinter')).toBe('EPSON TM-T20 Receipt');
  });
  it('usa destino específico da cozinha', async () => {
    localStorage.setItem('ultrabrasa-printer-kitchenPrinter', 'Atomo MO-5812');
    await testPrinter('kitchen');
    expect(create).toHaveBeenCalledWith('Atomo MO-5812', expect.any(Object));
  });
  it('mantém falha automática pendente para tentativa manual', async () => {
    print.mockRejectedValueOnce(new Error('Impressão indisponível'));
    await expect(printOrder(order, 0)).rejects.toThrow('Impressão indisponível');
    expect(localStorage.getItem('ultrabrasa-printer-pendingOrderIds')).toContain(order.id);
    expect(localStorage.getItem('ultrabrasa-printer-printedOrderIds')).toBeNull();
    await printOrder(order, 0);
    expect(localStorage.getItem('ultrabrasa-printer-pendingOrderIds')).toBe('[]');
  });
  it('deduplica conexão concorrente e lista impressoras reais', async () => {
    active.mockReturnValue(false);
    await Promise.all([connectPrinter(), connectPrinter()]);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith({ retries: 1, delay: 1 });
    active.mockReturnValue(true);
    expect(isPrinterConnected()).toBe(true);
    expect(await listPrinters()).toContain('EPSON TM-T20 Receipt');
    await disconnectPrinter();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
  it('informa como abrir o QZ quando a conexão falha', async () => {
    active.mockReturnValue(false);
    connect.mockRejectedValueOnce(new Error('Connection refused'));
    await expect(connectPrinter()).rejects.toThrow('Abra o QZ Tray neste computador');
    expect(print).not.toHaveBeenCalled();
  });
});
