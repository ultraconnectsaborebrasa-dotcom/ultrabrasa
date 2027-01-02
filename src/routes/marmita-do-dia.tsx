import { watchPublicCatalogClock } from '@/lib/public-catalog-clock';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, ChefHat, Clock3, Flame, MapPin, MessageCircle, ShoppingBag, Sparkles, Truck, Utensils } from 'lucide-react';
import { reconcileCatalogCart } from "@/lib/catalog";
import { CatalogPrice } from '@/components/catalog/CatalogPrice';
import { CatalogCheckout } from '@/components/catalog/CatalogCheckout';
import { Brand } from '@/components/pdv/Brand';
import { Button } from '@/components/ui/button';
import { publicCatalogQuery as dailyQuery } from '@/lib/public-catalog-query';
import { catalogScheduleAvailable, dailyOfferHasLowStock, dailyOfferState, type CartLine } from '@/lib/catalog';
import { checkoutDrinkRecommendations } from '@/lib/order-beverages';

export const Route = createFileRoute('/marmita-do-dia')({
  head: () => ({
    meta: [
      { title: 'Marmita do Dia — Ultraconnect Sabor e Brasa' },
      { name: 'description', content: 'Cardápio de hoje com churrasco, carne assada e linguiça de frango por R$ 19,90. Entrega grátis em Eunápolis.' },
      { property: 'og:title', content: 'Marmita do Dia — Ultraconnect Sabor e Brasa' },
      { property: 'og:description', content: 'Peça sua marmita do dia pelo cardápio público. Entrega grátis em Eunápolis e pagamento confirmado pela loja.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(dailyQuery),
  component: DailyMenuPage,
  errorComponent: ({ error }) => <div role="alert" className="p-8 text-center text-foreground">{error instanceof Error ? error.message : 'Não foi possível carregar a oferta'}</div>,
});

const BUTTON_LABEL = {
  available: 'Pedir minha marmita', inactive: 'Oferta indisponível no momento', 'sold-out': 'Esgotado por hoje',
  unavailable: 'Indisponível no momento', closed: 'Indisponível neste horário',
} as const;

function DailyMenuPage() {
  const { data } = useSuspenseQuery(dailyQuery);
  const offer = data.dailyOffer;
  const [now, setNow] = useState<Date | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => setCart(current => reconcileCatalogCart(current, [...data.products, ...(offer ? [{id: offer.productId, name: offer.name, price: offer.price}] : [])])), [data.products, offer]);
  useEffect(() => { const update = () => setNow(new Date()); return watchPublicCatalogClock(update); }, []);

  if (!offer) return <main className="grid min-h-screen place-items-center bg-background p-6 text-center"><div><Brand /><h1 className="mt-4 text-2xl font-bold">Oferta não configurada</h1><p className="mt-2 text-muted-foreground">A loja ainda não publicou a marmita do dia.</p></div></main>;

  const scheduled = now !== null && catalogScheduleAvailable('Marmitas', data.settings, now);
  const state = dailyOfferState(offer, scheduled, data.stockExhausted);
  const lowStock = !data.stockExhausted && dailyOfferHasLowStock(offer);
  const order = () => {
    if (state !== 'available') return;
    setCart(current => current.some(line => line.productId === offer.productId) ? current : [...current, { productId: offer.productId, name: offer.name, price: offer.price, qty: 1, note: '' }]);
    setOpen(true);
  };

  return (
    <div className="menu-page min-h-screen bg-background text-foreground">
      {data.settings?.freeDeliveryEunapolis && <div className="border-b border-primary/20 bg-primary/10 px-4 py-2 text-center text-xs font-bold text-primary sm:text-sm"><span className="inline-flex items-center gap-2"><Truck className="h-4 w-4" />Entrega grátis em Eunápolis</span></div>}
      <header className="border-b border-border bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          <Brand />
          <div className="min-w-0 flex-1"><p className="truncate font-display text-lg font-extrabold leading-tight">Ultraconnect <span className="text-ember-gradient">Sabor e Brasa</span></p><p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />Eunápolis · Bahia</p></div>
          <Link to="/cardapio" className="hidden items-center gap-1 text-sm font-bold text-primary sm:flex">Cardápio completo<ArrowRight className="h-4 w-4" /></Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-36 pt-5 sm:px-6 sm:pt-8">
        <section className="menu-hero menu-rise relative overflow-hidden rounded-[2rem] border border-primary/25 bg-card shadow-glow">
          <span aria-hidden className="menu-ember menu-ember-one" /><span aria-hidden className="menu-ember menu-ember-two" />
          <div className="relative grid md:grid-cols-2">
            <div className="relative z-10 flex flex-col justify-center p-6 sm:p-9">
              <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.18em] text-primary"><Flame className="h-4 w-4" />Marmita do dia</p>
              <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.04] sm:text-5xl">Comida caseira com <span className="text-ember-gradient">sabor de brasa.</span></h1>
              <p className="mt-4 text-lg font-semibold">{offer.title}</p>
              <p className="mt-2 leading-relaxed text-muted-foreground">{offer.description}</p>
              <div className="mt-5 flex items-center gap-2 text-sm font-bold text-muted-foreground"><Clock3 className="h-4 w-4 text-primary" />Pedidos das 06:00 às 15:30</div>
              <Button className="menu-cta mt-6 hidden h-13 w-fit rounded-full px-6 text-base md:flex" disabled={state !== 'available'} onClick={order}>{BUTTON_LABEL[state]}<ArrowRight className="h-4 w-4" /></Button>
            </div>
            <div className="menu-hero-image relative min-h-[310px] overflow-hidden sm:min-h-[390px]">
              {offer.image && <img src={offer.image} alt="Marmita do dia com carnes e acompanhamentos" width={700} height={700} fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />}
              <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-2 text-xs font-extrabold text-primary-foreground shadow-glow"><Sparkles className="h-4 w-4" />Promoção de hoje</span>
              <div className="absolute bottom-4 left-4 rounded-2xl border border-primary/30 bg-background/85 px-5 py-3 shadow-glow backdrop-blur-xl"><p className="text-xs font-bold text-muted-foreground">Cada marmita</p><CatalogPrice price={offer.price} regularPrice={offer.regularPrice} className="font-display text-4xl font-extrabold text-primary"/></div>
            </div>
          </div>
        </section>

        <div className="mt-6 grid gap-6 md:grid-cols-[1fr_.8fr]">
          <section className="rounded-3xl border border-border bg-card p-5 sm:p-6" aria-labelledby="sides-title">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-primary">Tudo isso no seu prato</p>
            <h2 id="sides-title" className="mt-2 flex items-center gap-2 font-display text-2xl font-extrabold"><ChefHat className="h-6 w-6 text-primary" />Acompanha</h2>
            <ul className="mt-4 grid grid-cols-2 gap-3">
              {offer.accompaniments.map(item => <li key={item} className="flex items-center gap-2 rounded-xl bg-secondary/70 px-3 py-3 text-sm font-semibold"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-success/15 text-success"><Check className="h-3.5 w-3.5" /></span>{item}</li>)}
            </ul>
          </section>

          <section className="rounded-3xl border border-border bg-card p-5 sm:p-6" aria-labelledby="daily-how-title">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-primary">Sem complicação</p>
            <h2 id="daily-how-title" className="mt-2 font-display text-2xl font-extrabold">Como pedir</h2>
            <ol className="mt-4 space-y-4 text-sm">
              <li className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Utensils className="h-4 w-4" /></span><span><b className="block">1. Toque em pedir</b><span className="text-muted-foreground">Sua marmita vai para o carrinho.</span></span></li>
              <li className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><ShoppingBag className="h-4 w-4" /></span><span><b className="block">2. Complete seus dados</b><span className="text-muted-foreground">Escolha entrega ou retirada e pagamento.</span></span></li>
              <li className="flex gap-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircle className="h-4 w-4" /></span><span><b className="block">3. Envie no WhatsApp</b><span className="text-muted-foreground">Nossa equipe confirma o pedido por lá.</span></span></li>
            </ol>
          </section>
        </div>

        {data.settings?.freeDeliveryEunapolis && <div className="mt-6 flex items-center gap-4 rounded-2xl border border-success/35 bg-success/10 p-4 text-success"><Truck className="h-7 w-7 shrink-0" /><div><p className="font-extrabold">Entrega grátis para todo Eunápolis</p><p className="text-sm text-muted-foreground">Você também pode escolher retirada.</p></div></div>}
        {data.stockExhausted && <p role="status" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-center font-bold text-destructive">Cardápio indisponível no momento. Não estamos recebendo novos pedidos.</p>}
        {lowStock && <p role="status" className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-3 text-center text-sm font-bold text-warning">Poucas unidades disponíveis hoje.</p>}
        {state === 'sold-out' && <p role="status" className="mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-center font-bold text-destructive">Esgotado por hoje</p>}
        {state === 'closed' && <p className="mt-4 text-center text-sm text-muted-foreground">Pedidos da marmita disponíveis das 06:00 às 15:30.</p>}
        <div className="mt-5 flex items-start justify-center gap-2 text-center text-xs leading-relaxed text-muted-foreground"><ShoppingBag className="mt-0.5 h-4 w-4 shrink-0" /><p>Seu pedido entra direto no sistema da loja. A equipe confirma o pedido e o pagamento pelo WhatsApp.</p></div>
        <Link to="/cardapio" className="mx-auto mt-6 flex w-fit items-center gap-2 text-sm font-bold text-primary">Ver cardápio completo<ArrowRight className="h-4 w-4" /></Link>
      </main>

      {cart.length === 0 && !open && <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/90 p-4 backdrop-blur-xl md:hidden">
        <Button className="menu-cta mx-auto flex h-14 w-full max-w-xl rounded-full text-lg font-extrabold shadow-glow" disabled={state !== 'available'} onClick={order}>{BUTTON_LABEL[state]}<ArrowRight className="h-5 w-5" /></Button>
      </div>}
      <CatalogCheckout cart={cart} setCart={setCart} open={open} setOpen={setOpen} channel="daily-menu" orderingDisabled={data.stockExhausted} drinks={now && !data.stockExhausted ? checkoutDrinkRecommendations(data.products).filter(product => catalogScheduleAvailable(product.category, data.settings, now)) : []} />
    </div>
  );
}
