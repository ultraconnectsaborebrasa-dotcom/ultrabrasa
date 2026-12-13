import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, Bot, PackageX, Power, Timer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { whatsappSetAutoReply, whatsappSetStockExhausted, whatsappSetTemporaryStock } from '@/lib/whatsapp-robot-toggle.functions';

type RobotMode = { enabled: boolean; stockExhausted: boolean; circuitPaused: boolean; stockUntil?: string | null };
type Props = RobotMode & { circuitReason: string; onChange: (mode: RobotMode) => void };

export function WhatsAppRobotToggle({ enabled, stockExhausted, circuitPaused, circuitReason, stockUntil, onChange }: Props) {
  const [busy, setBusy] = useState<'robot' | 'stock' | 'temporary' | null>(null);
  const setAutoReply = useServerFn(whatsappSetAutoReply);
  const setStockExhausted = useServerFn(whatsappSetStockExhausted);
  const setTemporaryStock = useServerFn(whatsappSetTemporaryStock);
  const normalFlow = enabled && !stockExhausted && !circuitPaused;

  async function toggleRobot(next: boolean) {
    setBusy('robot');
    try {
      const result = await setAutoReply({ data: { enabled: next } });
      onChange({ enabled: result.enabled, stockExhausted: false, circuitPaused: false });
      toast.success(next ? 'Robô ativado' : 'Robô desativado', {
        description: next
          ? circuitPaused
            ? 'O bloqueio técnico foi limpo. Novas mensagens serão processadas; conclua a configuração indicada no aviso.'
            : 'O atendimento automático normal foi restaurado. Conversas assumidas pela equipe continuam manuais.'
          : 'Novas respostas automáticas e as que estavam na fila foram interrompidas.',
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível alterar o robô');
    } finally {
      setBusy(null);
    }
  }

  async function toggleStockExhausted() {
    const next = stockUntil ? true : !stockExhausted;
    setBusy('stock');
    try {
      const result = await setStockExhausted({ data: { enabled: next } });
      onChange({ enabled: next ? true : enabled, stockExhausted: result.stockExhausted, circuitPaused });
      toast.success(next ? 'Aviso de estoque esgotado ativado' : 'Atendimento normal restaurado', {
        description: next
          ? 'O cardápio ficou indisponível e quem falar com a loja receberá o aviso de encerramento, sem mensagem em massa.'
          : 'O cardápio e o roteiro automático de pedidos voltaram a funcionar.',
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível alterar o aviso de estoque');
    } finally {
      setBusy(null);
    }
  }

  async function pauseThreeHours() {
    setBusy('temporary');
    try {
      const result = await setTemporaryStock();
      onChange({ enabled: true, stockExhausted: true, circuitPaused, stockUntil: result.stockUntil });
      toast.success('Estoque encerrado por 3 horas', { description: 'O atendimento retorna automaticamente após o prazo. Horários da loja e conversas manuais continuam respeitados.' });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível programar o retorno');
    } finally { setBusy(null); }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('inline-flex items-center gap-1.5 px-1 text-xs font-semibold', normalFlow ? 'text-success' : stockExhausted || circuitPaused ? 'text-warning' : 'text-muted-foreground')}>
          {stockExhausted ? <PackageX size={16} /> : circuitPaused ? <AlertTriangle size={16} /> : <Bot size={16} />}
          {stockExhausted ? 'Estoque esgotado' : circuitPaused ? 'Envio bloqueado' : `Robô ${enabled ? 'ligado' : 'desligado'}`}
        </span>
        <Button
          type="button"
          size="sm"
          variant={enabled ? 'destructive' : 'default'}
          aria-pressed={enabled}
          aria-label={enabled ? 'Desligar robô do WhatsApp' : 'Ligar robô do WhatsApp'}
          disabled={busy !== null}
          onClick={() => void toggleRobot(!enabled)}
        >
          <Power /> {busy === 'robot' ? 'Salvando…' : enabled ? 'Desligar robô' : 'Ligar robô'}
        </Button>
        {enabled && (stockExhausted || circuitPaused) && <Button type="button" size="sm" variant="outline" aria-label="Ativar robô do WhatsApp" disabled={busy !== null} onClick={() => void toggleRobot(true)}><Bot /> Retomar atendimento normal</Button>}
        <Button
          type="button"
          size="sm"
          variant={stockExhausted ? 'default' : 'outline'}
          aria-pressed={stockExhausted}
          aria-label={stockUntil ? 'Manter estoque encerrado até retomar manualmente' : stockExhausted ? 'Encerrar aviso de estoque esgotado' : 'Ativar aviso de estoque esgotado'}
          disabled={busy !== null}
          onClick={() => void toggleStockExhausted()}
        >
          <PackageX /> {busy === 'stock' ? 'Salvando…' : stockUntil ? 'Manter encerrado · manual' : stockExhausted ? 'Encerrar aviso' : 'Estoque encerrado · manual'}
        </Button>
        <Button type="button" size="sm" variant="outline" aria-label="Estoque encerrado por 3 horas" disabled={busy !== null} onClick={() => void pauseThreeHours()}><Timer /> {busy === 'temporary' ? 'Salvando…' : 'Estoque encerrado · 3 horas'}</Button>
      </div>
      {stockUntil && stockExhausted && <p role="status" className="text-xs text-warning">Retorno automático às {new Date(stockUntil).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}. Para não retornar sozinho, escolha “Manter encerrado · manual”.</p>}
      {circuitPaused && <p role="alert" className="max-w-md rounded-lg border border-warning/30 bg-warning/10 p-2 text-xs text-warning">{circuitReason || 'O WhatsApp bloqueou os envios. Resolva a configuração da conta e ative o robô novamente.'}</p>}
    </div>
  );
}
