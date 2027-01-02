import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Minus, Plus, ShoppingBag, X, MessageCircle, CheckCircle2, MapPin } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { brl } from '@/lib/pdv-store';
import { buildOrderMessage, confirmedCatalogCart, cartTotal, validateCheckout, hasCatalogLocation, whatsappLink, restorePlacedCatalogOrder, type PlacedCatalogOrder, type CartLine, type CheckoutForm, type PaymentChoice } from '@/lib/catalog';
import type { CatalogProduct } from '@/lib/catalog';
import { DrinkRecommendation } from './DrinkRecommendation';

const PIX_KEY = '73982423404';
function PixBox() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2 rounded-lg border border-primary p-3 text-sm">
      <p className="font-bold">Pix (celular): {PIX_KEY.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3')}</p>
      <p>Favorecido: Ultraconnect LTDA</p>
      <Button type="button" variant="outline" size="sm" onClick={() => { navigator.clipboard?.writeText(PIX_KEY).then(() => setCopied(true)); }}>{copied ? 'Chave copiada!' : 'Copiar chave Pix'}</Button>
      <p className="text-muted-foreground">Faça o Pix pelo app do seu banco e envie o comprovante no WhatsApp. Seu pedido é confirmado assim que o pagamento for conferido.</p>
    </div>
  );
}
const emptyForm: CheckoutForm = {
  customer: '', phone: '', type: 'Delivery',
  address: { street: '', number: '', neighborhood: '', complement: '', reference: '' },
  requestedTime: '', payment: null, needChange: false, cashFor: '', note: '',
};
const PAYMENTS: PaymentChoice[] = ['Pix', 'Crédito', 'Débito', 'Dinheiro'];
const PLACED_KEY = 'ub-catalog-last-order';
const GPS_TARGET_METERS = 30;
const GPS_REFINEMENT_MS = 8000;
const gpsAccuracy = (position: GeolocationPosition): number | null =>
  Number.isFinite(position.coords.accuracy) && position.coords.accuracy >= 0 ? position.coords.accuracy : null;

export function CatalogCheckout({ cart, setCart, open, setOpen, channel = 'catalog', orderingDisabled = false, drinks = [], emptyAction }: {
  cart: CartLine[]; setCart: (f: (c: CartLine[]) => CartLine[]) => void; open: boolean; setOpen: (v: boolean) => void;
  channel?: 'catalog' | 'daily-menu'; orderingDisabled?: boolean;
  drinks?: CatalogProduct[]; emptyAction?: ReactNode;
}) {
  const [form, setForm] = useState<CheckoutForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [locating, setLocating] = useState(false);
  const [refining, setRefining] = useState(false);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const stopRefinement = useRef<(() => void) | null>(null);
  const [restored, setRestored] = useState(false);
  const locationAttempted = useRef(false);
  const locationRequest = useRef(0);
  const [placed, setPlaced] = useState<PlacedCatalogOrder | null>(null);
  const keyRef = useRef<string | null>(null);
  const total = cartTotal(cart);

  useEffect(() => {
    const restore = () => {
      try {
        const saved = restorePlacedCatalogOrder(localStorage.getItem(PLACED_KEY));
        setPlaced(saved);
        if (!saved) localStorage.removeItem(PLACED_KEY);
      } catch { /* Storage may be unavailable. */ }
    };
    restore();
    const visible = () => { if (!document.hidden) restore(); };
    document.addEventListener('visibilitychange', visible);
    const timer = window.setInterval(restore, 60000);
    try { const f = localStorage.getItem('ub-catalog-customer'); if (f) setForm((x) => { const saved = JSON.parse(f) as Partial<CheckoutForm>; return { ...x, ...saved, address: { ...x.address, ...saved.address, latitude: '', longitude: '', notAtLocation: false } }; }); } catch { /* ignore */ }
    setRestored(true);
    return () => { document.removeEventListener('visibilitychange', visible); window.clearInterval(timer); };
  }, []);

  const set = <K extends keyof CheckoutForm>(k: K, v: CheckoutForm[K]) => { keyRef.current = null; setForm((f) => ({ ...f, [k]: v })); };
  const setAddr = (k: keyof CheckoutForm['address'], v: string) => { keyRef.current = null; setForm((f) => ({ ...f, address: { ...f.address, [k]: v } })); };
  const qty = (id: string, d: number) => { keyRef.current = null; setCart((c) => c.flatMap((l) => l.productId !== id ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: Math.min(99, l.qty + d) }])); };

  const cancelLocation = useCallback(() => {
    ++locationRequest.current;
    stopRefinement.current?.();
    stopRefinement.current = null;
  }, []);

  useEffect(() => () => { locationAttempted.current = false; cancelLocation(); }, [cancelLocation]);

  const captureLocation = useCallback(() => {
    cancelLocation();
    const request = locationRequest.current;
    locationAttempted.current = true;
    setRefining(false); setAccuracy(null); setError(null);
    keyRef.current = null;
    setForm(current => ({ ...current, address: { ...current.address, latitude: '', longitude: '' } }));
    const geo = navigator.geolocation;
    if (!geo) { setLocating(false); setError('Este navegador não permite localização. Abra o cardápio no navegador do celular.'); return; }
    setLocating(true);
    let bestAccuracy: number | null = null;
    const save = (position: GeolocationPosition) => {
      if (request !== locationRequest.current) return false;
      const latitude = String(position.coords.latitude), longitude = String(position.coords.longitude);
      if (!hasCatalogLocation({ ...emptyForm.address, latitude, longitude })) return false;
      const measured = gpsAccuracy(position);
      if (bestAccuracy !== null && (measured === null || measured >= bestAccuracy)) return false;
      bestAccuracy = measured;
      setAccuracy(measured);
      keyRef.current = null;
      setForm(current => ({ ...current, address: { ...current.address, latitude, longitude } }));
      return true;
    };
    const fail = (failure: GeolocationPositionError) => {
      if (request !== locationRequest.current) return;
      setLocating(false);
      setError(failure.code === 1 ? 'Permita a localização nas configurações do navegador para pedir entrega.' : 'Não foi possível obter sua localização. Ative o GPS e tente novamente.');
    };
    geo.getCurrentPosition(position => {
      if (request !== locationRequest.current) return;
      setLocating(false);
      if (!save(position)) { setError('Não foi possível obter uma localização válida. Tente novamente.'); return; }
      // Keep the best fix, then briefly refine only when the initial accuracy is low.
      // Never track movement after leaving the checkout or submitting the order.
      if (bestAccuracy === null || bestAccuracy <= GPS_TARGET_METERS || typeof geo.watchPosition !== 'function' || typeof geo.clearWatch !== 'function') return;
      let active = true;
      let watchId: number | undefined;
      let timer: number | undefined;
      const finish = () => {
        if (!active) return;
        active = false;
        if (timer !== undefined) window.clearTimeout(timer);
        if (watchId !== undefined) geo.clearWatch(watchId);
        if (stopRefinement.current === finish) stopRefinement.current = null;
        if (request === locationRequest.current) setRefining(false);
      };
      stopRefinement.current = finish;
      setRefining(true);
      timer = window.setTimeout(finish, GPS_REFINEMENT_MS);
      try {
        watchId = geo.watchPosition(next => {
          if (!active || request !== locationRequest.current) return;
          save(next);
          if (bestAccuracy !== null && bestAccuracy <= GPS_TARGET_METERS) finish();
        }, finish, { enableHighAccuracy: true, timeout: GPS_REFINEMENT_MS, maximumAge: 0 });
        // Some browsers may deliver a callback before returning the watch ID.
        if (!active) geo.clearWatch(watchId);
      } catch { finish(); }
    }, fail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }, [cancelLocation]);

  const locationActive = open && restored && cart.length > 0 && !orderingDisabled && form.type === 'Delivery' && !form.address.notAtLocation;
  useEffect(() => {
    if (!locationActive) {
      locationAttempted.current = false;
      cancelLocation();
      setLocating(false); setRefining(false); setAccuracy(null);
      setForm(current => current.address.latitude || current.address.longitude
        ? { ...current, address: { ...current.address, latitude: '', longitude: '' } }
        : current);
      return;
    }
    if (!locationAttempted.current && !locating && !hasCatalogLocation(form.address)) captureLocation();
  }, [locationActive, form.address, locating, captureLocation, cancelLocation]);

  async function submit() {
    if (sending) return;
    if (orderingDisabled) { setError('Cardápio indisponível no momento'); return; }
    const problem = validateCheckout(form, cart);
    if (problem) { setError(problem); return; }
    cancelLocation(); setRefining(false);
    setError(null); setSending(true);
    keyRef.current ??= crypto.randomUUID();
    const { data, error: rpcError } = await supabase.rpc('catalog_place_order', {
      _client_key: keyRef.current,
      _order: {
        channel, customer: form.customer, phone: form.phone, type: form.type, address: form.type !== 'Delivery' || form.address.notAtLocation ? { ...form.address, latitude: '', longitude: '' } : form.address, requestedTime: form.requestedTime,
        payment: form.payment, needChange: form.payment === 'Dinheiro' && form.needChange, cashFor: Number(form.cashFor.replace(',', '.')) || 0,
        note: form.note, items: cart.map((l) => ({ productId: l.productId, qty: l.qty, note: l.note })),
      },
    });
    setSending(false);
    if (rpcError || !data) { setError(rpcError?.message || 'Não foi possível registrar o pedido. Tente novamente.'); return; }
    const { code, items } = data as { code: string; items: unknown };
    const confirmed = confirmedCatalogCart(cart, items);
    const p = { code, link: whatsappLink(confirmed ? buildOrderMessage(code, form, confirmed, channel) : `Pedido ${code} — Já registrei pelo cardápio e gostaria de confirmar com a loja.`), createdAt: Date.now() };
    setPlaced(p);
    localStorage.setItem(PLACED_KEY, JSON.stringify(p));
    localStorage.setItem('ub-catalog-customer', JSON.stringify({ customer: form.customer, phone: form.phone, address: { ...form.address, latitude: '', longitude: '', notAtLocation: false } }));
    setCart(() => []); keyRef.current = null;
    window.open(p.link, '_blank', 'noopener');
  }

  if (!open) return orderingDisabled && !placed ? null : (
    <>
      {cart.length > 0 && (
        <div className="menu-cart-shell fixed inset-x-0 bottom-0 z-30 border-t border-primary/30 bg-background/95 px-3 pt-3">
          <button type="button" onClick={() => setOpen(true)} className="menu-cart-purchase menu-cta mx-auto flex w-full max-w-3xl min-w-0 items-center justify-between gap-3 rounded-xl px-4 py-3 text-left font-bold">
            <span className="relative flex min-w-0 items-center gap-2"><ShoppingBag className="h-5 w-5 shrink-0" /><span className="min-w-0"><span className="block text-sm font-extrabold sm:text-base">Finalizar pedido</span><span className="block text-xs font-medium" aria-live="polite">{cart.reduce((s, l) => s + l.qty, 0)} {cart.reduce((s, l) => s + l.qty, 0) === 1 ? 'item' : 'itens'}</span></span></span><span className="relative shrink-0 whitespace-nowrap text-base font-extrabold" aria-live="polite">{brl(total)} →</span>
          </button>
        </div>
      )}
      {cart.length === 0 && !placed && emptyAction}
      {cart.length === 0 && placed && (
        <button onClick={() => setOpen(true)} className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-3xl items-center justify-center gap-2 rounded-lg border border-border bg-card px-5 py-3 text-sm font-semibold">
          <CheckCircle2 className="h-4 w-4 text-success" />Pedido {placed.code} registrado · ver detalhes
        </button>
      )}
    </>
  );

  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-background/80 backdrop-blur" role="dialog" aria-modal="true" aria-label="Carrinho">
      <div className="signature-checkout-panel flex h-full w-full max-w-lg flex-col border-x border-border bg-card">
        <div className="signature-checkout-header flex items-center justify-between border-b border-border p-4">
          <h2 className="font-display text-xl font-bold">{cart.length ? 'Seu pedido' : 'Pedido registrado'}</h2>
          <Button variant="ghost" size="icon" aria-label="Fechar" onClick={() => setOpen(false)}><X /></Button>
        </div>
        <div className="signature-checkout-body flex-1 space-y-5 overflow-y-auto p-4">
          {!cart.length && placed && (
            <div className="space-y-3 rounded-lg border border-success p-4">
              <p className="flex items-center gap-2 font-bold text-success"><CheckCircle2 className="h-5 w-5" />Pedido {placed.code} registrado</p>
              <p className="text-sm">Seu pedido foi registrado. Toque em <b>enviar</b> no WhatsApp para encaminhar o resumo. A loja confirma o pedido e o pagamento pelo WhatsApp.</p>
              <a href={placed.link} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-md bg-success px-4 py-3 font-bold text-primary-foreground"><MessageCircle className="h-5 w-5" />Abrir WhatsApp novamente</a>
              <Button variant="outline" className="w-full" onClick={() => { localStorage.removeItem(PLACED_KEY); setPlaced(null); setOpen(false); }}>Fazer novo pedido</Button>
            </div>
          )}
          {!cart.length && !placed && <p className="text-muted-foreground">Seu carrinho está vazio.</p>}
          {cart.length > 0 && <>
            {orderingDisabled && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm font-bold text-destructive">Cardápio indisponível no momento. Este pedido não pode ser enviado.</p>}
            <ul className="space-y-3">
              {cart.map((l) => (
                <li key={l.productId} className="rounded-md border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{l.name}</span><span className="font-bold">{brl(l.price * l.qty)}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Button size="icon" variant="outline" aria-label="Diminuir" onClick={() => qty(l.productId, -1)}><Minus /></Button>
                    <span className="w-8 text-center font-bold">{l.qty}</span>
                    <Button size="icon" variant="outline" aria-label="Aumentar" onClick={() => qty(l.productId, 1)}><Plus /></Button>
                    <input className="field flex-1" placeholder="Observação (ex.: sem cebola)" maxLength={200} value={l.note}
                      onChange={(e) => { keyRef.current = null; const v = e.target.value; setCart((c) => c.map((x) => x.productId === l.productId ? { ...x, note: v } : x)); }} />
                  </div>
                </li>
              ))}
            </ul>

            <fieldset className="space-y-2">
              <legend className="mb-1 font-bold">Seus dados</legend>
              <input className="field" placeholder="Nome" autoComplete="name" value={form.customer} onChange={(e) => set('customer', e.target.value)} />
              <input className="field" placeholder="WhatsApp com DDD" inputMode="tel" autoComplete="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="mb-1 font-bold">Entrega ou retirada</legend>
              <div className="grid grid-cols-2 gap-2">
                {(['Delivery', 'Retirada'] as const).map((t) => <Button key={t} variant={form.type === t ? 'default' : 'outline'} onClick={() => set('type', t)}>{t === 'Delivery' ? 'Entrega' : 'Retirada'}</Button>)}
              </div>
              {form.type === 'Delivery' && <div className="grid grid-cols-[1fr_6rem] gap-2">
                <input className="field" placeholder="Rua" value={form.address.street} onChange={(e) => setAddr('street', e.target.value)} />
                <input className="field" placeholder="Número" value={form.address.number} onChange={(e) => setAddr('number', e.target.value)} />
                <input className="field col-span-2" placeholder="Bairro (Eunápolis)" value={form.address.neighborhood} onChange={(e) => setAddr('neighborhood', e.target.value)} />
                <input className="field col-span-2" placeholder="Complemento (opcional)" value={form.address.complement} onChange={(e) => setAddr('complement', e.target.value)} />
                <input className="field col-span-2" placeholder="Ponto de referência (opcional)" value={form.address.reference} onChange={(e) => setAddr('reference', e.target.value)} />
                <div className="col-span-2 space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
                  <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={!!form.address.notAtLocation} onChange={e => {
                    cancelLocation(); locationAttempted.current = false; keyRef.current = null;
                    setLocating(false); setRefining(false); setAccuracy(null); setError(null);
                    const notAtLocation = e.target.checked;
                    setForm(current => ({ ...current, address: { ...current.address, notAtLocation, latitude: '', longitude: '' } }));
                  }} />Não estou no local da entrega</label>
                  {form.address.notAtLocation ? <p role="status" className="text-sm text-primary">Usaremos somente o endereço digitado, sem enviar sua localização. Confira rua, número e bairro e acrescente uma referência para ajudar o entregador.</p> : <>
                  <p className="flex items-center gap-2 text-sm font-bold"><MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> Localização GPS para o entregador · obrigatória</p>
                  <p className="text-xs text-muted-foreground">Preencha seu endereço manualmente acima. Autorize o GPS no local onde vai receber: o ponto será salvo no pedido para o mapa do entregador. Não acompanhamos seus deslocamentos.</p>
                  {locating ? <p role="status" className="text-sm">Obtendo localização de alta precisão… Autorize o acesso no navegador.</p> : <Button type="button" variant="outline" onClick={captureLocation}>{hasCatalogLocation(form.address) ? 'Atualizar minha localização' : 'Tentar localização novamente'}</Button>}
                  {hasCatalogLocation(form.address) && <div role="status" className="space-y-1 text-sm">
                    <p className="flex items-center gap-2 font-semibold text-success"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />Localização capturada. Confira também rua, número e bairro.</p>
                    {accuracy !== null && <p className={accuracy > GPS_TARGET_METERS ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}>Precisão estimada: cerca de {Math.max(1, Math.ceil(accuracy))} m.</p>}
                    {refining ? <p className="text-xs text-muted-foreground">Melhorando a precisão do ponto… Você pode continuar preenchendo o pedido.</p> : accuracy !== null && accuracy > GPS_TARGET_METERS ? <p className="text-xs text-muted-foreground">Sinal aproximado. Se possível, ative a localização precisa do celular e atualize o GPS. Sua referência ajuda o entregador.</p> : null}
                  </div>}
                  </>}
                </div>
              </div>}
              <input className="field" placeholder="Horário desejado (opcional)" maxLength={40} value={form.requestedTime} onChange={(e) => set('requestedTime', e.target.value)} />
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="mb-1 font-bold">Pagamento {form.type === 'Delivery' ? 'na entrega' : 'na retirada'}</legend>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENTS.map((p) => <Button key={p} variant={form.payment === p ? 'default' : 'outline'} onClick={() => set('payment', p)}>{p === 'Crédito' || p === 'Débito' ? `Cartão de ${p.toLowerCase()}` : p}</Button>)}
              </div>
              <p className="text-xs font-semibold text-primary">Pague no Pix e agilize: a confirmação do pedido segue a ordem dos pagamentos. Envie o comprovante no WhatsApp.</p>
              {form.payment === 'Dinheiro' && <div className="space-y-2">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.needChange} onChange={(e) => set('needChange', e.target.checked)} />Preciso de troco</label>
                {form.needChange && <input className="field" inputMode="decimal" placeholder="Troco para quanto? (R$)" value={form.cashFor} onChange={(e) => set('cashFor', e.target.value)} />}
              </div>}
              {(form.payment === 'Crédito' || form.payment === 'Débito') && form.type === 'Delivery' && <p className="text-sm text-primary">O entregador levará a maquininha.</p>}
              {form.payment === 'Pix' && <PixBox />}
              <textarea className="field" rows={2} maxLength={300} placeholder="Observação geral (opcional)" value={form.note} onChange={(e) => set('note', e.target.value)} />
            </fieldset>

            <div className="space-y-1 rounded-md border border-border p-3 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span>{brl(total)}</span></div>
              <div className="flex justify-between"><span>Taxa de entrega</span><span>{brl(0)}</span></div>
              <div className="flex justify-between text-lg font-bold"><span>Total</span><span className="text-primary">{brl(total)}</span></div>
            </div>

            {!orderingDisabled && <DrinkRecommendation products={drinks.filter(product => !cart.some(line => line.productId === product.id))} onAdd={product => {
              keyRef.current = null;
              setCart(current => [...current, { productId: product.id, name: product.name, price: product.price, qty: 1, note: '' }]);
            }} />}
          </>}
        </div>
        {cart.length > 0 && <div className="space-y-2 border-t border-border p-4">
          {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
          <Button className="menu-purchase-primary menu-cta w-full text-base" disabled={sending || locating || orderingDisabled} onClick={() => void submit()}>{orderingDisabled ? 'Indisponível no momento' : sending ? 'Registrando…' : `Finalizar pedido · ${brl(total)}`}</Button>
        </div>}
      </div>
    </div>
  );
}
