import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { ImageOff, LoaderCircle, Mic, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { whatsappMedia } from '@/lib/whatsapp.functions';
import { base64ToBlob, type WhatsAppMediaKind } from '@/lib/whatsapp-media';

// Files already opened stay in memory so refreshing the conversation never downloads them again.
const opened = new Map<string, string>();

export function WhatsAppMedia({ id, kind }: { id: string; kind: WhatsAppMediaKind }) {
  const download = useServerFn(whatsappMedia);
  const [url, setUrl] = useState<string | null>(() => opened.get(id) ?? null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const holder = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const file = await download({ data: { id } });
      if (!file.ok) { setError(file.error); setState('error'); return; }
      const next = URL.createObjectURL(base64ToBlob(file.data, file.mime));
      opened.set(id, next);
      setUrl(next);
      setState('idle');
    } catch {
      setError('Não foi possível abrir o arquivo.');
      setState('error');
    }
  }, [download, id]);

  useEffect(() => {
    if (kind !== 'image' || url || state !== 'idle') return;
    const node = holder.current;
    if (!node) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); void load(); }
    }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [kind, url, state, load]);

  const failed = state === 'error' && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><ImageOff size={14} className="shrink-0" /><span>{error}</span><Button size="sm" variant="ghost" onClick={() => void load()}><RefreshCw size={13} />Tentar de novo</Button></div>;

  if (kind === 'audio') return <div className="mb-1 min-w-56">
    {url ? <audio controls autoPlay={autoPlay} src={url} className="h-11 w-72 max-w-full" aria-label="Áudio do cliente" />
      : state === 'error' ? failed
      : <Button variant="outline" className="h-11 w-full justify-start gap-2" disabled={state === 'loading'} onClick={() => { setAutoPlay(true); void load(); }}>{state === 'loading' ? <LoaderCircle size={16} className="animate-spin" /> : <Mic size={16} />}{state === 'loading' ? 'Abrindo áudio…' : 'Ouvir áudio'}</Button>}
  </div>;

  return <div ref={holder} className="mb-1">
    {url ? <button type="button" className="block overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:ring-ring" aria-label="Ampliar foto" onClick={() => setZoom(true)}><img src={url} alt="Foto enviada na conversa" className="h-56 w-72 max-w-full object-cover" /></button>
      : state === 'error' ? failed
      : <div role="status" className="grid h-56 w-72 max-w-full place-items-center rounded-lg bg-background/40 text-xs text-muted-foreground"><span className="flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" />Abrindo foto…</span></div>}
    {url && <Dialog open={zoom} onOpenChange={setZoom}><DialogContent className="max-h-[92dvh] w-[calc(100%_-_2rem)] max-w-3xl overflow-auto p-3"><DialogTitle className="sr-only">Foto da conversa</DialogTitle><DialogDescription className="sr-only">Foto enviada pelo WhatsApp em tamanho ampliado.</DialogDescription><img src={url} alt="Foto enviada na conversa ampliada" className="mx-auto max-h-[82dvh] w-auto max-w-full rounded-lg object-contain" /></DialogContent></Dialog>}
  </div>;
}
