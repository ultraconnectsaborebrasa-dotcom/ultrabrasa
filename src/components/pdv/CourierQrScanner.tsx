import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { deliveryQrToken } from '@/lib/delivery-qr';
import { playReceiptTone } from '@/lib/notification-tones';

type CheckedOrder = { number: number; alreadyAssigned: boolean };

export function CourierQrScanner({ onAssigned }: { onAssigned: () => void }) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const [checked, setChecked] = useState<CheckedOrder[]>([]);
  const [retryToken, setRetryToken] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const lock = useRef(false);
  const attempted = useRef(new Set<string>());
  const sound = useRef<AudioContext | null>(null);
  const assigned = useRef(onAssigned);
  assigned.current = onAssigned;

  function openScanner() {
    lock.current = false;
    attempted.current.clear();
    setError(''); setResult(''); setChecked([]); setRetryToken(null); setReading(false);
    try {
      if (typeof AudioContext !== 'undefined') {
        const context = new AudioContext();
        sound.current = context;
        void context.resume().catch(() => {});
      }
    } catch { /* visual confirmation remains available */ }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    let cameraElement: HTMLVideoElement | null = null;
    const closeCamera = () => {
      try { stop?.(); } catch { /* Still release the camera stream. */ }
      const stream = cameraElement?.srcObject;
      if (typeof MediaStream !== 'undefined' && stream instanceof MediaStream) stream.getTracks().forEach(track => track.stop());
    };
    async function start() {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (cancelled || !video.current) return;
        cameraElement = video.current;
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, cameraElement, (decoded) => {
          if (!decoded || cancelled || lock.current) return;
          const token = deliveryQrToken(decoded.getText());
          if (!token) { setError('Este QR code não é de uma comanda de entrega.'); return; }
          const key = token.toLowerCase();
          if (attempted.current.has(key)) return;
          attempted.current.add(key);
          lock.current = true;
          setReading(true); setError(''); setResult(''); setRetryToken(null);
          void (async () => {
            try {
              const { data, error } = await supabase.rpc('claim_night_delivery_qr', { p_token: token });
              if (cancelled) return;
              if (error) { setError(error.message); setRetryToken(key); return; }
              const response = data as CheckedOrder | null;
              if (!response || typeof response.number !== 'number' || typeof response.alreadyAssigned !== 'boolean') {
                setError('Não foi possível confirmar a designação. Confira a conexão e leia novamente.');
                setRetryToken(key);
                return;
              }
              setChecked(previous => [...previous, response]);
              setResult(response.alreadyAssigned ? `Pedido #${response.number} já está designado para você.` : `Pedido #${response.number} pronto e designado para você.`);
              try {
                if (sound.current) playReceiptTone(sound.current, 0.5);
                navigator.vibrate?.(60);
              } catch { /* feedback is best-effort only */ }
              try { assigned.current(); } catch { /* assignment is confirmed; refresh can be requested separately */ }
            } catch {
              if (!cancelled) {
                setError('A conexão foi interrompida. Tente ler novamente; o mesmo código não duplica a designação.');
                setRetryToken(key);
              }
            } finally {
              if (!cancelled) { lock.current = false; setReading(false); }
            }
          })();
        });
        stop = () => controls.stop();
        if (cancelled) closeCamera();
      } catch {
        closeCamera();
        if (!cancelled) setError('Não foi possível abrir a câmera. Autorize Câmera nas permissões do aplicativo, feche este leitor e abra novamente. Em versões antigas do APK, atualize para a V10 ou use o site pelo Chrome.');
      }
    }
    void start();
    return () => {
      cancelled = true;
      closeCamera();
      const context = sound.current;
      sound.current = null;
      if (context) void context.close().catch(() => {});
    };
  }, [open]);

  return <>
    <Button className="h-16 w-full rounded-xl text-lg font-bold" onClick={openScanner}><ScanLine size={24} />Ler QR code da comanda</Button>
    <Dialog open={open} onOpenChange={value => { if (!lock.current) setOpen(value); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogTitle>Ler QR Code da comanda</DialogTitle>
        <DialogDescription>Leia as comandas uma após a outra. A leitura confirma o preparo, retira a comanda da cozinha e designa a entrega, sem iniciar a rota ou dar baixa no pagamento.</DialogDescription>
        <video ref={video} autoPlay muted playsInline aria-label="Câmera para ler comanda" className="aspect-[4/3] w-full rounded-xl bg-muted object-cover" />
        <div className="rounded-xl border bg-muted/40 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><CheckCircle2 size={18} className="text-success" /> {checked.length} {checked.length === 1 ? 'comanda conferida' : 'comandas conferidas'}</p>
          {checked.length > 0 && <ul aria-label="Comandas conferidas" className="mt-2 max-h-32 space-y-1 overflow-y-auto">
            {checked.map((order, index) => <li key={index} className="flex items-center justify-between gap-2 text-sm"><b>#{order.number}</b><span className="text-success">{order.alreadyAssigned ? 'Já designado' : 'Adicionado às entregas'}</span></li>)}
          </ul>}
        </div>
        {reading && <p role="status">Designando entrega…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {retryToken && <Button variant="outline" disabled={reading} onClick={() => { attempted.current.delete(retryToken); setRetryToken(null); setError(''); }}>Tentar ler novamente</Button>}
        {result && <p role="status" className="rounded-lg bg-success/10 p-3 text-sm font-semibold text-success">{result}</p>}
        {result && !reading && <p className="text-xs text-muted-foreground">Aponte para a próxima comanda.</p>}
        <Button className="h-12 w-full" disabled={reading} onClick={() => { if (!lock.current) setOpen(false); }}>Finalizar conferência</Button>
      </DialogContent>
    </Dialog>
  </>;
}
