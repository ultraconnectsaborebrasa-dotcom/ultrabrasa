import { useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';

export function CourierSignOutButton({ signOut }: { signOut: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await signOut();
      setOpen(false);
    } catch {
      setError('Não foi possível sair. Tente novamente.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return <AlertDialog open={open} onOpenChange={value => { if (!inFlight.current) { setOpen(value); setError(''); } }}>
    <AlertDialogTrigger asChild>
      <Button type="button" className="ml-auto rounded-xl" size="icon" variant="ghost" aria-label="Sair da conta" title="Sair da conta" disabled={busy}><LogOut size={18} /></Button>
    </AlertDialogTrigger>
    <AlertDialogContent className="max-w-[min(90vw,420px)] rounded-xl">
      <AlertDialogHeader>
        <AlertDialogTitle>Deseja sair da sua conta?</AlertDialogTitle>
        <AlertDialogDescription>Você precisará entrar novamente para acessar as entregas.</AlertDialogDescription>
      </AlertDialogHeader>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
        <Button type="button" variant="destructive" disabled={busy} onClick={() => void confirm()}>{busy ? 'Saindo…' : 'Sair'}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
