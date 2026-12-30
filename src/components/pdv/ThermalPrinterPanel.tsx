import { useEffect, useState } from 'react';
import { RemotePrintPanel } from './RemotePrintPanel';
import { CircleAlert, LoaderCircle, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { pendingPrintIds, printerPreferences, testPrinter, type PrintTarget } from '@/services/thermalPrinter';
import type { PrinterModel } from '@/lib/printer-models';

export function ThermalPrinterPanel() {
  const [autoPrint, setAutoPrint] = useState(printerPreferences.autoPrintEnabled);
  const [model, setModel] = useState<PrinterModel>(printerPreferences.printerModel);
  const [busy, setBusy] = useState('');
  const [pending, setPending] = useState<string[]>(pendingPrintIds());
  useEffect(() => {
    const timer = window.setInterval(() => setPending(pendingPrintIds()), 2000);
    return () => window.clearInterval(timer);
  }, []);
  async function test(target?: PrintTarget) {
    setBusy(target ?? 'test');
    try { await testPrinter(target); toast.info('Janela de impressão encerrada. Confira se o cupom saiu na Epson.'); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Falha ao abrir impressão.'); }
    finally { setBusy(''); }
  }
  return <div className="space-y-4">
    <RemotePrintPanel/>
    <div className="flex items-center gap-2 text-sm font-medium text-success"><Printer size={18}/> Epson · impressão pelo sistema</div>
    {pending.length > 0 && <p className="text-xs text-warning">{pending.length} pedido(s) aguardando impressão</p>}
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
      <div className="space-y-1"><div className="text-sm font-medium">Impressão automática local</div><p className="text-xs text-muted-foreground">Usado apenas quando a central remota está desativada; a central tem sua própria fila automática.</p></div>
      <input aria-label="Impressão automática" type="checkbox" checked={autoPrint} onChange={e => { setAutoPrint(e.target.checked); printerPreferences.autoPrintEnabled = e.target.checked; }} className="mt-1 h-4 w-4 accent-primary"/>
    </div>
    <div className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
      <CircleAlert size={16} className="mt-0.5 shrink-0"/>
      <div className="space-y-2">
        <p className="font-medium text-foreground">Impressão automática, sem programa extra</p>
        <ol className="list-decimal space-y-1 pl-4">
          <li>No Windows, deixe a Epson TM-T20 como impressora padrão (Configurações → Impressoras).</li>
          <li>Clique com o botão direito no atalho do Chrome ou Edge → Propriedades.</li>
          <li>No campo Destino, depois das aspas, acrescente um espaço e <code className="rounded bg-muted px-1">--kiosk-printing</code>.</li>
          <li>Feche todas as janelas do navegador e abra o PDV por esse atalho.</li>
        </ol>
        <p>Pronto: os cupons vão direto para a Epson. Na primeira impressão, confira papel 80 mm, escala 100% e sem cabeçalhos e rodapés. Não precisa de QZ Tray.</p>
      </div>
    </div>
  </div>;
}
