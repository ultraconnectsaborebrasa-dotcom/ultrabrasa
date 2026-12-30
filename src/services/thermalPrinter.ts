import type { Order } from '@/lib/pdv-store';
import { supabase } from '@/integrations/supabase/client';
import { routeOrderPrint,type CentralJob,type PrintDestination } from '@/lib/remote-print';
import { totals, getState, isSaving } from '@/lib/pdv-store';
import { kitchenPrintLines } from '@/lib/kitchen-number';
import { addressText, type Delivery, type DeliveryAddress } from '@/lib/delivery';
import { deliveryZone } from '@/lib/eunapolis-delivery';
import { receiptOrderWithDelivery, isDeliveryOrder, hasReceiptAddress } from './deliveryReceipt';
import { paperWidthForPrinter, parsePrinterModel, receiptColumnsForPrinter, sortPrinters, type PrintColumns, type PrinterModel } from '@/lib/printer-models';
import { printBrowserReceipt } from './browserPrinter';
import { receiptDeliveryQr } from './deliveryQr';
import { isDeliveryQrEligible } from '@/lib/delivery-qr';
import { customerObservation, splitCatalogOrderNote } from '@/lib/order-observation';
import { softDrinkItems } from '@/lib/order-beverages';

const districtLabel = (address: DeliveryAddress) => `DISTRITO: ${(deliveryZone(address)?.name ?? 'A confirmar').replace('·', '-')}`;

const PREFIX = 'ultrabrasa-printer-';
const get = (key: string) => { try { return localStorage.getItem(PREFIX + key); } catch { return null; } };
const put = (key: string, value: string) => { try { localStorage.setItem(PREFIX + key, value); } catch { /* storage unavailable */ } };
const log = (...args: unknown[]) => { if (import.meta.env.DEV) console.info('[Printer]', ...args); };
export const printerPreferences = {
 get selectedPrinter() { return get('selectedPrinter') || ''; },
 set selectedPrinter(value: string) { put('selectedPrinter', value); },
 get autoPrintEnabled() { return get('autoPrintEnabled') !== 'false'; },
 set autoPrintEnabled(value: boolean) { put('autoPrintEnabled', String(value)); },
 get kitchenPrinter() { return get('kitchenPrinter') || ''; },
 set kitchenPrinter(value: string) { put('kitchenPrinter', value); },
 get cashierPrinter() { return get('cashierPrinter') || ''; },
 set cashierPrinter(value: string) { put('cashierPrinter', value); },
 get printerModel(): PrinterModel { return parsePrinterModel(get('printerModel')); },
 set printerModel(value: PrinterModel) { put('printerModel', value); },
};
const printed = () => { try { return new Set<string>(JSON.parse(get('printedOrderIds') || '[]')); } catch { return new Set<string>(); } };
const pending = () => { try { return new Set<string>(JSON.parse(get('pendingOrderIds') || '[]')); } catch { return new Set<string>(); } };
export const pendingPrintIds = () => [...pending()];
const saveSet = (name: string, values: Set<string>) => put(name, JSON.stringify([...values]));
export const wasAutomaticallyPrinted = (id: string) => printed().has(id);
const normalize = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, '?');
// Epson 80 mm usa 42 colunas para preservar a margem direita; a térmica de 58 mm mantém 28.
function receiptLayout(columns: PrintColumns) {
 const width = columns;
 const line = '-'.repeat(width);
 const center = (value: string) => { const text = normalize(value).slice(0, width); return ' '.repeat(Math.floor((width - text.length) / 2)) + text; };
 const pair = (label: string, value: string) => { const gap = width - label.length - value.length; return gap >= 1 ? label + ' '.repeat(gap) + value : [label, '  ' + value].join('\n'); };
 function wrap(value: unknown): string[] {
  const words = normalize(value).split(/\s+/).filter(Boolean);
  const lines: string[] = []; let current = '';
  for (const word of words) {
   if (word.length > width) { if (current) { lines.push(current); current = ''; } for (let i = 0; i < word.length; i += width) lines.push(word.slice(i, i + width)); continue; }
   if (current && current.length + word.length + 1 > width) { lines.push(current); current = word; } else current += (current ? ' ' : '') + word;
  }
  if (current) lines.push(current);
  return lines;
 }
 return { line, center, pair, wrap };
}
// Structured destination lines keep the entire address readable on 58mm and 80mm.
function receiptAddressLines(address: DeliveryAddress, { center, wrap }: ReturnType<typeof receiptLayout>): string[] {
 const city = [address.city, address.state].filter(Boolean).join(' - ');
 return [
  center('ENTREGAR EM:'),
  ...wrap(districtLabel(address)),
  ...wrap([address.street, address.number].filter(Boolean).join(', ')),
  ...(address.neighborhood ? wrap('BAIRRO: ' + address.neighborhood) : []),
  ...(address.complement ? wrap('COMPL.: ' + address.complement) : []),
  ...(city ? wrap('CIDADE: ' + city) : []),
  ...(address.postalCode ? wrap('CEP: ' + address.postalCode) : []),
  ...(address.reference ? wrap('REF: ' + address.reference) : []),
 ];
}
// Use apenas caracteres ASCII no valor monetário para evitar que a codificação
// da impressora térmica altere o símbolo da moeda ou os separadores decimais.
const money = (value: number) => {
 if (!Number.isFinite(value)) return '';
 const cents = Math.round((value + Math.sign(value) * Number.EPSILON) * 100);
 const sign = cents < 0 ? '-' : '';
 const absolute = Math.abs(cents);
 const whole = Math.floor(absolute / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
 const fraction = String(absolute % 100).padStart(2, '0');
 return sign + 'R$ ' + whole + ',' + fraction;
};
export function formatReceipt(order: Order, serviceFeePct: number, columns: PrintColumns = 28): string {
 const { line, center, pair, wrap } = receiptLayout(columns);
 const date = new Date(order.createdAt);
 const calculated = totals(order, serviceFeePct);
 const isPaid = order.status === 'pago' || order.paymentStatus === 'pago' || Boolean(order.paidAt);
 const paidAmount = order.payments.filter(payment => payment.verification !== 'unverified').reduce((total, payment) => total + payment.amount, 0);
 const sum = isPaid && paidAmount > 0 ? { ...calculated, total: paidAmount } : calculated;
 const lines = [...kitchenPrintLines(order).map(center), ...(order.kitchen ? [line] : []), center('ULTRACONNECT'), center('SABOR E BRASA'), line, center('PEDIDO #' + order.number), line,
  'DATA: ' + date.toLocaleDateString('pt-BR'), 'HORA: ' + date.toLocaleTimeString('pt-BR'), line, ...wrap('TIPO: ' + String(order.type).toUpperCase())];
 if (order.tableNumber) lines.push('MESA: ' + order.tableNumber);
 if (order.customer) lines.push(...wrap('CLIENTE: ' + order.customer));
  if (isDeliveryOrder(order) && order.delivery?.address) {
   if (order.customerPhone) lines.push(...wrap('WHATSAPP: ' + order.customerPhone));
   lines.push(line, ...receiptAddressLines(order.delivery.address, { line, center, pair, wrap }));
  }
 lines.push(line);
 const catalogNote = splitCatalogOrderNote(order.note);
 for (const metadata of catalogNote.metadata) lines.push(...wrap(metadata));
 if (customerObservation(order.note) || order.items.some(item => customerObservation(item.note))) lines.push(center('ATENCAO: TEM OBSERVACAO'));
 if (softDrinkItems(order.items).length) lines.push(center('ATENCAO: TEM REFRIGERANTE'));
 if (catalogNote.observation.trim()) lines.push(...wrap('OBS: ' + catalogNote.observation));
 for (const item of order.items) {
  lines.push(...wrap(item.qty + 'x ' + item.name));
  if (item.note) lines.push(...wrap('OBS: ' + item.note));
  lines.push('', pair('Preco unit.:', money(item.price)), pair('Subtotal:', money(item.qty * item.price)), line);
 }
 if (order.discount || order.fee || (order.serviceFee && sum.service)) {
  lines.push(pair('SUBTOTAL:', money(sum.sub)));
  if (order.discount) lines.push(pair('DESCONTO:', '-' + money(order.discount)));
  if (order.fee) lines.push(pair('TAXA:', money(order.fee)));
  if (order.serviceFee && sum.service) lines.push(pair('SERVICO:', money(sum.service)));
 }
 lines.push(pair('TOTAL:', money(sum.total)), line);
 const paymentMethods = order.payments?.length
  ? order.payments.map(p => p.method).join(', ')
  : isDeliveryOrder(order) ? order.delivery?.paymentMethod : '';
 if (paymentMethods) {
  if (isPaid && order.payments.length) {
   const pixOnly = order.payments.every(payment => normalize(payment.method).toLowerCase() === 'pix');
   lines.push(center(pixOnly ? 'PAGO NO PIX' : 'PAGO · ' + paymentMethods), line);
  }
  lines.push(...wrap('PAGAMENTO: ' + paymentMethods), line);
 }
 lines.push(center('FIM DO PEDIDO'), '', '', '', '');
 return lines.join('\n') + '\n';
}
// Cupom de entrega: destaca o endereço completo para o entregador, sem preço por item
// (o painel de entregas não recebe preço unitário, apenas o total do pedido).
export function formatDeliveryTicket(delivery: Delivery, columns: PrintColumns = 28): string {
 const { line, center, pair, wrap } = receiptLayout(columns);
 const date = new Date(delivery.created_at);
 const lines = [...kitchenPrintLines(delivery).map(center), ...(delivery.kitchen ? [line] : []), center('ULTRACONNECT'), center('SABOR E BRASA'), line, center('DELIVERY #' + delivery.number), line,
  'DATA: ' + date.toLocaleDateString('pt-BR'), 'HORA: ' + date.toLocaleTimeString('pt-BR'), line];
 if (delivery.customer) lines.push(...wrap('CLIENTE: ' + delivery.customer));
 if (delivery.phone) lines.push(...wrap('WHATSAPP: ' + delivery.phone));
 lines.push(line, ...receiptAddressLines(delivery.address, { line, center, pair, wrap }));
 lines.push(line);
 const catalogNote = splitCatalogOrderNote(delivery.note);
 for (const metadata of catalogNote.metadata) lines.push(...wrap(metadata));
 if (customerObservation(delivery.note) || delivery.items.some(item => customerObservation(item.note))) lines.push(center('ATENCAO: TEM OBSERVACAO'));
 if (customerObservation(delivery.note)) lines.push(...wrap('OBS: ' + customerObservation(delivery.note)));
 if (softDrinkItems(delivery.items).length) lines.push(center('ATENCAO: TEM REFRIGERANTE'));
 for (const item of delivery.items) {
  lines.push(...wrap(item.qty + 'x ' + item.name));
  if (item.note) lines.push(...wrap('OBS: ' + item.note));
 }
 lines.push(line);
 if (delivery.total !== null) lines.push(pair('TOTAL:', money(delivery.total)));
 lines.push(...wrap('PAGAMENTO NA ENTREGA: ' + delivery.payment_method));
 if (delivery.due !== null) lines.push(pair('A RECEBER:', money(delivery.due)));
 if ((delivery.change ?? 0) > 0) lines.push(pair('TROCO PARA:', money(delivery.change ?? 0)));
 lines.push(line, center('FIM DO PEDIDO'), '', '', '', '');
 return lines.join('\n') + '\n';
}
// Folha da rota: sequência de paradas com endereço completo para o entregador.
export function formatRouteSheet(route: { name: string; courier?: string | null }, stops: Delivery[], columns: PrintColumns = 28): string {
 const { line, center, pair, wrap } = receiptLayout(columns);
 const now = new Date();
 const lines = [center('ULTRACONNECT'), center('SABOR E BRASA'), line, center('ROTA'), ...wrap(route.name), line,
  'DATA: ' + now.toLocaleDateString('pt-BR'), 'HORA: ' + now.toLocaleTimeString('pt-BR'),
  ...wrap('ENTREGADOR: ' + (route.courier || 'Sem entregador')), line];
 stops.forEach((stop, index) => {
  lines.push(...kitchenPrintLines(stop).flatMap(wrap));
  lines.push(...wrap(`${index + 1}. #${stop.number} ${stop.customer || 'Cliente'}`));
  lines.push(...wrap(districtLabel(stop.address)));
  lines.push(...wrap(addressText(stop.address)));
  if (stop.address.reference) lines.push(...wrap('REF: ' + stop.address.reference));
  if (stop.phone) lines.push(...wrap('WHATSAPP: ' + stop.phone));
  lines.push(...wrap('PAGAMENTO: ' + stop.payment_method));
  if (stop.due !== null) lines.push(pair('A RECEBER:', money(stop.due)));
  lines.push(line);
 });
 const due = stops.reduce((n, s) => n + (s.due ?? 0), 0);
 if (due) lines.push(pair('TOTAL A RECEBER:', money(due)));
 lines.push(center('FIM DA ROTA'), '', '', '', '');
 return lines.join('\n') + '\n';
}
export function printRouteSheet(route: { name: string; courier?: string | null }, stops: Delivery[]) {
 return new Promise<void>((resolve, reject) => {
  const order = { id: 'route-' + route.name + '-' + Date.now(), number: 0, items: [] } as unknown as Order;
  queue.push({ target: undefined, order, pct: 0, manual: true, force: true, text: columns => formatRouteSheet(route, stops, columns), resolve, reject });
  void drain();
 });
}
// Browsers cannot enumerate or silently select installed printers. The OS dialog
// owns the physical destination; saved names preserve receipt formatting only.
export async function connectPrinter() {
 if (typeof window === 'undefined') throw new Error('Impressão disponível apenas no computador.');
}
export async function disconnectPrinter() { /* No persistent printer connection. */ }
export const isPrinterConnected = () => typeof window !== 'undefined';
export async function listPrinters() {
 await connectPrinter();
 return sortPrinters([...new Set([printerPreferences.selectedPrinter, printerPreferences.kitchenPrinter, printerPreferences.cashierPrinter].filter(Boolean))]);
}
export type PrintTarget = 'kitchen' | 'cashier';
async function ensurePrinter(target?: PrintTarget) {
 const specific = target === 'kitchen' ? printerPreferences.kitchenPrinter : target === 'cashier' ? printerPreferences.cashierPrinter : '';
 return specific || printerPreferences.selectedPrinter || 'EPSON TM-T20';
}
async function sendText(printerName: string, text: string, qrSvg?: string, model=printerPreferences.printerModel) {
 const width = paperWidthForPrinter(printerName, model);
 return qrSvg ? printBrowserReceipt(text, width, qrSvg) : printBrowserReceipt(text, width);
}
type Job = { target: PrintTarget | undefined; central?: boolean | undefined; deadline?:number|undefined; order: Order; pct: number; manual: boolean; force: boolean; text?: (columns: PrintColumns) => string; qrDelivery?: Delivery; deviceReceipt?:CentralJob['deviceReceipt']; resolve: () => void; reject: (error: unknown) => void };
const queue: Job[] = [];
let working = false;
async function drain() {
 if (working) return;
 working = true;
 try {
  while (queue.length) {
    const job = queue.shift();
    if (!job) continue;
   try {
    if (!job.manual && !job.force && wasAutomaticallyPrinted(job.order.id)) { job.resolve(); continue; }
    if (!job.text && (!job.order || !Array.isArray(job.order.items) || job.order.items.length === 0)) throw new Error('Pedido sem itens para imprimir.');
    if (!job.text && job.order.items.some(i => !i || typeof i.name !== 'string' || !Number.isFinite(Number(i.qty)))) throw new Error('Pedido com itens inválidos; não foi possível imprimir.');
     // Local submissions print only after the database has assigned the operational identity.
     if (!job.text && !job.central) {
       const deadline = Date.now() + 15000;
       while (isSaving() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
       if (isSaving()) throw new Error('Aguarde salvar a comanda antes de imprimir.');
       const saved = getState().orders.find(order => order.id === job.order.id);
       if (!job.central && saved?.kitchen) job.order = { ...job.order, kitchen: saved.kitchen };
     }
     if (job.qrDelivery && !hasReceiptAddress(job.qrDelivery.address)) throw new Error('Pedido Delivery sem endereço completo (rua, número e bairro). Confira em Rotas antes de imprimir.');
     let receiptOrder=job.order;
     if(!job.text){
       if(job.deviceReceipt&&isDeliveryOrder(job.order)){
         // Canonical receipt address or the leased order's scoped delivery projection.
         const d=job.deviceReceipt.delivery;
         if(!hasReceiptAddress(receiptOrder.delivery?.address)){
           if(!d||!hasReceiptAddress(d.address))throw new Error('Pedido Delivery sem endereço completo (rua, número e bairro). Confira em Rotas antes de imprimir.');
           receiptOrder={...receiptOrder,customerPhone:receiptOrder.customerPhone||d.phone,delivery:{...receiptOrder.delivery,address:d.address,paymentMethod:d.payment_method??receiptOrder.delivery?.paymentMethod??'',cashFor:''}};
         }
       }else if(!job.deviceReceipt)receiptOrder=await receiptOrderWithDelivery(job.order);
     }
     await connectPrinter();
    const printerName = job.central ? 'EPSON TM-T20' : await ensurePrinter(job.target);
    const model:PrinterModel=job.central?'epson-tm-t20':printerPreferences.printerModel;
    const columns = receiptColumnsForPrinter(printerName, model);
    const text = job.text ? job.text(columns) : formatReceipt(receiptOrder, job.pct, columns);
    log('Opening print dialog:', job.order.number, printerName, columns);
     let qrSvg:string|undefined;
     if(job.deviceReceipt){
       const deliveryOrder=job.qrDelivery??(!job.text&&isDeliveryOrder(receiptOrder)?receiptOrder:undefined);
       if(deliveryOrder&&isDeliveryQrEligible(deliveryOrder)&&!job.deviceReceipt.delivery)throw new Error('Entrega não encontrada para preparar o QR code.');
       if(job.deviceReceipt.qrCode){
         const {default:QRCode}=await import('qrcode');
         qrSvg=await QRCode.toString(job.deviceReceipt.qrCode,{type:'svg',errorCorrectionLevel:'M',margin:4});
       }
     }else qrSvg=job.qrDelivery?await receiptDeliveryQr(job.qrDelivery.order_id,job.qrDelivery):!job.text&&isDeliveryOrder(receiptOrder)?await receiptDeliveryQr(receiptOrder.id,receiptOrder):undefined;
     if(job.deadline!==undefined&&Date.now()>job.deadline)throw new Error('Reserva de impressão muito antiga; confira a fila.');
     await sendText(printerName, text, qrSvg, model);
    if (!job.manual) {
     const ids = printed(); ids.add(job.order.id); saveSet('printedOrderIds', ids);
     const waiting = pending(); waiting.delete(job.order.id); saveSet('pendingOrderIds', waiting);
    }
    log('Success:', job.order.number); job.resolve();
   } catch (error) {
    if (!job.manual) { const waiting = pending(); waiting.add(job.order.id); saveSet('pendingOrderIds', waiting); }
    log('Failed:', job.order.number); job.reject(error);
   }
  }
 } finally { working = false; }
}
function printOrderLocally(order: Order, serviceFeePct: number, options: { manual?: boolean; force?: boolean; target?: PrintTarget; central?:boolean; deadline?:number; deviceReceipt?:CentralJob['deviceReceipt'] } = {}) {
 return new Promise<void>((resolve, reject) => {
  if (!options.manual && (queue.some(j => !j.manual && j.order.id === order.id) || (!options.force && wasAutomaticallyPrinted(order.id)))) { resolve(); return; }
  log('Queue order:', order.number);
  queue.push({ target: options.target, central:options.central,deadline:options.deadline,deviceReceipt:options.deviceReceipt,order, pct: serviceFeePct, manual: Boolean(options.manual), force: Boolean(options.force), resolve, reject });
  void drain();
 });
}
// A saved order ID is the only remote payload. Local mode is used only when the
// server explicitly returns it (or outside an authenticated PDV screen).
export async function printOrder(order:Order,serviceFeePct:number,options:{manual?:boolean;force?:boolean;target?:PrintTarget;automatic?:boolean}={}):Promise<PrintDestination>{
 const deadline=Date.now()+15000;
 while(isSaving()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
 if(isSaving())throw new Error('Aguarde salvar a comanda antes de imprimir.');
 const destination=await routeOrderPrint(order.id,options.target??'cashier',options.automatic===true||!options.manual);
 if(destination==='central')return destination;
 await printOrderLocally(order,serviceFeePct,options);
 return 'local';
}
// Imprime o cupom de entrega com endereço. Manual e sem registro de automática:
// o entregador pode reimprimir quantas vezes precisar.
function printDeliveryTicketLocally(delivery: Delivery,central=false,deadline?:number,deviceReceipt?:CentralJob['deviceReceipt']) {
 return new Promise<void>((resolve, reject) => {
  const order = { id: 'delivery-' + delivery.id, number: delivery.number, items: [] } as unknown as Order;
  queue.push({ target: undefined,central,deadline,deviceReceipt, order, pct: 0, manual: true, force: true, text: columns => formatDeliveryTicket(delivery, columns), qrDelivery: delivery, resolve, reject });
  void drain();
 });
}
export async function printDeliveryTicket(delivery:Delivery):Promise<PrintDestination>{
 const destination=await routeOrderPrint(delivery.order_id,'delivery',false);
 if(destination==='central')return destination;
 await printDeliveryTicketLocally(delivery);return 'local';
}
// A claimed job bypasses remote routing, using the existing serialized local
// printer adapter, canonical order from the server and the fixed Epson format.
export async function printCentralJob(job:CentralJob):Promise<void>{
 // Leave time for the browser adapter's 120-second timeout within the 3-minute lease.
 const deadline=Date.now()+45000;
 if(job.target==='delivery'){
  if(job.deviceReceipt){
   if(!job.deviceReceipt.delivery)throw new Error('Entrega não encontrada para imprimir.');
   await printDeliveryTicketLocally(job.deviceReceipt.delivery,true,deadline,job.deviceReceipt);return;
  }
  const result=await supabase.rpc('read_delivery_board' as never);
  if(result.error)throw new Error('Não foi possível consultar a entrega para imprimir.');
  const board=result.data as unknown as {deliveries?:Delivery[]}|null;
  const delivery=board?.deliveries?.find(item=>item.order_id===job.order.id);
  if(!delivery)throw new Error('Entrega não encontrada para imprimir.');
  await printDeliveryTicketLocally(delivery,true,deadline);return;
 }
 await printOrderLocally(job.order,job.pct,{manual:true,force:true,target:job.target,central:true,deadline,deviceReceipt:job.deviceReceipt});
}
export async function testPrinter(target?: PrintTarget) {
 await connectPrinter();
 const printerName = await ensurePrinter(target);
 const date = new Date();
 const columns = receiptColumnsForPrinter(printerName, printerPreferences.printerModel);
 const paperWidth = paperWidthForPrinter(printerName, printerPreferences.printerModel);
 const { line, center, wrap } = receiptLayout(columns);
 await sendText(printerName, [center('TESTE DE ALINHAMENTO'), line, center(`PAPEL ${paperWidth} MM / ${columns} COLUNAS`), 'INICIO DA LINHA', 'PEDIDO COMPLETO', 'SUBTOTAL', 'TOTAL', '1234567890', 'R$ 123,45', 'ABCDEFGHIJKLMNOPQRSTUVWX', '-'.repeat(columns), 'FIM DA LINHA', line, ...wrap('Impressora: ' + printerName), date.toLocaleString('pt-BR'), '', '', '', ''].join('\n'));
}

