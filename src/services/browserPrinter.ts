import { modernReceiptMarkup, modernReceiptStyles } from './receiptPresentation';
import { isNativePrintStation, printNativeReceipt } from '@/lib/native-print';

// Browser printing uses the installed operating-system driver, never a local bridge.
// The browser owns printer selection; closing its dialog does not prove paper was printed.
export async function printBrowserReceipt(text: string, paperWidth: 58 | 80, qrSvg?: string): Promise<void> {
  if (!text.trim()) throw new Error('Não há conteúdo para imprimir.');
  if (typeof document === 'undefined') throw new Error('Impressão disponível apenas no computador.');
  const frame = document.createElement('iframe');
  frame.title = 'Cupom para impressão';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0';
  document.body.appendChild(frame);
  const printWindow = frame.contentWindow;
  const printDocument = frame.contentDocument;
  if (!printWindow || !printDocument) { frame.remove(); throw new Error('Não foi possível abrir a impressão.'); }
  printDocument.open();
  const leftMargin = paperWidth === 80 ? 6 : 4;
  const rightMargin = paperWidth === 80 ? 5 : 3;
  const modern = modernReceiptMarkup(text);
  printDocument.write(`<!doctype html><html lang="pt-BR"><head><title>Cupom Ultraconnect</title><style>@page{size:auto;margin:0}html,body{margin:0;padding:0;background:white;color:black}body{width:${paperWidth}mm;box-sizing:border-box;padding:0 ${rightMargin}mm 0 ${leftMargin}mm}pre{margin:0;font-family:'Courier New',monospace;font-size:7.5pt;font-weight:bold;line-height:1.25;white-space:pre}${modernReceiptStyles(paperWidth)}</style></head><body>${modern ?? '<pre></pre>'}</body></html>`);
  printDocument.close();
  const receipt = printDocument.querySelector(modern ? '.receipt-modern' : 'pre');
  if (!receipt) { frame.remove(); throw new Error('Não foi possível preparar o cupom.'); }
  if (!modern) receipt.textContent = text;
  if (qrSvg) {
    const box = printDocument.createElement('div');
    if (modern) box.className = 'receipt-qr';
    else box.style.cssText = 'text-align:center;break-inside:avoid;margin:3mm 0';
    // Generated locally by qrcode from an opaque database token, never customer HTML.
    box.innerHTML = qrSvg;
    const svg = box.querySelector('svg');
    svg?.setAttribute('width', '38mm');svg?.setAttribute('height', '38mm');
    const label = printDocument.createElement('p');
    if (!modern) label.style.cssText = 'font: bold 9pt sans-serif;margin:0';
    label.textContent = 'ENTREGADOR: LER PARA DESIGNAR';
    box.appendChild(label);
    if (modern) receipt.insertBefore(box, receipt.querySelector('.receipt-footer'));
    else printDocument.body.appendChild(box);
  }
  if (isNativePrintStation()) {
    try { await printNativeReceipt('<!doctype html>'+printDocument.documentElement.outerHTML,paperWidth); }
    finally { frame.remove(); }
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => { window.clearTimeout(timer); frame.remove(); };
    const timer = window.setTimeout(() => { cleanup(); reject(new Error('A janela de impressão não foi concluída. Tente imprimir novamente.')); }, 120000);
    printWindow.addEventListener('afterprint', () => { cleanup(); resolve(); }, { once: true });
    // The document must finish layout before the browser opens its print preview.
    window.setTimeout(() => {
      try { printWindow.focus(); printWindow.print(); }
      catch { cleanup(); reject(new Error('Não foi possível abrir a janela de impressão do navegador.')); }
    }, 100);
  });
}
