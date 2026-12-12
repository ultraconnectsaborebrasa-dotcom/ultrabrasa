import { useRef, useState } from 'react';
import { Download, LoaderCircle, Users } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { whatsappExportContacts } from '@/lib/whatsapp-contact-export.functions';
import { buildContactExport, collectContactPages } from '@/lib/whatsapp-contact-export';
import { deliverFile } from '@/lib/download-file';

export function WhatsAppContactExport() {
  const read = useServerFn(whatsappExportContacts);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof buildContactExport> | null>(null);
  const [error, setError] = useState('');
  const generation = useRef(0);

  async function prepare() {
    const current = ++generation.current;
    setOpen(true); setBusy(true); setError(''); setResult(null);
    try {
      const rows = await collectContactPages(async cursor => {
        if (generation.current !== current) throw new Error('Exportação cancelada.');
        return read({ data: { cursor } });
      });
      if (generation.current === current) setResult(buildContactExport(rows));
    } catch (failure) {
      if (generation.current === current) setError(failure instanceof Error ? failure.message : 'Não foi possível preparar os contatos.');
    } finally { if (generation.current === current) setBusy(false); }
  }

  return <>
    <Button variant="outline" size="sm" onClick={() => void prepare()}><Users /> Exportar contatos</Button>
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) generation.current++; }}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Contatos do WhatsApp</DialogTitle>
          <DialogDescription>Arquivo de contatos para importar na agenda do celular.</DialogDescription>
        </DialogHeader>
        {busy && <div role="status" className="flex items-center gap-2 text-sm"><LoaderCircle className="animate-spin" size={18} /> Preparando contatos…</div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {result && <div className="space-y-2 text-sm">
          <p className="font-semibold">{result.count} contatos com nome e telefone</p>
          <p className="text-muted-foreground">Nomes recebidos do perfil do WhatsApp, sem repetir números. Inclui conversas antigas e arquivadas ainda cadastradas.</p>
          {result.skipped > 0 && <p className="text-muted-foreground">{result.skipped} registros sem nome ou telefone válido não foram incluídos.</p>}
          {result.count > 0 && <p>Abra o arquivo no celular e importe na agenda. Depois, permita ao WhatsApp acessar seus contatos.</p>}
        </div>}
        <DialogFooter>
          {error && <Button variant="outline" onClick={() => void prepare()}><Users /> Tentar novamente</Button>}
          <Button disabled={busy || !result?.count} onClick={() => {
            if (!result?.count) return;
            void deliverFile(new Blob([result.content], { type: 'text/vcard;charset=utf-8' }), 'contatos-whatsapp-ultraconnect.vcf').catch(() => toast.error('Não foi possível baixar os contatos. Tente novamente.'));
          }}><Download /> Baixar contatos</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}