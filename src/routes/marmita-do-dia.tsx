import { watchPublicCatalogClock } from '@/lib/public-catalog-clock';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Clock3, Flame, MessageCircle, ShoppingBag, Truck } from 'lucide-react';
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
  available: 'Comprar agora', inactive: 'Oferta indisponível no momento', 'sold-out': 'Esgotado por hoje',
  unavailable: 'Indisponível no momento', closed: 'Indisponível neste horário',
} as const;

export function DailyMenuPage() {
  const { data } = useSuspenseQuery(dailyQuery);
  const offer = data.dailyOffer;
  const [now, setNow] = useState<Date | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [offer?.image]);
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
    <div className="menu-page menu-signature signature-daily min-h-screen bg-background text-foreground">
      {data.settings?.freeDeliveryEunapolis && <div className="signature-delivery"><Truck className="h-4 w-4" />Entrega grátis em Eunápolis</div>}
      <header className="signature-header">
        <div className="signature-container signature-brand-row">
          <div className="signature-brand"><Brand /><div className="min-w-0"><p className="signature-wordmark">ULTRACONNECT</p><p className="signature-brand-title">Sabor e Brasa</p></div></div>
          <Link to="/cardapio" className="signature-back-link"><ArrowLeft className="h-4 w-4 shrink-0" />Cardápio completo</Link>
        </div>
      </header>
      <main className="signature-container signature-main signature-daily-main">
        <section className="signature-hero">
          <div className="signature-hero-copy">
            <div className="signature-eyebrow"><span />Almoço na brasa</div>
            <h1 className="signature-hero-title">{offer.title === 'Cardápio de hoje' ? 'Marmita do dia' : offer.title}</h1>
            <p className="signature-hero-description">{offer.description}</p>
            <div className="signature-hero-price">
              <CatalogPrice price={offer.price} regularPrice={offer.regularPrice} className="signature-price-value"/>
              {data.settings?.freeDeliveryEunapolis && <span className="signature-hero-delivery"><Truck className="h-4 w-4" />Entrega grátis</span>}
            </div>
            <div className="signature-hero-actions">
              <Button className="signature-buy signature-buy-hero menu-cta" disabled={state !== 'available'} onClick={order}><ShoppingBag className="h-5 w-5 shrink-0" /><span>{BUTTON_LABEL[state]}</span><ArrowRight className="h-5 w-5 shrink-0" /></Button>
            </div>
            <p className="signature-hours"><Clock3 className="h-4 w-4" />Pedidos das 06:00 às 15:30</p>
            {lowStock && <p role="status" className="signature-low-stock">Poucas unidades disponíveis hoje.</p>}
          </div>
          <div className="signature-hero-photo">
            {offer.image && !imageFailed ? <img src={offer.image} alt={offer.name} width={700} height={700} fetchPriority="high" onError={() => setImageFailed(true)} className="signature-hero-image" /> : <div className="signature-hero-image menu-image-fallback" role="img" aria-label="Foto da marmita indisponível"><Flame className="h-14 w-14 text-primary/60" /></div>}
            <div aria-hidden="true" className="signature-hero-vignette" />
          </div>
        </section>
        {data.stockExhausted && <div role="status" className="signature-unavailable"><Clock3 className="h-5 w-5 shrink-0" /><p>Cardápio indisponível no momento. <span>Não estamos recebendo novos pedidos.</span></p></div>}
        <section className="signature-section" aria-labelledby="sides-title">
          <div className="signature-section-heading"><h2 id="sides-title">Acompanha</h2><span aria-hidden="true" /></div>
          <ul className="signature-sides">
            {offer.accompaniments.map(item => <li key={item}><Check className="h-4 w-4 shrink-0" />{item}</li>)}
          </ul>
        </section>
        <div className="signature-daily-confirmation"><MessageCircle className="h-5 w-5 shrink-0" /><p>Seu pedido entra direto no sistema. A equipe confirma o pedido e o pagamento pelo WhatsApp.</p></div>
        <Link to="/cardapio" className="signature-back-link signature-daily-more">Ver cardápio completo<ArrowRight className="h-4 w-4" /></Link>
      </main>

      <CatalogCheckout cart={cart} setCart={setCart} open={open} setOpen={setOpen} channel="daily-menu" orderingDisabled={data.stockExhausted} emptyAction={state === 'available' ? <div className="menu-cart-shell fixed inset-x-0 bottom-0 z-30 border-t border-primary/30 bg-background/95 px-4 pt-3 md:hidden"><Button className="signature-buy signature-buy-hero menu-cta mx-auto flex w-full max-w-xl gap-3" onClick={order}><ShoppingBag className="h-5 w-5 shrink-0" /><span className="flex-1">Comprar agora</span><CatalogPrice price={offer.price} className="text-sm font-extrabold text-inherit" /></Button></div> : undefined} drinks={now && !data.stockExhausted ? checkoutDrinkRecommendations(data.products).filter(product => catalogScheduleAvailable(product.category, data.settings, now)) : []} />
    </div>
  );
}
