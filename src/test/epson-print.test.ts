import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatReceipt, printOrder, testPrinter } from '@/services/thermalPrinter';
import { printBrowserReceipt } from '@/services/browserPrinter';
import type { Order } from '@/lib/pdv-store';
vi.mock('@/services/browserPrinter', () => ({ printBrowserReceipt: vi.fn().mockResolvedValue(undefined) }));
const order: Order = {
  id: 'pedido-ficticio-80mm', number: 9999, type: 'Balcão', customer: 'Cliente teste',
  items: [{ uid: 'item-1', productId: 'produto-1', name: 'Marmita completa com arroz e farofa', price: 19.9, qty: 1, note: '' }],
  note: '', discount: 0, fee: 0, serviceFee: false, payments: [], status: 'aberta', createdAt: 1796817600000,
};
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('ultrabrasa-printer-selectedPrinter', 'EPSON TM-T20 Receipt');
  localStorage.setItem('ultrabrasa-printer-printerModel', 'epson-tm-t20');
});
afterEach(() => { localStorage.clear(); vi.clearAllMocks(); });
describe('impressão da Epson sem ponte local', () => {
  it('envia o teste com papel de 80 mm e 42 colunas pelo navegador', async () => {
    await testPrinter();
    expect(printBrowserReceipt).toHaveBeenCalledWith(expect.stringContaining('PAPEL 80 MM / 42 COLUNAS'), 80);
    expect(printBrowserReceipt).toHaveBeenCalledTimes(1);
  });
  it('ignora modo ESC/POS antigo sem exigir QZ Tray', async () => {
    localStorage.setItem('ultrabrasa-printer-printMode', 'raw');
    await testPrinter();
    expect(printBrowserReceipt).toHaveBeenCalledWith(expect.stringContaining('PAPEL 80 MM / 42 COLUNAS'), 80);
  });
  it('mantém papel de 58 mm e 28 colunas quando configurado', async () => {
    localStorage.setItem('ultrabrasa-printer-selectedPrinter', 'Atomo MO-5812');
    localStorage.setItem('ultrabrasa-printer-printerModel', 'thermal-58');
    await testPrinter();
    expect(printBrowserReceipt).toHaveBeenCalledWith(expect.stringContaining('PAPEL 58 MM / 28 COLUNAS'), 58);
  });
  it('preserva itens, identificação e total ao imprimir e reimprimir', async () => {
    await printOrder(order, 0, { manual: true });
    await printOrder(order, 0, { manual: true });
    expect(printBrowserReceipt).toHaveBeenCalledTimes(2);
    expect(printBrowserReceipt).toHaveBeenCalledWith(formatReceipt(order, 0, 42), 80);
    expect(formatReceipt(order, 0, 42)).toMatch(/TOTAL:\s+R\$ 19,90/);
  });
  it('mantém a identificação operacional da cozinha', async () => {
    const numbered: Order = { ...order, kitchen: { number: 7, shiftId: 'turno-teste', shift: 'night', openedAt: order.createdAt } };
    await printOrder(numbered, 0, { manual: true });
    expect(printBrowserReceipt).toHaveBeenCalledWith(formatReceipt(numbered, 0, 42), 80);
    expect(vi.mocked(printBrowserReceipt).mock.calls[0]?.[0]).toContain('COMANDA N? 07');
    expect(vi.mocked(printBrowserReceipt).mock.calls[0]?.[0]).toContain('TURNO: NOITE');
  });
  it('marca cupom pago no Pix sem alterar o valor recebido', () => {
    const paid: Order = { ...order, paymentStatus: 'pago', paidAt: Date.now(), fee: 5, payments: [{ method: 'Pix', amount: 24.9 }] };
    expect(formatReceipt(paid, 0, 42)).toMatch(/TOTAL:\s+R\$ 24,90/);
    expect(formatReceipt(paid, 0, 42)).toContain('PAGO NO PIX');
  });
  it('mantém falha automática pendente para reimpressão', async () => {
    vi.mocked(printBrowserReceipt).mockRejectedValueOnce(new Error('Impressão indisponível'));
    await expect(printOrder(order, 0)).rejects.toThrow('Impressão indisponível');
    expect(localStorage.getItem('ultrabrasa-printer-pendingOrderIds')).toContain(order.id);
    expect(localStorage.getItem('ultrabrasa-printer-printedOrderIds')).toBeNull();
    await printOrder(order, 0);
    expect(localStorage.getItem('ultrabrasa-printer-pendingOrderIds')).toBe('[]');
  });
});
