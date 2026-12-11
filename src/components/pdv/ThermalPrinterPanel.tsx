import { useEffect, useState } from 'react';
import { CircleAlert, LoaderCircle, Printer, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { connectPrinter, disconnectPrinter, isPrinterConnected, listPrinters, pendingPrintIds, printerPreferences, printerSecurityMode, refreshPrinterSecurity, testPrinter, type PrintTarget } from '@/services/thermalPrinter';
import type { PrinterModel } from '@/lib/printer-models';

export function ThermalPrinterPanel() {
  const [autoPrint, setAutoPrint] = useState(printerPreferences.autoPrintEnabled);
  const [model, setModel] = useState<PrinterModel>(printerPreferences.printerModel);
  const [busy, setBusy] = useState('');
  const [pending, setPending] = useState<string[]>(pendingPrintIds());
  const [connected, setConnected] = useState(false);
  const [printers, setPrinters] = useState<string[]>([]);
  const [selected, setSelected] = useState(printerPreferences.selectedPrinter);
  const [kitchen, setKitchen] = useState(printerPreferences.kitchenPrinter);
  const [cashier, setCashier] = useState(printerPreferences.cashierPrinter);
  const [security, setSecurity] = useState(printerSecurityMode());
  useEffect(() => {
    const update = () => { setPending(pendingPrintIds()); setConnected(isPrinterConnected()); setSecurity(printerSecurityMode()); };
    update();
    void refreshPrinterSecurity().then(setSecurity).catch(() => {});
    const timer = window.setInterval(update, 2000);
    return () => window.clearInterval(timer);
  }, []);
  async function test(target?: PrintTarget) {
    setBusy(target ?? 'test');
    try { await testPrinter(target); setConnected(isPrinterConnected()); setSelected(printerPreferences.selectedPrinter); toast.success('Cupom enviado à Epson pelo QZ Tray.'); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Falha ao abrir impressão.'); }
    finally { setBusy(''); }
  }
  async function connectAndFind() {
    setBusy('connect');
    try { await connectPrinter(); setConnected(true); setPrinters(await listPrinters()); toast.success('QZ Tray conectado. Selecione a Epson.'); }
    catch (error) { setConnected(isPrinterConnected()); toast.error(error instanceof Error ? error.message : 'Não foi possível conectar ao QZ Tray.'); }
    finally { setBusy(''); }
  }
  return <div className="space-y-4">
    <div className={`flex items-center gap-2 text-sm font-medium ${connected ? 'text-success' : 'text-warning'}`}>{connected ? <Wifi size={18}/> : <WifiOff size={18}/>} {connected ? 'QZ Tray conectado' : 'QZ Tray desconectado'}</div>
    <p className={`text-xs ${security === 'verified' ? 'text-success' : 'text-muted-foreground'}`}>
      {security === 'verified' ? 'Assinatura do PDV ativa. O certificado também precisa estar autorizado no QZ Tray deste computador.' : security === 'anonymous' ? 'Assinatura do PDV indisponível: o QZ Tray pode pedir autorização a cada impressão.' : 'Conferindo a assinatura do PDV...'}
    </p>
    {pending.length > 0 && <p className="text-xs text-warning">{pending.length} pedido(s) aguardando impressão</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={!!busy} onClick={() => void connectAndFind()}>{busy === 'connect' ? <LoaderCircle className="animate-spin"/> : <RefreshCw/>}{connected ? 'Buscar impressoras' : 'Conectar QZ Tray'}</Button>
      {connected && <Button variant="outline" disabled={!!busy} onClick={async () => { setBusy('disconnect'); try { await disconnectPrinter(); setConnected(false); } catch (error) { toast.error(error instanceof Error ? error.message : 'Falha ao desconectar.'); } finally { setBusy(''); } }}>Desconectar</Button>}
    </div>
    {([['main', 'Impressora principal', selected], ['kitchen', 'Impressora da cozinha', kitchen], ['cashier', 'Impressora do caixa', cashier]] as const).map(([key, label, value]) => <div key={key} className="space-y-2">
      <label htmlFor={`qz-printer-${key}`} className="text-sm font-medium">{label}</label>
      <select id={`qz-printer-${key}`} value={value} onChange={e => {
        const name = e.target.value;
        if (key === 'main') { setSelected(name); printerPreferences.selectedPrinter = name; }
        else if (key === 'kitchen') { setKitchen(name); printerPreferences.kitchenPrinter = name; }
        else { setCashier(name); printerPreferences.cashierPrinter = name; }
      }} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
        <option value="">{key === 'main' ? 'Localizar automaticamente a Epson' : 'Usar impressora principal'}</option>
        {[...new Set([...printers, ...(value ? [value] : [])])].map(name => <option key={name} value={name}>{name}</option>)}
      </select>
    </div>)}
    <div className="space-y-2">
      <label htmlFor="thermal-printer-model" className="text-sm font-medium">Modelo e largura do papel</label>
      <select id="thermal-printer-model" value={model} onChange={e => { const value = e.target.value as PrinterModel; setModel(value); printerPreferences.printerModel = value; }} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
        <option value="auto">Formato salvo / Epson TM-T20</option>
        <option value="epson-tm-t20">Epson TM-T20 USB — 80 mm</option>
        <option value="thermal-58">Impressora térmica — 58 mm</option>
        <option value="thermal-80">Impressora térmica — 80 mm</option>
      </select>
    </div>
    <Button onClick={() => void test()} disabled={!!busy}>{busy === 'test' ? <LoaderCircle className="animate-spin"/> : <Printer/>} Imprimir teste</Button>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={!!busy} onClick={() => void test('kitchen')}><Printer/> Testar via da cozinha</Button>
      <Button variant="outline" disabled={!!busy} onClick={() => void test('cashier')}><Printer/> Testar via do caixa</Button>
    </div>
    <div className="flex items-start justify-between gap-4 border-t pt-4">
      <div className="space-y-1"><div className="text-sm font-medium">Imprimir automaticamente ao enviar à cozinha</div><p className="text-xs text-muted-foreground">Enviar diretamente à impressora selecionada pelo QZ Tray.</p></div>
      <input aria-label="Impressão automática" type="checkbox" checked={autoPrint} onChange={e => { setAutoPrint(e.target.checked); printerPreferences.autoPrintEnabled = e.target.checked; }} className="mt-1 h-4 w-4 accent-primary"/>
    </div>
    <div className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
      <CircleAlert size={16} className="mt-0.5 shrink-0"/>
      <p>Deixe o QZ Tray aberto neste computador e a Epson ligada. Com o certificado instalado, o PDV imprime direto; sem ele, autorize o PDV quando o QZ solicitar. Não abre a janela de impressão do navegador.</p>
    </div>
  </div>;
}
