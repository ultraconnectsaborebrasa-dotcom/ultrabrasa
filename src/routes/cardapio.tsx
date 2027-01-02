import { watchPublicCatalogClock } from '@/lib/public-catalog-clock';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUpRight, Clock3, Flame, MapPin, MessageCircle, Plus, Search, ShoppingBag, Truck, X } from 'lucide-react';
import { CatalogPrice } from '@/components/catalog/CatalogPrice';
import { CatalogCheckout } from '@/components/catalog/CatalogCheckout';
import { publicCatalogQuery as catalogQuery } from '@/lib/public-catalog-query';
import { reconcileCatalogCart, catalogEditorialProducts, catalogSpotlight, catalogGroupsForDisplay, catalogScheduleAvailable, dailyOfferState, currentPeriod, normalizeCategory, HIGHLIGHT, type CartLine, type CatalogProduct, type Period } from '@/lib/catalog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Brand } from '@/components/pdv/Brand';
import { checkoutDrinkRecommendations } from '@/lib/order-beverages';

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
  errorComponent: ({ error }) => <div role="alert" className="p-8 text-center text-foreground">{error instanceof Error ? error.message : 'Não foi possível carregar o cardápio'}</div>,
  notFoundComponent: () => <div className="p-8 text-center">Cardápio indisponível.</div>,
});

const slug = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
const normalizeSearch = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function CardapioPage() {
  const { data } = useSuspenseQuery(catalogQuery);
  const [period, setPeriod] = useState<Period | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const s = data.settings;
  const stockExhausted = data.stockExhausted;
  useEffect(() => setCart(current => reconcileCatalogCart(current, data.products)), [data.products]);

  useEffect(() => {
    const update = () => { const time = new Date(); setNow(time); setPeriod(currentPeriod(data.settings, time)); };
    return watchPublicCatalogClock(update);
  }, [data.settings]);

  const groups = useMemo(() => {
    const grouped = catalogGroupsForDisplay(data.products, s, now);
    if (!period || period === 'closed') return grouped;
    const highlighted = HIGHLIGHT[period];
    return [...grouped].sort((a, b) => Number(highlighted.includes(b[0])) - Number(highlighted.includes(a[0])));
  }, [data.products, s, now, period]);

  const searching = search.trim().length > 0;
  const visibleGroups = useMemo(() => {
    const term = normalizeSearch(search.trim());
    if (!term) return groups;
    return groups.map(([category, items]) => [category, items.filter(product => normalizeSearch(`${product.name} ${product.description} ${product.category}`).includes(term))] as const)
      .filter(([, items]) => items.length > 0);
  }, [groups, search]);

  useEffect(() => {
    if (searching || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      const first = visible[0];
      if (first) setActiveCategory(first.target.id);
    }, { rootMargin: '-155px 0px -62% 0px' });
    groups.forEach(([category]) => { const section = document.getElementById(slug(category)); if (section) observer.observe(section); });
    return () => observer.disconnect();
  }, [groups, searching]);

  const canAdd = (product: CatalogProduct) => !stockExhausted && product.available && now !== null && catalogScheduleAvailable(product.category, s, now);
  const add = (product: CatalogProduct) => {
    if (!canAdd(product)) return;
    setCart(current => current.some(line => line.productId === product.id)
      ? current.map(line => line.productId === product.id ? { ...line, qty: Math.min(99, line.qty + 1) } : line)
      : [...current, { productId: product.id, name: product.name, price: product.price, qty: 1, note: '' }]);
  };
  const buyNow = (product: CatalogProduct) => {
    if (!canAdd(product)) return;
    add(product);
    setOpen(true);
  };
  const inCart = (id: string) => cart.find(line => line.productId === id)?.qty ?? 0;
  const drinks = now && !stockExhausted ? checkoutDrinkRecommendations(data.products).filter(product => catalogScheduleAvailable(product.category, s, now)) : [];
  const spotlight = catalogSpotlight(now);
  const dailyBanner = spotlight === 'lunch' && data.dailyOffer?.active ? data.dailyOffer : null;
  const editorialProducts = useMemo(() => catalogEditorialProducts(data.products, now), [data.products, now]);
  // Keep promotional poster artwork in the catalog, not in the large editorial hero.
  // Use an available individual burger with its existing product image at night.
  const eveningPhotos = useMemo(() => spotlight === 'burgers'
    ? data.products.filter(product => normalizeCategory(product.category) === 'Hambúrgueres' && product.available && product.image && !/\bcombo\b|promoç[aã]o/i.test(product.name))
      .sort((a, b) => Number(b.featured) - Number(a.featured) || b.price - a.price)
    : [], [spotlight, data.products]);
  const editorialHero = eveningPhotos[0] ?? editorialProducts[0];
  const heroProduct = dailyBanner ? { image: dailyBanner.image, name: dailyBanner.name, category: 'Marmita do Dia', price: dailyBanner.price, regularPrice: dailyBanner.regularPrice, id: dailyBanner.productId } : editorialHero;
  const heroCatalogProduct = dailyBanner ? data.products.find(product => product.id === dailyBanner.productId) : editorialHero;
  const dailyAvailable = Boolean(dailyBanner && dailyOfferState(dailyBanner, now !== null && catalogScheduleAvailable('Marmitas', s, now), stockExhausted) === 'available');
  const canBuyHero = Boolean(heroCatalogProduct && canAdd(heroCatalogProduct) && (!dailyBanner || (dailyAvailable && heroCatalogProduct.price === dailyBanner.price)));
  const featured = [...new Map([...eveningPhotos, ...editorialProducts].map(product => [product.id, product])).values()]
    .filter(product => product.id !== heroProduct?.id && now !== null && catalogScheduleAvailable(product.category, s, now)).slice(0, 3);
  const cartCount = cart.reduce((total, line) => total + line.qty, 0);
  const resultCount = visibleGroups.reduce((total, [, items]) => total + items.length, 0);
  const periodLabel = stockExhausted ? 'Pedidos pausados' : period === 'closed' ? 'Loja fechada agora' : period === 'lunch' ? 'Almoço em andamento' : period === 'night' ? 'Pedidos da noite' : 'Cardápio digital';
  const heroTitle = dailyBanner ? dailyBanner.title === 'Cardápio de hoje' ? 'Marmita do dia' : dailyBanner.title : heroProduct?.name ?? 'Escolha seu favorito';
  const heroDescription = dailyBanner ? dailyBanner.description : editorialHero?.description?.trim() || 'Escolha seus favoritos e monte seu pedido.';
  const currentCategory = groups.some(([category]) => slug(category) === activeCategory) ? activeCategory : (groups[0] ? slug(groups[0][0]) : '');
  const selectedProduct = data.products.find(product => product.id === selectedId);
  const hasHighlights = featured.length > 0;

  return (
    <div className="menu-page menu-signature min-h-screen bg-background text-foreground">
      {s?.freeDeliveryEunapolis && <div aria-label="Promoção de entrega grátis" className="signature-delivery">
        <Truck aria-hidden="true" className="h-4 w-4 shrink-0" /><span>Entrega grátis em Eunápolis</span>
      </div>}
      <header className="signature-header sticky top-0 z-30">
        <div className="signature-container signature-brand-row">
          <div className="signature-brand">
            <Brand />
            <div className="min-w-0">
              <p className="signature-wordmark">ULTRACONNECT</p>
              <h1 className="signature-brand-title">Sabor e Brasa</h1>
            </div>
          </div>
          <div className="signature-header-actions">
            <span className="signature-city"><MapPin className="h-4 w-4" />Eunápolis · BA</span>
            <span className="signature-status"><span className={`signature-status-dot ${!period || period === 'closed' || stockExhausted ? 'is-closed' : 'is-open'}`} /><span>{periodLabel}</span></span>
            {cartCount > 0 && <button type="button" aria-label={`Abrir carrinho com ${cartCount} itens`} className="signature-header-bag" onClick={() => setOpen(true)}><ShoppingBag className="h-5 w-5" /><span>{cartCount}</span></button>}
          </div>
        </div>
        <div className="signature-nav-shell">
          <div className="signature-container signature-navigation">
            <nav aria-label="Categorias do cardápio" className="signature-nav menu-scrollbar-none">
              {groups.map(([category]) => <a key={category} href={`#${slug(category)}`} aria-current={currentCategory === slug(category) ? 'location' : undefined} onClick={() => { setSearch(''); setActiveCategory(slug(category)); }} className="signature-category">{category}</a>)}
            </nav>
            <div className="signature-search">
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <label htmlFor="catalog-search" className="sr-only">Buscar no cardápio</label>
              <input id="catalog-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar no cardápio" />
              {search && <button type="button" aria-label="Limpar busca" onClick={() => setSearch('')}><X className="h-4 w-4" /></button>}
            </div>
          </div>
        </div>
      </header>
      <main className="signature-container signature-main">
        {!searching && <section aria-label="Destaque principal do cardápio" className="signature-hero">
          <div className="signature-hero-copy">
            <div className="signature-eyebrow"><span />{dailyBanner ? 'Almoço na brasa' : 'Seleção da casa'}</div>
            <h2 className="signature-hero-title">{heroTitle}</h2>
            <p className="signature-hero-description">{heroDescription}</p>
            {heroProduct && <div className="signature-hero-price"><CatalogPrice price={heroProduct.price} regularPrice={heroProduct.regularPrice} className="signature-price-value" />{s?.freeDeliveryEunapolis && <span className="signature-hero-delivery"><Truck className="h-4 w-4" />Entrega grátis</span>}</div>}
            <div className="signature-hero-actions">
              {canBuyHero && heroCatalogProduct ? <Button onClick={() => buyNow(heroCatalogProduct)} className="signature-buy signature-buy-hero menu-cta" aria-label={`Comprar agora: ${heroCatalogProduct.name}`}><ShoppingBag className="h-5 w-5 shrink-0" /><span>Comprar agora</span><ArrowRight className="h-5 w-5 shrink-0" /></Button>
                : dailyBanner ? <Link to="/marmita-do-dia" className="signature-buy signature-buy-hero signature-buy-outline"><span>Ver marmita do dia</span><ArrowUpRight className="h-5 w-5" /></Link>
                  : <a href={hasHighlights ? '#destaques' : `#${groups[0] ? slug(groups[0][0]) : 'como-pedir'}`} className="signature-buy signature-buy-hero signature-buy-outline"><span>Explorar cardápio</span><ArrowDown className="h-5 w-5" /></a>}
              {dailyBanner && canBuyHero && <Link to="/marmita-do-dia" className="signature-sub-link">Ver detalhes</Link>}
            </div>
          </div>
          <div className="signature-hero-photo">
            {!dailyBanner && heroProduct && <button type="button" aria-label={`Ver detalhes de ${heroProduct.name}`} onClick={() => setSelectedId(heroProduct.id)} className="menu-detail-trigger absolute inset-0 z-10" />}
            <MenuImage src={heroProduct?.image} alt={heroProduct?.name ?? 'Sabor e Brasa'} eager className="signature-hero-image" />
            <div aria-hidden="true" className="signature-hero-vignette" />
          </div>
        </section>}
        {stockExhausted && <div role="status" className="signature-unavailable"><Clock3 className="h-5 w-5 shrink-0" /><p>Cardápio indisponível no momento. <span>Não estamos recebendo novos pedidos.</span></p></div>}
        {!searching && hasHighlights && <section id="destaques" className="signature-section" aria-labelledby="highlights-title">
          <div className="signature-section-heading"><h2 id="highlights-title">Destaques da casa</h2><span aria-hidden="true" /></div>
          <div className="signature-grid signature-grid-featured">
            {featured.map((product, index) => <ProductCard key={product.id} product={product} index={index} qty={inCart(product.id)} scheduled={now !== null && catalogScheduleAvailable(product.category, s, now)} orderingDisabled={stockExhausted} onAdd={() => add(product)} onDetails={() => setSelectedId(product.id)} />)}
          </div>
        </section>}

        {searching && <div className="pt-8" role="status"><p className="text-sm text-muted-foreground">{resultCount === 1 ? '1 opção encontrada' : `${resultCount} opções encontradas`} para <b className="text-foreground">“{search.trim()}”</b></p></div>}

        {visibleGroups.map(([category, items]) => <section key={category} id={slug(category)} className="signature-section" aria-labelledby={`${slug(category)}-title`}>
          <div className="signature-section-heading"><h2 id={`${slug(category)}-title`}>{category}</h2><span aria-hidden="true" /></div>
          <div className="signature-grid">
            {items.map((product, index) => <ProductCard key={product.id} index={index} product={product} scheduled={now !== null && catalogScheduleAvailable(product.category, s, now)} orderingDisabled={stockExhausted} qty={inCart(product.id)} onAdd={() => add(product)} onDetails={() => setSelectedId(product.id)} />)}
          </div>
        </section>)}

        {searching && resultCount === 0 && <div className="py-16 text-center"><span className="mx-auto grid size-16 place-items-center rounded-full bg-secondary text-muted-foreground"><Search className="h-7 w-7" /></span><h2 className="mt-4 font-display text-2xl font-bold">Nada encontrado por aqui</h2><p className="mt-2 text-muted-foreground">Tente outro nome ou explore todas as categorias.</p><Button variant="outline" className="mt-5 rounded-full" onClick={() => setSearch('')}>Ver cardápio completo</Button></div>}
        {!searching && <footer id="como-pedir" className="signature-footer">
          <div><Brand /><div><p className="signature-wordmark">ULTRACONNECT</p><p className="signature-brand-title">Sabor e Brasa</p></div></div>
          <div className="signature-footer-hours">
            <span><Clock3 className="h-4 w-4" />Marmitas: 06:00–15:30</span>
            <span>Lanches: 16:00–23:30 · preparo às 18:00</span>
            <span><Truck className="h-4 w-4" />Entregas a partir das {s?.deliveryStart ?? '11:00'}</span>
            <span><MessageCircle className="h-4 w-4" />Confirmação do pedido pelo WhatsApp</span>
          </div>
        </footer>}

      </main>
      <Dialog open={Boolean(selectedProduct)} onOpenChange={value => { if (!value) setSelectedId(null); }}>
        <DialogContent className="signature-dialog menu-product-dialog max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-2xl gap-0 overflow-y-auto p-0 [&>button]:z-20 [&>button]:rounded-full [&>button]:bg-background/90 [&>button]:p-2" >
          {selectedProduct && <>
            <div className="relative aspect-[4/3] overflow-hidden bg-muted sm:aspect-[16/10]">
              <MenuImage src={selectedProduct.image} alt={selectedProduct.name} className="menu-detail-photo h-full w-full object-cover" />
            </div>
            <div className="p-5 sm:p-7">
              <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.16em] text-primary">{selectedProduct.category}</p>
              <DialogTitle className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">{selectedProduct.name}</DialogTitle>
              <DialogDescription className="mt-4 whitespace-pre-line text-base leading-relaxed text-muted-foreground">{selectedProduct.description?.trim() || 'Este produto ainda não tem descrição cadastrada.'}</DialogDescription>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
                <CatalogPrice price={selectedProduct.price} regularPrice={selectedProduct.regularPrice} className="font-display text-3xl font-extrabold text-primary"/>
                <Button disabled={!canAdd(selectedProduct)} className="signature-buy min-h-12 px-6" onClick={() => { add(selectedProduct); setSelectedId(null); }}>
                  <Plus className="h-4 w-4" />{canAdd(selectedProduct) ? 'Adicionar ao pedido' : stockExhausted ? 'Pedidos pausados' : !selectedProduct.available ? 'Esgotado' : 'Fora do horário'}
                </Button>
              </div>
            </div>
          </>}
        </DialogContent>
      </Dialog>
      <CatalogCheckout cart={cart} setCart={setCart} open={open} setOpen={setOpen} orderingDisabled={stockExhausted} drinks={drinks} />
    </div>
  );
}

function MenuImage({ src, alt, className, eager = false }: { src: string | null | undefined; alt: string; className: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <div className={`${className} menu-image-fallback`} role="img" aria-label={`${alt}: imagem indisponível`}><Flame className="h-14 w-14 text-primary/60" /></div>;
  return <img src={src} alt={alt} width={700} height={700} loading={eager ? 'eager' : 'lazy'} decoding={eager ? 'auto' : 'async'} fetchPriority={eager ? 'high' : 'auto'} onError={() => setFailed(true)} className={className} />;
}

function ProductCard({ product: p, index, scheduled, orderingDisabled, qty, onAdd, onDetails }: { product: CatalogProduct; index: number; scheduled: boolean; orderingDisabled: boolean; qty: number; onAdd: () => void; onDetails: () => void }) {
  const canOrder = p.available && scheduled && !orderingDisabled;
  return <article style={{ animationDelay: `${Math.min(index, 4) * 38}ms` }} className="signature-product menu-rise">
    <button type="button" aria-label={`Ver detalhes de ${p.name}`} onClick={onDetails} className={`signature-product-photo ${/\bcombo\b/i.test(p.name) ? 'signature-combo-photo' : ''}`}>
      <MenuImage src={p.image} alt={p.name} className="signature-product-image" />
      {qty > 0 && <span key={qty} className="signature-quantity menu-pop">{qty} no pedido</span>}
      <span className="signature-expand" aria-hidden="true"><ArrowUpRight className="h-4 w-4" /></span>
    </button>
    <div className="signature-product-info">
      <h3><button type="button" onClick={onDetails} aria-label={`Ler descrição de ${p.name}`}>{p.name}</button></h3>
      {p.description && <p className="signature-product-description">{p.description}</p>}
      <div className="signature-product-bottom">
        <CatalogPrice price={p.price} regularPrice={p.regularPrice} className="signature-product-price" />
        {canOrder ? <Button onClick={onAdd} aria-label={`Adicionar ${p.name}`} className="signature-buy signature-add"><Plus className="h-4 w-4 shrink-0" /><span>{qty ? 'Adicionar mais' : 'Adicionar'}</span></Button>
          : <span className="signature-product-unavailable"><Clock3 className="h-3.5 w-3.5 shrink-0" />{orderingDisabled ? 'Pedidos pausados' : !scheduled ? 'Fora do horário' : 'Esgotado'}</span>}
      </div>
    </div>
  </article>;
}
