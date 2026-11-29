import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Clock, Flame, Plus, Truck } from 'lucide-react';
import { CatalogCheckout } from '@/components/catalog/CatalogCheckout';
import { getPublicCatalog } from '@/lib/catalog.functions';
import { catalogGroupsForDisplay, catalogScheduleAvailable, currentPeriod, HIGHLIGHT, type CartLine, type CatalogProduct, type Period } from '@/lib/catalog';
import { Button } from '@/components/ui/button';
import { Brand } from '@/components/pdv/Brand';
import { brl } from '@/lib/pdv-store';
import { checkoutDrinkRecommendations } from '@/lib/order-beverages';

const catalogQuery = queryOptions({ queryKey: ['public-catalog'], queryFn: () => getPublicCatalog(), staleTime: 15_000, refetchInterval: 15_000 });

export const Route = createFileRoute('/cardapio')({
  head: () => ({
    meta: [
      { title: 'Cardápio — Ultraconnect Sabor e Brasa' },
      { name: 'description', content: 'Marmitas, hambúrgueres artesanais e espetinhos na brasa em Eunápolis. Veja o cardápio e faça seu pedido.' },
      { property: 'og:title', content: 'Cardápio — Ultraconnect Sabor e Brasa' },
      { property: 'og:description', content: 'Marmitas no almoço, hambúrgueres e espetinhos à noite. Entrega em Eunápolis.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  component: CardapioPage,
  errorComponent: ({ error }) => <div role="alert" className="p-8 text-center text-foreground">{error instanceof Error ? error.message : "Não foi possível carregar o cardápio"}</div>,
  notFoundComponent: () => <div className="p-8 text-center">Cardápio indisponível.</div>,
});

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-');

function CardapioPage() {
  const { data } = useSuspenseQuery(catalogQuery);
  const [period, setPeriod] = useState<Period | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { const f = () => { const time = new Date(); setNow(time); setPeriod(currentPeriod(data.settings, time)); }; f(); const i = setInterval(f, 1000); return () => clearInterval(i); }, [data.settings]);
  const s = data.settings;
  const marmitasVisible = now !== null && catalogScheduleAvailable('Marmitas', s, now);
  const groups = useMemo(() => {
    const g = catalogGroupsForDisplay(data.products, s, now);
    if (!period || period === 'closed') return g;
    const hl = HIGHLIGHT[period];
    return [...g].sort((a, b) => Number(hl.includes(b[0])) - Number(hl.includes(a[0])));
  }, [data.products, s, now, period]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const stockExhausted = data.stockExhausted;
  useEffect(() => { if (stockExhausted) setOpen(false); }, [stockExhausted]);
  const add = (p: CatalogProduct) => { if (stockExhausted || !p.available || !catalogScheduleAvailable(p.category, s)) return; setCart((c) => c.some((l) => l.productId === p.id) ? c.map((l) => l.productId === p.id ? { ...l, qty: Math.min(99, l.qty + 1) } : l) : [...c, { productId: p.id, name: p.name, price: p.price, qty: 1, note: '' }]); };
  const inCart = (id: string) => cart.find((l) => l.productId === id)?.qty ?? 0;
  const drinks = now && !stockExhausted ? checkoutDrinkRecommendations(data.products).filter(product => catalogScheduleAvailable(product.category, s, now)) : [];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 shadow-sm backdrop-blur-lg">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Brand />
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold leading-tight">Ultraconnect Sabor e Brasa</h1>
            <p className="text-xs text-muted-foreground">Eunápolis · BA</p>
          </div>
        </div>
        <nav className="mx-auto flex max-w-3xl gap-2 overflow-x-auto px-4 pb-3">
          {groups.map(([c]) => (
            <a key={c} href={`#${slug(c)}`} className="shrink-0 rounded-full border border-border bg-card px-4 py-1.5 text-sm font-semibold transition hover:-translate-y-0.5 hover:border-primary hover:bg-primary hover:text-primary-foreground">{c}</a>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-28">
        {stockExhausted && <p role="status" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-center font-bold text-destructive">Cardápio indisponível no momento. Não estamos recebendo novos pedidos.</p>}
        {data.dailyOffer?.active && marmitasVisible && <Link to="/marmita-do-dia" className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 p-4">
          <span><span className="block text-xs font-bold uppercase tracking-wide text-primary">Marmita do Dia</span><span className="font-display text-lg font-bold">{data.dailyOffer.title}</span><span className="block text-sm text-muted-foreground">{data.dailyOffer.description}</span></span>
          <span className="shrink-0 text-right font-bold text-primary">{brl(data.dailyOffer.price)}<span className="block text-xs text-foreground">{stockExhausted ? 'Indisponível' : 'Pedir agora →'}</span></span>
        </Link>}
        <section className="menu-rise mt-4 overflow-hidden rounded-2xl bg-ember-gradient p-5 text-primary-foreground shadow-glow">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest opacity-90"><Flame className="h-4 w-4" />{period === 'closed' ? 'Loja fechada agora' : period === 'lunch' ? 'Almoço · marmitas em destaque' : period === 'night' ? 'Noite · hambúrgueres e espetinhos' : 'Cardápio'}</p>
          <h2 className="mt-1 font-display text-2xl font-bold leading-tight">Escolha, toque em adicionar e finalize.</h2>
          {period === 'closed' && <p className="mt-1 text-sm font-semibold">Pedidos antecipados a partir das {s?.lunchStart ?? '09:00'}.</p>}
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="flex items-center gap-1 rounded-full bg-background/20 px-3 py-1"><Clock className="h-3.5 w-3.5" />Marmitas 09:00–14:00</span>
            <span className="rounded-full bg-background/20 px-3 py-1">Lanches a partir das 17:00 · preparo 18:00</span>
            <span className="rounded-full bg-background/20 px-3 py-1">Entregas saem às {s?.deliveryStart ?? '11:00'}</span>
            {s?.freeDeliveryEunapolis && <span className="flex items-center gap-1 rounded-full bg-background/20 px-3 py-1"><Truck className="h-3.5 w-3.5" />Entrega grátis em Eunápolis</span>}
          </div>
        </section>

        {groups.map(([cat, items]) => (
          <section key={cat} id={slug(cat)} className="scroll-mt-32 pt-8">
            <h2 className="mb-3 flex items-center gap-3 font-display text-2xl font-bold">{cat}<span className="h-px flex-1 bg-border" /></h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((p, i) => <ProductCard key={p.id} index={i} p={p} scheduled={now !== null && catalogScheduleAvailable(p.category, s, now)} orderingDisabled={stockExhausted} qty={inCart(p.id)} onAdd={() => add(p)} />)}
            </div>
          </section>
        ))}
      </main>
      <CatalogCheckout cart={cart} setCart={setCart} open={open} setOpen={setOpen} orderingDisabled={stockExhausted} drinks={drinks} />
    </div>
  );
}

function ProductCard({ p, index, scheduled, orderingDisabled, qty, onAdd }: { p: CatalogProduct; index: number; scheduled: boolean; orderingDisabled: boolean; qty: number; onAdd: () => void }) {
  return (
    <article style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }} className={`menu-rise menu-card flex gap-3 rounded-2xl border border-border bg-card p-3 ${p.available && scheduled && !orderingDisabled ? '' : 'opacity-60'}`}>
      <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-muted">
        {p.image
          ? <img src={p.image} alt={p.name} loading="lazy" width={112} height={112} className="h-full w-full object-cover" />
          : <div className="flex h-full items-center justify-center p-2 text-center text-xs text-muted-foreground">Foto em breve</div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="font-bold leading-tight">{p.name}</h3>
        {p.description && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{p.description}</p>}
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="text-lg font-bold text-primary">{brl(p.price)}</span>
          {orderingDisabled ? <span className="rounded bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">Indisponível</span> : !scheduled ? <span className="text-xs font-bold text-muted-foreground">Indisponível neste horário</span> : !p.available ? <span className="rounded bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">Esgotado</span>
            : <Button onClick={onAdd} aria-label={`Adicionar ${p.name}`} size="sm" className="rounded-full"><Plus className="h-4 w-4" /><span key={qty} className={qty ? 'menu-pop' : ''}>{qty ? qty : 'Adicionar'}</span></Button>}
        </div>
      </div>
    </article>
  );
}
