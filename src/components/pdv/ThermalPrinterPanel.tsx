import { useEffect, useState } from 'react';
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
      <div className="space-y-1"><div className="text-sm font-medium">Abrir impressão ao enviar à cozinha</div><p className="text-xs text-muted-foreground">A confirmação na janela de impressão continua necessária.</p></div>
      <input aria-label="Impressão automática" type="checkbox" checked={autoPrint} onChange={e => { setAutoPrint(e.target.checked); printerPreferences.autoPrintEnabled = e.target.checked; }} className="mt-1 h-4 w-4 accent-primary"/>
    </div>
    <div className="flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
      <CircleAlert size={16} className="mt-0.5 shrink-0"/>
      <p>Na janela de impressão, escolha a Epson física, papel de 80 mm para a TM-T20, escala 100%, sem cabeçalhos e rodapés. O navegador não identifica a impressora USB nem confirma se saiu papel. Não é necessário QZ Tray.</p>
    </div>
  </div>;
}
