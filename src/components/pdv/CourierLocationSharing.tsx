import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { isCourierLocationStale, saoPauloDay, shouldSendCourierPosition, type CourierOperations } from '@/lib/courier-operations';
import { useServerFn } from '@tanstack/react-start';
import { createAndroidDevicePair } from '@/lib/android-device.functions';
import { androidGpsHandoff, supportsAutomaticAndroidGps } from '@/lib/android-device';

export function CourierLocationSharing() {
  const [nativeAndroid, setNativeAndroid] = useState<boolean | null>(null);
  const [automaticAndroid, setAutomaticAndroid] = useState(false);
  const [pairBusy, setPairBusy] = useState(false);
  const [pairStatus, setPairStatus] = useState('');
  const createPair = useServerFn(createAndroidDevicePair);
  useEffect(() => { setNativeAndroid(navigator.userAgent.includes('UltraconnectEntregas/')); setAutomaticAndroid(supportsAutomaticAndroidGps(navigator.userAgent)); }, []);
  const query = useQuery({ queryKey: ['courier-location-sharing'], queryFn: async () => {
    const day = saoPauloDay();const { data, error } = await supabase.rpc('read_courier_operations', { p_from: day, p_to: day });
    if (error) throw new Error(error.message);return data as unknown as CourierOperations;
  }, refetchInterval: 15000, gcTime: 0 });
  const id = query.data?.current_courier_id;
  const nativeLocation = query.data?.locations.find(location => location.courier_id === id);
  const open = query.data?.time_entries.some(entry => entry.courier_id === id && entry.exit_at === null) ?? false;
  const [sharing, setSharing] = useState(false);
  const [permission, setPermission] = useState(false);
  const [status, setStatus] = useState('');
  const last = useRef<{latitude:number;longitude:number;sentAt:number}|null>(null);
  const activatedAccount = useRef<string | null>(null);
  useEffect(() => {
    if (!automaticAndroid || !id) return;
    return () => { window.location.assign('/android-login#courier-gps=stop'); };
  }, [automaticAndroid, id]);
  useEffect(() => {
    if (!automaticAndroid || !id || activatedAccount.current === id) return;
    activatedAccount.current = id;
    let active = true;
    setPairBusy(true);setPairStatus('Conectando localização ao aplicativo…');
    void createPair().then(result => {
      if (active) { window.location.assign(androidGpsHandoff(result.code));setPairStatus('Ativação enviada ao aplicativo. Autorize a localização e os avisos do Android.'); }
    }).catch(() => { if (active) { activatedAccount.current = null;setPairStatus('Não foi possível conectar. Confira a internet e toque em Ativar localização.'); } })
      .finally(() => { if (active) setPairBusy(false); });
    return () => { active = false;activatedAccount.current = null; };
  }, [automaticAndroid, id, createPair]);
  useEffect(() => {
    if (nativeAndroid !== false || !id || !navigator.geolocation) return;
    const enabled = localStorage.getItem(`courier-gps-${id}`) !== 'off';setSharing(enabled);
    if (!enabled) { setStatus('Localização desativada por você.');return; }
    setStatus('GPS aguardando a entrada do turno.');
  }, [id, nativeAndroid]);
  useEffect(() => {
    if (nativeAndroid !== false || !sharing || !open || !navigator.geolocation) return;
    let active = true;let watch: number | null = null;let sending = false;let locating = false;let denied = false;
    let latest: GeolocationPosition | null = null;
    last.current = null;
    const stop = () => { if (watch !== null) navigator.geolocation.clearWatch(watch);watch=null; };
    const fail = (error: GeolocationPositionError) => {
      if (!active) return;
      locating = false;
      denied = error.code === 1;
      if (denied) { stop();setPermission(false); }
      setStatus(denied ? 'Acesso negado. Permita localização nas configurações do celular.' : 'GPS sem sinal. Tentando reconectar automaticamente…');
    };
    const send = async (position: GeolocationPosition) => {
      if (!active) return;
      locating = false;setPermission(true);latest = position;
      const next={latitude:position.coords.latitude,longitude:position.coords.longitude};const now=Date.now();
      if (sending || navigator.onLine === false || now-position.timestamp>60000 || !shouldSendCourierPosition(last.current,next,now)) return;
      sending = true;
      try {
        const {error}=await supabase.rpc('update_courier_location',{p_latitude:next.latitude,p_longitude:next.longitude,p_accuracy:position.coords.accuracy});
        if (!active) return;
        if(error)setStatus('Sem conexão com a loja. Tentando reconectar automaticamente…');
        else {last.current={...next,sentAt:now};setStatus(`GPS compartilhado às ${new Date(now).toLocaleTimeString('pt-BR')}.`);}
      } catch { if(active)setStatus('Sem conexão com a loja. Tentando reconectar automaticamente…'); }
      finally { sending = false; }
    };
    const locate = () => {
      if (!active || denied || locating || document.visibilityState !== 'visible') return;
      locating = true;
      navigator.geolocation.getCurrentPosition(position => void send(position),fail,{enableHighAccuracy:true,timeout:15000,maximumAge:0});
    };
    const start = () => {
      stop();if (document.visibilityState !== 'visible') return;
      denied = false;locating = false;
      setStatus('Conectando GPS do celular…');
      watch=navigator.geolocation.watchPosition(position => void send(position),fail,{enableHighAccuracy:true,timeout:15000,maximumAge:5000});
      locate();
    };
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || denied) return;
      if (latest && Date.now()-latest.timestamp<20000) void send(latest);
      else { stop();watch=navigator.geolocation.watchPosition(position => void send(position),fail,{enableHighAccuracy:true,timeout:15000,maximumAge:0});locate(); }
    },20000);
    start();document.addEventListener('visibilitychange',start);window.addEventListener('online',start);
    return ()=>{active=false;stop();window.clearInterval(heartbeat);document.removeEventListener('visibilitychange',start);window.removeEventListener('online',start);};
  },[sharing,open,nativeAndroid,id]);
  async function toggle(){
    if(!id)return;
    if(sharing){setSharing(false);localStorage.setItem(`courier-gps-${id}`,'off');const {error}=await supabase.rpc('disable_courier_location');setStatus(error?.message??'Localização desativada.');}
    else{localStorage.setItem(`courier-gps-${id}`,'on');setSharing(true);last.current=null;setStatus('GPS autorizado; conectando durante o turno.');}
  }
  async function activateNative() {
    setPairBusy(true);setPairStatus('');
    try { const result = await createPair();window.location.assign(androidGpsHandoff(result.code, true));setPairStatus('Ativação enviada ao aplicativo. Autorize a localização e os avisos do Android.'); }
    catch { setPairStatus('Não foi possível conectar. Confira a internet e tente novamente.'); }
    finally { setPairBusy(false); }
  }
  if (nativeAndroid) return <section className="space-y-2 border-y py-3">
    <div className="flex flex-wrap items-center gap-2"><h2 className="flex-1 text-sm font-bold">Minha localização</h2>
      {automaticAndroid && <Button size="sm" variant="outline" disabled={!id || pairBusy} onClick={() => void activateNative()}><LocateFixed size={16}/>{pairBusy ? 'Conectando…' : 'Ativar localização'}</Button>}
      <Button size="sm" variant="outline" disabled={!id} onClick={() => { if (automaticAndroid) window.location.assign('/android-login#courier-gps=pause');void supabase.rpc('disable_courier_location').then(({error}) => setPairStatus(error?.message ?? 'Localização desativada por você.')); }}>Desativar GPS</Button>
    </div>
    {!automaticAndroid && <p className="text-xs text-muted-foreground">Instale a versão atualizada do aplicativo para ativar a localização automaticamente, sem copiar códigos.</p>}
    <p role="status" className="text-xs text-muted-foreground">{open && nativeLocation && !isCourierLocationStale(nativeLocation.located_at) ? 'GPS conectado · posição recebida pela loja.' : pairStatus || (open ? 'Sem posição recente. Autorize a localização e os avisos do Android; use Ativar localização para tentar novamente.' : 'GPS aguardando a entrada do turno.')}</p>
    <p className="text-xs text-muted-foreground">Sem copiar códigos. A localização é compartilhada somente durante o turno, com o aplicativo aberto ou minimizado.</p>
    {nativeLocation && <p className="text-xs text-muted-foreground">Última posição recebida: {new Date(nativeLocation.located_at).toLocaleTimeString('pt-BR')} · precisão {Math.round(nativeLocation.accuracy_meters)} m</p>}
  </section>;
  return <section className="space-y-2 border-y py-3"><div className="flex flex-wrap items-center gap-2"><h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-bold"><LocateFixed size={18} className={sharing&&permission&&open?'text-success':'text-warning'}/>Minha localização</h2><Button size="sm" variant="outline" disabled={!id} onClick={()=>void toggle()}>{sharing?'Desativar':'Autorizar localização'}</Button></div><p role="status" className="text-xs text-muted-foreground">{query.error?.message??status}{permission&&sharing&&!open?' Compartilhamento começa após registrar a entrada do turno.':''}</p><p className="text-xs text-muted-foreground">Compartilhada durante o turno com o aplicativo aberto; desativada quando você sai do turno.</p></section>;
}