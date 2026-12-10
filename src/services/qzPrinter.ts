// Loaded only in the browser. QZ owns local connection and authorization prompts.
export type QzPrinterApi = {
  websocket: { connect: (options?: { retries: number; delay: number }) => Promise<void>; disconnect: () => Promise<void>; isActive: () => boolean };
  printers: { find: () => Promise<string[] | string> };
  configs: { create: (name: string, options: Record<string, unknown>) => unknown };
  print: (config: unknown, data: unknown[]) => Promise<void>;
};
declare global { interface Window { qz?: QzPrinterApi } }
let loading: Promise<QzPrinterApi> | null = null;
let connecting: Promise<void> | null = null;
export async function qzApi(): Promise<QzPrinterApi> {
  if (typeof window === 'undefined') throw new Error('Impressão disponível apenas no computador.');
  if (window.qz) return window.qz;
  if (!loading) loading = new Promise<QzPrinterApi>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => { window.clearTimeout(timer); script.remove(); reject(new Error('Não foi possível carregar o QZ Tray. Confira a conexão e tente novamente.')); };
    const timer = window.setTimeout(fail, 15000);
    script.src = 'https://cdn.jsdelivr.net/npm/qz-tray@2.2.5/qz-tray.js';
    script.onload = () => { window.clearTimeout(timer); if (window.qz) resolve(window.qz); else fail(); };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => { loading = null; throw error; });
  return loading;
}
export const qzConnected = () => typeof window !== 'undefined' && Boolean(window.qz?.websocket.isActive());
export async function connectQz() {
  const qz = await qzApi();
  if (qz.websocket.isActive()) return;
  if (!connecting) connecting = qz.websocket.connect({ retries: 1, delay: 1 })
    .catch(() => { throw new Error('Abra o QZ Tray neste computador e permita a conexão com o PDV. Depois tente novamente.'); })
    .finally(() => { connecting = null; });
  return connecting;
}
export async function printQzReceipt(printer: string, text: string, paperWidth: 58 | 80) {
  if (!text.trim()) throw new Error('Não há conteúdo para imprimir.');
  const qz = await qzApi();
  if (!qz.websocket.isActive()) throw new Error('QZ Tray desconectado. Abra o QZ Tray e conecte novamente.');
  const config = qz.configs.create(printer, {
    units: 'mm', size: { width: paperWidth }, orientation: 'portrait',
    margins: { top: 0, right: paperWidth === 80 ? 5 : 3, bottom: 0, left: paperWidth === 80 ? 6 : 4 },
    scaleContent: true, rasterize: true, interpolation: 'nearest-neighbor', colorType: 'blackwhite',
  });
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<html><body style="margin:0;padding:0"><pre style="margin:0;font-family:'Courier New',monospace;font-size:7.5pt;font-weight:bold;line-height:1.25;white-space:pre;color:black">${escaped}</pre></body></html>`;
  // Never retry an ambiguous print automatically: the receipt may already have been sent.
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('O QZ Tray não confirmou a impressão. Confira o cupom antes de tentar novamente.')), 20000);
    qz.print(config, [{ type: 'pixel', format: 'html', flavor: 'plain', data: html }])
      .then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}