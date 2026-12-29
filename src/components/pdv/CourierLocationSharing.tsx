import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, LocateFixed, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { isCourierLocationStale, saoPauloDay, shouldSendCourierPosition, type CourierOperations } from '@/lib/courier-operations';
import { useServerFn } from '@tanstack/react-start';
import { createAndroidDevicePair } from '@/lib/android-device.functions';
import { androidGpsHandoff, supportsAutomaticAndroidGps, supportsPersistentAndroidGps } from '@/lib/android-device';

const REQUIRED_MESSAGE = 'A localização é obrigatória durante o turno. Registre a saída para desativar.';

export function CourierLocationSharing() {
  const [nativeAndroid, setNativeAndroid] = useState<boolean | null>(null);
  const [automaticAndroid, setAutomaticAndroid] = useState(false);
  const [persistentAndroid, setPersistentAndroid] = useState(false);
  const [pairBusy, setPairBusy] = useState(false);
  const [pairStatus, setPairStatus] = useState('');
  const createPair = useServerFn(createAndroidDevicePair);
  useEffect(() => {
    setNativeAndroid(navigator.userAgent.includes('UltraconnectEntregas/'));
    setAutomaticAndroid(supportsAutomaticAndroidGps(navigator.userAgent));
    setPersistentAndroid(supportsPersistentAndroidGps(navigator.userAgent));
  }, []);
  const query = useQuery({
    queryKey: ['courier-location-sharing'],
    queryFn: async () => {
      const day = saoPauloDay();
      const { data, error } = await supabase.rpc('read_courier_operations', { p_from: day, p_to: day });
      if (error) throw new Error(error.message);
      return data as unknown as CourierOperations;
    },
    refetchInterval: 15000,
    gcTime: 0,
  });
  const id = query.data?.current_courier_id;
  const nativeLocation = query.data?.locations.find(location => location.courier_id === id);
  const open = query.data?.time_entries.some(entry => entry.courier_id === id && entry.exit_at === null) ?? false;
  const freshLocation = Boolean(open && nativeLocation && !isCourierLocationStale(nativeLocation.located_at));
  const [sharing, setSharing] = useState(true);
  const [permission, setPermission] = useState(false);
  const [status, setStatus] = useState('');
  const last = useRef<{ latitude: number; longitude: number; sentAt: number } | null>(null);
  const pairedAccount = useRef<string | null>(null);
  const pairedOpen = useRef(false);

  useEffect(() => {
    if (!automaticAndroid || !id) return;
    return () => { window.location.assign('/android-login#courier-gps=stop'); };
  }, [automaticAndroid, id]);

  useEffect(() => {
    if (!automaticAndroid || !id) return;
    if (pairedAccount.current === id && pairedOpen.current === open) return;
    // A paired device waiting before work must receive an explicit activation when the shift opens.
    if (pairedAccount.current === id && pairedOpen.current && !open) return;
    pairedAccount.current = id;
    pairedOpen.current = open;
    let active = true;
    setPairBusy(true);
    setPairStatus(open ? 'Ativando a localização obrigatória do turno…' : 'Conectando localização ao aplicativo…');
    void createPair().then(result => {
      if (active) {
        window.location.assign(androidGpsHandoff(result.code, open));
        setPairStatus(open ? 'Ativação enviada. Autorize a localização precisa no Android.' : 'Aparelho conectado. O GPS começa automaticamente após sua entrada.');
      }
    }).catch(() => {
      if (active) {
        pairedAccount.current = null;
        setPairStatus('Não foi possível conectar. Confira a internet e toque em Ativar localização.');
      }
    }).finally(() => { if (active) setPairBusy(false); });
    return () => { active = false; };
  }, [automaticAndroid, id, open, createPair]);

  useEffect(() => {
    if (nativeAndroid !== false || !id || !navigator.geolocation) return;
    const enabled = open || localStorage.getItem(`courier-gps-${id}`) !== 'off';
    if (open) localStorage.removeItem(`courier-gps-${id}`);
    setSharing(enabled);
    setStatus(open ? 'Conectando GPS de alta precisão…' : enabled ? 'Autorização pronta. O compartilhamento começa com o turno.' : 'Localização desativada após o turno.');
  }, [id, nativeAndroid, open]);

  useEffect(() => {
    if (nativeAndroid !== false || !sharing || !open || !navigator.geolocation) return;
    let active = true;
    let watch: number | null = null;
    let sending = false;
    let locating = false;
    let denied = false;
    let latest: GeolocationPosition | null = null;
    last.current = null;
    const stop = () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; };
    const fail = (error: GeolocationPositionError) => {
      if (!active) return;
      locating = false;
      denied = error.code === 1;
      if (denied) { stop(); setPermission(false); }
      setStatus(denied ? 'Autorização necessária. Ative a localização precisa nas configurações do celular.' : 'GPS sem sinal. Tentando recuperar a melhor precisão…');
    };
    const send = async (position: GeolocationPosition) => {
      if (!active) return;
      locating = false;
      setPermission(true);
      latest = position;
      const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      const now = Date.now();
      if (sending || navigator.onLine === false || now - position.timestamp > 60000 || !shouldSendCourierPosition(last.current, next, now)) return;
      sending = true;
      try {
        const { error } = await supabase.rpc('update_courier_location', { p_latitude: next.latitude, p_longitude: next.longitude, p_accuracy: position.coords.accuracy });
        if (!active) return;
        if (error) setStatus('Sem conexão com a loja. Tentando reconectar automaticamente…');
        else {
          last.current = { ...next, sentAt: now };
          setStatus(`Atualizado às ${new Date(now).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · precisão de ${Math.round(position.coords.accuracy)} m.`);
        }
      } catch { if (active) setStatus('Sem conexão com a loja. Tentando reconectar automaticamente…'); }
      finally { sending = false; }
    };
    const locate = () => {
      if (!active || denied || locating || document.visibilityState !== 'visible') return;
      locating = true;
      navigator.geolocation.getCurrentPosition(position => void send(position), fail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    };
    const start = () => {
      stop();
      if (document.visibilityState !== 'visible') return;
      denied = false;
      locating = false;
      setStatus('Buscando a posição mais precisa…');
      watch = navigator.geolocation.watchPosition(position => void send(position), fail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
      locate();
    };
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || denied) return;
      if (latest && Date.now() - latest.timestamp < 20000) void send(latest);
      else {
        stop();
        watch = navigator.geolocation.watchPosition(position => void send(position), fail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
        locate();
      }
    }, 20000);
    start();
    document.addEventListener('visibilitychange', start);
    window.addEventListener('online', start);
    return () => {
      active = false;
      stop();
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', start);
      window.removeEventListener('online', start);
    };
  }, [sharing, open, nativeAndroid, id]);

  async function toggleBrowserLocation() {
    if (!id) return;
    if (open && sharing) { setStatus(REQUIRED_MESSAGE); return; }
    if (sharing) {
      setSharing(false);
      localStorage.setItem(`courier-gps-${id}`, 'off');
      const { error } = await supabase.rpc('disable_courier_location');
      setStatus(error?.message ?? 'Localização desativada. Ela será reativada ao iniciar o próximo turno.');
    } else {
      localStorage.setItem(`courier-gps-${id}`, 'on');
      setSharing(true);
      last.current = null;
      setStatus('Localização autorizada; o compartilhamento começa com o turno.');
    }
  }

  async function activateNative() {
    setPairBusy(true);
    setPairStatus('');
    try {
      const result = await createPair();
      window.location.assign(androidGpsHandoff(result.code, true));
      setPairStatus('Ativação enviada. Autorize a localização precisa e os avisos do Android.');
    } catch { setPairStatus('Não foi possível conectar. Confira a internet e tente novamente.'); }
    finally { setPairBusy(false); }
  }

  async function disableNative() {
    if (open) { setPairStatus(REQUIRED_MESSAGE); return; }
    if (automaticAndroid) window.location.assign('/android-login#courier-gps=pause');
    const { error } = await supabase.rpc('disable_courier_location');
    setPairStatus(error?.message ?? 'Localização desativada após o turno.');
  }

  const connected = nativeAndroid ? freshLocation : Boolean(open && sharing && permission && !query.error);
  const headline = open ? connected ? 'Localização ativa' : 'Ative a localização para trabalhar' : 'Fora do turno';
  const description = nativeAndroid
    ? freshLocation ? 'A loja está recebendo sua posição ao vivo.' : pairStatus || (open ? REQUIRED_MESSAGE : 'O GPS será ativado automaticamente na próxima entrada.')
    : query.error?.message ?? status;

  return <section aria-label="Minha localização" className="overflow-hidden rounded-3xl border bg-card shadow-sm">
    <div className={`h-1.5 ${connected ? 'bg-success' : open ? 'bg-warning' : 'bg-muted'}`} />
    <div className="p-5">
      <div className="flex items-start gap-4">
        <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${connected ? 'bg-success/10 text-success' : open ? 'bg-warning/10 text-warning' : 'bg-muted text-muted-foreground'}`}><LocateFixed size={25} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">GPS do entregador</p>
          <h2 className="mt-0.5 text-xl font-black">{headline}</h2>
          <p role="status" className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p>
        </div>
      </div>

      {open && <div className="mt-4 flex items-start gap-2 rounded-2xl bg-primary/10 p-3 text-xs leading-5 text-primary"><ShieldCheck className="mt-0.5 shrink-0" size={16} /><p><b>Obrigatória até a saída.</b> Não é possível pausar durante o turno; ao registrar a saída, o compartilhamento é encerrado.</p></div>}
      {nativeLocation && <dl className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-muted/50 p-3"><dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Última posição</dt><dd className="mt-1 text-sm font-bold">{new Date(nativeLocation.located_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</dd></div>
        <div className="rounded-2xl bg-muted/50 p-3"><dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Precisão</dt><dd className="mt-1 text-sm font-bold">{Math.round(nativeLocation.accuracy_meters)} metros</dd></div>
      </dl>}

      <div className="mt-4 space-y-2">
        {nativeAndroid ? <>
          {automaticAndroid && <Button className="h-12 w-full rounded-2xl" disabled={!id || pairBusy} onClick={() => void activateNative()}><RefreshCw size={18} className={pairBusy ? 'animate-spin' : ''} />{pairBusy ? 'Conectando…' : connected ? 'Verificar localização' : 'Ativar localização'}</Button>}
          {!automaticAndroid && <p className="rounded-2xl bg-warning/10 p-3 text-xs text-warning">Instale a versão atualizada do aplicativo para ativar a localização automaticamente, sem copiar códigos.</p>}
          {!open && <Button className="w-full rounded-2xl" variant="outline" disabled={!id} onClick={() => void disableNative()}>Desativar localização</Button>}
        </> : !open && <Button className="h-11 w-full rounded-2xl" variant={sharing ? 'outline' : 'default'} disabled={!id} onClick={() => void toggleBrowserLocation()}>{sharing ? 'Desativar localização' : 'Autorizar localização'}</Button>}
      </div>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground"><CheckCircle2 size={13} /> Alta precisão · {persistentAndroid ? "durante o turno, mesmo em segundo plano" : nativeAndroid ? "com o aplicativo aberto ou minimizado" : "com a página visível"}</p>
    </div>
  </section>;
}
