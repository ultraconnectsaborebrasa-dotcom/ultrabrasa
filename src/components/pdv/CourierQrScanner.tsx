import { useEffect, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { deliveryQrToken } from '@/lib/delivery-qr';

export function CourierQrScanner({ onAssigned }: { onAssigned: () => void }) {
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const lock = useRef(false);
  const assigned = useRef(onAssigned);
  assigned.current = onAssigned;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    const closeCamera = () => {
      stop?.();
      const stream = video.current?.srcObject;
      if (typeof MediaStream !== 'undefined' && stream instanceof MediaStream) stream.getTracks().forEach(track => track.stop());
    };
    async function start() {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (cancelled || !video.current) return;
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video.current, (decoded, _error, controls) => {
          if (!decoded || cancelled || lock.current) return;
          const token = deliveryQrToken(decoded.getText());
          if (!token) { setError('Este QR code não é de uma comanda de entrega.'); return; }
          lock.current = true;
          controls.stop();
          setReading(true);setError('');
          void Promise.resolve(supabase.rpc('claim_night_delivery_qr', { p_token: token })).then(({ data, error }) => {
            if (cancelled) return;
            if (error) { setError(error.message); return; }
            const response = data as { number: number; alreadyAssigned: boolean };
            setResult(response.alreadyAssigned ? `Pedido #${response.number} já está designado para você.` : `Pedido #${response.number} pronto e designado para você.`);
            assigned.current();
          }).catch(() => { if (!cancelled) setError('A conexão foi interrompida. Feche o leitor e leia novamente; o mesmo código não duplica a designação.'); }).finally(() => { if (!cancelled) setReading(false); });
        });
        stop = () => controls.stop();
        if (cancelled) closeCamera();
      } catch {
        if (!cancelled) setError('Não foi possível abrir a câmera. Autorize o acesso nas configurações do celular. No aplicativo antigo, use o site pelo Chrome.');
      }
    }
    void start();
    return () => { cancelled = true; closeCamera(); };
  }, [open]);
  return <>
    <Button className="h-14 w-full text-base font-bold" onClick={() => { lock.current = false; setError(''); setResult(''); setOpen(true); }}><ScanLine size={22} />Ler QR code da comanda</Button>
    <Dialog open={open} onOpenChange={value => { if (!reading) setOpen(value); }}>
      <DialogContent className="max-w-md"><DialogTitle>Ler comanda da noite</DialogTitle><DialogDescription>Aponte para o QR code impresso. A entrega ficará pronta e designada para você, sem dar baixa no pagamento.</DialogDescription>
        {!result && <video ref={video} autoPlay muted playsInline aria-label="Câmera para ler comanda" className="aspect-square w-full rounded-xl bg-muted object-cover" />}
        {reading && <p role="status">Designando entrega…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {result && <p role="status" className="rounded-lg bg-success/10 p-4 font-semibold text-success">{result}</p>}
        <Button variant="outline" disabled={reading} onClick={() => setOpen(false)}>Fechar leitor</Button>
      </DialogContent>
    </Dialog>
  </>;
}
