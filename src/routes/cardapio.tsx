import { watchPublicCatalogClock } from '@/lib/public-catalog-clock';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUpRight, ChefHat, Clock3, Flame, MapPin, MessageCircle, Plus, Search, ShoppingBag, Sparkles, Truck, Utensils, X } from 'lucide-react';
import { CatalogPrice } from '@/components/catalog/CatalogPrice';
import { CatalogCheckout } from '@/components/catalog/CatalogCheckout';
import { publicCatalogQuery as catalogQuery } from '@/lib/public-catalog-query';
import { reconcileCatalogCart, catalogEditorialProducts, catalogSpotlight, catalogDisplayCategory, catalogGroupsForDisplay, catalogScheduleAvailable, currentPeriod, HIGHLIGHT, type CartLine, type CatalogProduct, type Period } from '@/lib/catalog';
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

function CardapioPage() {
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

  const marmitasVisible = now !== null && catalogScheduleAvailable('Marmitas', s, now);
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
    return groups.map(([category, items]) => [category, items.filter(product => normalizeSearch(`${product.name} ${product.description} ${product.category} ${category}`).includes(term))] as const)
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
  const inCart = (id: string) => cart.find(line => line.productId === id)?.qty ?? 0;
  const drinks = now && !stockExhausted ? checkoutDrinkRecommendations(data.products).filter(product => catalogScheduleAvailable(product.category, s, now)) : [];
  const spotlight = catalogSpotlight(now);
  const dailyBanner = spotlight === 'lunch' && data.dailyOffer?.active ? data.dailyOffer : null;
  const editorialProducts = useMemo(() => catalogEditorialProducts(data.products, now), [data.products, now]);
  const heroProduct = dailyBanner ? { image: dailyBanner.image, name: dailyBanner.title, category: 'Marmita do Dia', price: dailyBanner.price, regularPrice: dailyBanner.regularPrice, id: dailyBanner.productId } : editorialProducts[0];
  const heroIsCombo = Boolean(heroProduct && catalogDisplayCategory(heroProduct) === 'Combos' && groups.some(([category]) => category === 'Combos'));
  const featured = editorialProducts.filter(product => product.id !== heroProduct?.id).slice(0, 3);
  const cartCount = cart.reduce((total, line) => total + line.qty, 0);
  const resultCount = visibleGroups.reduce((total, [, items]) => total + items.length, 0);
  const periodLabel = stockExhausted ? 'Pedidos pausados' : period === 'closed' ? 'Loja fechada agora' : period === 'lunch' ? 'Almoço em andamento' : period === 'night' ? 'Noite na brasa' : 'Cardápio digital';
  const heroTitle = spotlight === 'lunch' ? 'Marmita do Dia. Seu almoço na brasa.' : spotlight === 'burgers' ? 'Hambúrgueres na brasa. Escolha o seu.' : 'Seu favorito está aqui.';
  const heroDescription = dailyBanner ? dailyBanner.description : spotlight === 'burgers' ? 'Escolha seu hambúrguer. Pedidos a partir das 16h e preparo às 18h.' : 'Escolha seu favorito, monte o pedido e confirme pelo WhatsApp.';
  const currentCategory = activeCategory || (groups[0] ? slug(groups[0][0]) : '');
  const selectedProduct = data.products.find(product => product.id === selectedId);
  const hasHighlights = featured.length > 0 || Boolean(data.dailyOffer?.active && marmitasVisible);

  return (
    <div className="menu-page menu-premium min-h-screen bg-background text-foreground">
      {s?.freeDeliveryEunapolis && <div aria-label="Promoção de entrega grátis" className="menu-delivery-bar border-b border-primary/40 px-4 py-3 text-center text-primary">
        <div className="relative z-10 mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-3 gap-y-2">
          <span className="menu-delivery-badge inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-primary-foreground"><Sparkles aria-hidden="true" className="h-3.5 w-3.5" />Promoção</span>
          <span className="inline-flex items-center gap-2 text-sm font-extrabold sm:text-lg"><Truck aria-hidden="true" className="h-5 w-5 shrink-0" />Entrega grátis em Eunápolis</span>
          <span className="hidden text-xs font-semibold text-muted-foreground sm:inline">Seu pedido na porta. Frete por nossa conta.</span>
        </div>
      </div>}

      <header className="menu-premium-header sticky top-0 z-30 border-b border-border/70 bg-background/90 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Brand />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10px] font-extrabold uppercase tracking-[0.22em] text-muted-foreground">Ultraconnect</p>
            <h1 className="truncate font-display text-lg font-extrabold leading-tight sm:text-xl"><span className="text-ember-gradient">Sabor e Brasa</span></h1>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground"><MapPin className="h-3 w-3" />Eunápolis · Bahia</p>
          </div>
          <span className="menu-status-pill flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-[11px] font-bold sm:text-xs"><span className={`menu-status-dot ${period === 'closed' || stockExhausted ? 'bg-muted-foreground' : 'bg-success'}`} /><span className="hidden min-[420px]:inline">{periodLabel}</span></span>
          {cartCount > 0 && <Button variant="outline" size="icon" aria-label={`Abrir carrinho com ${cartCount} itens`} className="relative rounded-full" onClick={() => setOpen(true)}><ShoppingBag className="h-5 w-5" /><span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground">{cartCount}</span></Button>}
        </div>
        <nav aria-label="Categorias do cardápio" className="menu-scrollbar-none mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-3 sm:px-6 lg:px-8">
          {groups.map(([category]) => <a key={category} href={`#${slug(category)}`} aria-current={currentCategory === slug(category) ? 'location' : undefined} onClick={() => { setSearch(''); setActiveCategory(slug(category)); }} className={`menu-category shrink-0 rounded-full border px-4 py-2 text-sm font-bold ${currentCategory === slug(category) ? 'border-primary/70 bg-primary text-primary-foreground' : 'border-border bg-card/70 text-muted-foreground hover:border-primary/50 hover:text-foreground'}`}>{category}</a>)}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-32 sm:px-6 lg:px-8">
        <section aria-label="Destaque principal do cardápio" className="menu-hero menu-premium-hero relative mt-5 overflow-hidden rounded-[2rem] border border-primary/25 bg-card sm:mt-7">
          <span aria-hidden className="menu-ember menu-ember-one" /><span aria-hidden className="menu-ember menu-ember-two" /><span aria-hidden className="menu-ember menu-ember-three" />
          <div className="relative grid lg:min-h-[500px] lg:grid-cols-[1.02fr_.98fr]">
            <div className="menu-hero-copy relative z-10 order-last flex flex-col justify-center p-6 sm:p-10 lg:order-none lg:p-14">
              <div className="flex flex-wrap items-center gap-3">
                <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary"><Flame className="h-4 w-4" />Ultraconnect · Eunápolis</p>
                <span className="rounded-full border border-border px-2.5 py-1 text-[10px] font-bold text-muted-foreground">{periodLabel}</span>
              </div>
              <h2 className="menu-premium-title mt-4 max-w-xl font-display text-[2.55rem] font-extrabold leading-[.98] sm:text-6xl lg:text-[4.15rem]">{heroTitle}</h2>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">{heroDescription}</p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                {dailyBanner ? <Link to="/marmita-do-dia" className="btn btn-primary menu-cta menu-buy-pulse h-13 rounded-full px-7 text-base">{stockExhausted || !dailyBanner.available ? 'Ver marmita do dia' : 'Pedir minha marmita'}<ArrowUpRight className="h-4 w-4" /></Link> : <a href={spotlight === 'burgers' && heroIsCombo ? '#combos' : spotlight === 'burgers' && groups.some(([category]) => category === 'Hambúrgueres') ? '#hamburgueres' : hasHighlights ? '#destaques' : `#${groups[0] ? slug(groups[0][0]) : 'como-pedir'}`} className="btn btn-primary menu-cta menu-buy-pulse h-13 rounded-full px-7 text-base">{spotlight === 'burgers' ? (heroIsCombo ? 'Ver combos' : 'Ver hambúrgueres') : stockExhausted ? 'Ver cardápio' : 'Quero pedir agora'}<ArrowDown className="h-4 w-4" /></a>}
                <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><MessageCircle className="h-4 w-4 text-success" />Pedido fácil pelo celular</span>
              </div>
            </div>
            <div className="menu-hero-image menu-premium-visual menu-gold-halo relative order-first min-h-[285px] overflow-hidden sm:min-h-[390px] lg:order-none lg:min-h-full">
              {!dailyBanner && heroProduct && <button type="button" aria-label={`Ver detalhes de ${heroProduct.name}`} onClick={() => setSelectedId(heroProduct.id)} className="menu-detail-trigger absolute inset-0 z-10 rounded-[2rem]" />}
              <MenuImage src={heroProduct?.image} alt={heroProduct?.name ?? 'Sabor e Brasa'} eager className="absolute inset-0 h-full w-full object-cover" />
              <div className="menu-premium-photo-shade absolute inset-0" />
              <div className="absolute right-4 top-4 flex items-center gap-1.5 rounded-full border border-primary/30 bg-background/75 px-3 py-2 text-xs font-extrabold text-primary shadow-glow backdrop-blur-xl sm:right-6 sm:top-6"><Sparkles className="h-4 w-4" />{spotlight === 'lunch' ? 'Marmita do Dia · 06h–14h' : spotlight === 'burgers' ? 'Hambúrgueres em destaque' : 'Escolha da casa'}</div>
              {heroProduct && <div className="menu-hero-product absolute inset-x-4 bottom-4 flex items-end justify-between gap-3 rounded-2xl border border-primary/20 bg-background/80 p-4 backdrop-blur-2xl sm:inset-x-6 sm:bottom-6 sm:p-5">
                <div className="min-w-0"><p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-primary">{heroIsCombo ? 'Combos' : heroProduct.category}</p><p className="mt-1 line-clamp-2 font-display text-xl font-extrabold leading-tight sm:text-2xl">{heroProduct.name}</p></div>
                <CatalogPrice price={heroProduct.price} regularPrice={heroProduct.regularPrice} className="shrink-0 font-display text-2xl font-extrabold text-primary sm:text-3xl"/>
              </div>}
            </div>
          </div>
        </section>

        <div className="menu-search menu-premium-search relative z-10 mx-auto -mt-6 flex items-center gap-3 rounded-2xl border border-border bg-elevated px-4 sm:mx-6 sm:mt-6">
          <Search className="h-5 w-5 shrink-0 text-primary" />
          <label htmlFor="catalog-search" className="sr-only">Buscar no cardápio</label>
          <input id="catalog-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="O que você quer saborear hoje?" className="h-15 min-w-0 flex-1 bg-transparent text-base font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground" />
          {search && <Button variant="ghost" size="icon" aria-label="Limpar busca" className="rounded-full" onClick={() => setSearch('')}><X className="h-4 w-4" /></Button>}
        </div>

        {stockExhausted && <p role="status" className="mt-5 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-center font-bold text-destructive">Cardápio indisponível no momento. Não estamos recebendo novos pedidos.</p>}

        {!searching && hasHighlights && <section id="destaques" className="scroll-mt-40 pt-12" aria-labelledby="highlights-title">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div><p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary"><Sparkles className="h-4 w-4" />Curadoria da casa</p><h2 id="highlights-title" className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">Destaques da casa</h2><p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">Escolha seu favorito e adicione ao pedido.</p></div>
            <span className="hidden items-center gap-2 text-xs font-semibold text-muted-foreground md:flex">Deslize para descobrir<ArrowRight className="h-4 w-4 text-primary" /></span>
          </div>
          <div className="menu-highlight-rail menu-scrollbar-none flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3 md:grid md:grid-cols-2 md:overflow-visible xl:grid-cols-3">
            {data.dailyOffer?.active && marmitasVisible && <Link to="/marmita-do-dia" className="menu-feature-card menu-premium-feature menu-gold-halo group relative min-h-[390px] min-w-[84vw] snap-start overflow-hidden rounded-[1.75rem] border border-primary/30 bg-card sm:min-w-[380px] md:min-w-0">
              <MenuImage src={data.dailyOffer.image} alt="Marmita do dia" className="absolute inset-0 h-full w-full object-cover" />
              <div className="menu-feature-overlay absolute inset-0" />
              <div className="relative flex min-h-[390px] flex-col justify-end p-5 sm:p-6"><span className="mb-auto inline-flex w-fit items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-extrabold text-primary-foreground"><Flame className="h-3.5 w-3.5" />Marmita do dia</span><p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-primary">Oferta de hoje</p><h3 className="font-display text-3xl font-extrabold">{data.dailyOffer.title}</h3><p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{data.dailyOffer.description}</p><div className="mt-5 flex items-center justify-between gap-3 border-t border-border/70 pt-4"><CatalogPrice price={data.dailyOffer.price} regularPrice={data.dailyOffer.regularPrice} className="font-display text-3xl font-extrabold text-primary"/><span className="flex items-center gap-1 text-sm font-bold">Conhecer a marmita<ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span></div></div>
            </Link>}
            {featured.map((product, index) => <FeaturedProductCard key={product.id} product={product} index={index} qty={inCart(product.id)} canOrder={canAdd(product)} orderingDisabled={stockExhausted} onAdd={() => add(product)} onDetails={() => setSelectedId(product.id)} />)}
          </div>
        </section>}

        {!searching && <section id="como-pedir" className="scroll-mt-40 pt-12" aria-labelledby="how-title">
          <div className="menu-how-panel rounded-[1.75rem] border border-border bg-card/60 p-5 sm:p-7">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-primary">Simples de verdade</p><h2 id="how-title" className="mt-2 font-display text-2xl font-extrabold sm:text-3xl">Peça em três passos</h2></div><span className="text-xs font-semibold text-muted-foreground">Rápido e sem complicação.</span></div>
            <ol className="grid gap-3 sm:grid-cols-3">
              <MenuStep number="01" icon={<Utensils className="h-5 w-5" />} title="Escolha seus favoritos" text="Toque no botão + para montar seu carrinho." />
              <MenuStep number="02" icon={<ShoppingBag className="h-5 w-5" />} title="Revise e finalize" text="Informe entrega ou retirada e como quer pagar." />
              <MenuStep number="03" icon={<MessageCircle className="h-5 w-5" />} title="Receba a confirmação" text="Nossa equipe confirma seu pedido pelo WhatsApp." />
            </ol>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-border pt-4 text-xs font-semibold text-muted-foreground">
              <span className="flex items-center gap-1.5"><Clock3 className="h-4 w-4 text-primary" />Marmitas: 06:00–15:30</span>
              <span className="flex items-center gap-1.5"><ChefHat className="h-4 w-4 text-primary" />Lanches: 16:00–23:30 · preparo às 18:00</span>
              <span className="flex items-center gap-1.5"><Truck className="h-4 w-4 text-primary" />Entregas saem a partir das: Manhã — 11:00 · Noite — 19:00</span>
            </div>
          </div>
        </section>}

        {searching && <div className="pt-8" role="status"><p className="text-sm text-muted-foreground">{resultCount === 1 ? '1 opção encontrada' : `${resultCount} opções encontradas`} para <b className="text-foreground">“{search.trim()}”</b></p></div>}

        {visibleGroups.map(([category, items], categoryIndex) => <section key={category} id={slug(category)} className="scroll-mt-40 pt-12" aria-labelledby={`${slug(category)}-title`}>
          <div className="mb-5 flex items-end gap-3"><span className="mb-1 hidden font-display text-sm font-bold text-primary/60 sm:inline">{String(categoryIndex + 1).padStart(2, '0')}</span><div><p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-primary">Explore e escolha</p><h2 id={`${slug(category)}-title`} className="mt-1 font-display text-3xl font-extrabold sm:text-4xl">{category}</h2></div><span className="mb-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-bold text-muted-foreground">{items.length} {items.length === 1 ? 'opção' : 'opções'}</span><span className="mb-2 h-px flex-1 bg-gradient-to-r from-border to-transparent" /></div>
          <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4">
            {items.map((product, index) => <ProductCard key={product.id} index={index} product={product} scheduled={now !== null && catalogScheduleAvailable(product.category, s, now)} orderingDisabled={stockExhausted} qty={inCart(product.id)} onAdd={() => add(product)} onDetails={() => setSelectedId(product.id)} />)}
          </div>
        </section>)}

        {searching && resultCount === 0 && <div className="py-16 text-center"><span className="mx-auto grid size-16 place-items-center rounded-full bg-secondary text-muted-foreground"><Search className="h-7 w-7" /></span><h2 className="mt-4 font-display text-2xl font-bold">Nada encontrado por aqui</h2><p className="mt-2 text-muted-foreground">Tente outro nome ou explore todas as categorias.</p><Button variant="outline" className="mt-5 rounded-full" onClick={() => setSearch('')}>Ver cardápio completo</Button></div>}
      </main>
      <Dialog open={Boolean(selectedProduct)} onOpenChange={value => { if (!value) setSelectedId(null); }}>
        <DialogContent className="menu-product-dialog max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-2xl gap-0 overflow-y-auto rounded-[1.75rem] border-primary/30 p-0 [&>button]:z-20 [&>button]:rounded-full [&>button]:bg-background/90 [&>button]:p-2" >
          {selectedProduct && <>
            <div className="menu-gold-halo relative aspect-[4/3] overflow-hidden rounded-t-[1.75rem] bg-muted sm:aspect-[16/10]">
              <MenuImage src={selectedProduct.image} alt={selectedProduct.name} className="menu-detail-photo h-full w-full object-cover" />
            </div>
            <div className="p-5 sm:p-7">
              <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.16em] text-primary">{catalogDisplayCategory(selectedProduct)}</p>
              <DialogTitle className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">{selectedProduct.name}</DialogTitle>
              <DialogDescription className="mt-4 whitespace-pre-line text-base leading-relaxed text-muted-foreground">{selectedProduct.description?.trim() || 'Este produto ainda não tem descrição cadastrada.'}</DialogDescription>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
                <CatalogPrice price={selectedProduct.price} regularPrice={selectedProduct.regularPrice} className="font-display text-3xl font-extrabold text-primary"/>
                <Button disabled={!canAdd(selectedProduct)} className="menu-cta rounded-full px-6" onClick={() => { add(selectedProduct); setSelectedId(null); }}>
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

function MenuStep({ number, icon, title, text }: { number: string; icon: ReactNode; title: string; text: string }) {
  return <li className="menu-step group relative overflow-hidden rounded-2xl border border-border/80 bg-background/45 p-4 sm:p-5"><span className="absolute right-3 top-1 font-display text-5xl font-extrabold text-secondary/80">{number}</span><span className="menu-step-icon grid size-11 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary">{icon}</span><h3 className="mt-4 font-display font-extrabold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p></li>;
}

function FeaturedProductCard({ product, index, qty, canOrder, orderingDisabled, onAdd, onDetails }: { product: CatalogProduct; index: number; qty: number; canOrder: boolean; orderingDisabled: boolean; onAdd: () => void; onDetails: () => void }) {
  return <article style={{ animationDelay: `${index * 80}ms` }} className="menu-feature-card menu-premium-feature menu-gold-halo menu-rise group relative min-h-[390px] min-w-[84vw] snap-start overflow-hidden rounded-[1.75rem] border border-primary/30 bg-card sm:min-w-[380px] md:min-w-0">
    <button type="button" aria-label={`Ver detalhes de ${product.name}`} onClick={onDetails} className="menu-detail-trigger absolute inset-0 z-10 rounded-[1.75rem]" />
    <MenuImage src={product.image} alt={product.name} className="absolute inset-0 h-full w-full object-cover" />
    <div className="menu-feature-overlay absolute inset-0" />
    <div className="relative flex min-h-[390px] flex-col justify-end p-5 sm:p-6"><span className="mb-auto inline-flex w-fit items-center gap-1.5 rounded-full border border-primary/30 bg-background/75 px-3 py-1.5 text-xs font-extrabold text-primary backdrop-blur-xl"><Sparkles className="h-3.5 w-3.5" />Destaque da casa</span><p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-primary">{catalogDisplayCategory(product)}</p><h3 className="line-clamp-2 font-display text-3xl font-extrabold">{product.name}</h3>{product.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{product.description}</p>}<div className="mt-5 flex items-center justify-between gap-3 border-t border-border/70 pt-4"><CatalogPrice price={product.price} regularPrice={product.regularPrice} className="font-display text-3xl font-extrabold text-primary"/>{canOrder ? <Button onClick={onAdd} className="menu-cta menu-buy-pulse relative z-20 rounded-full px-5" aria-label={`Adicionar destaque ${product.name}`}><Plus className="h-4 w-4" />{qty ? `Adicionar mais · ${qty}` : 'Quero este'}</Button> : <span className="rounded-full border border-border bg-background/60 px-3 py-2 text-xs font-bold text-muted-foreground">{orderingDisabled ? 'Pedidos pausados' : !product.available ? 'Esgotado' : 'Fora do horário'}</span>}</div></div>
  </article>;
}

function ProductCard({ product: p, index, scheduled, orderingDisabled, qty, onAdd, onDetails }: { product: CatalogProduct; index: number; scheduled: boolean; orderingDisabled: boolean; qty: number; onAdd: () => void; onDetails: () => void }) {
  const canOrder = p.available && scheduled && !orderingDisabled;
  return <article style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }} className={`menu-product menu-premium-product menu-rise group relative flex min-w-0 flex-col overflow-hidden rounded-[1.35rem] border border-border bg-card ${canOrder ? '' : 'opacity-60'}`}>
    <button type="button" aria-label={`Ver detalhes de ${p.name}`} onClick={onDetails} className="menu-detail-trigger absolute inset-0 z-10 rounded-[1.35rem]" />
    <div className="relative aspect-[1.08] overflow-hidden bg-muted">
      <MenuImage src={p.image} alt={p.name} className="h-full w-full object-cover" />
      <div className="menu-product-shade absolute inset-0" />
      {p.featured && <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border border-primary/30 bg-background/80 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-primary backdrop-blur-lg"><Sparkles className="h-3 w-3" />Destaque</span>}
      {qty > 0 && <span key={qty} className="menu-pop absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-success text-xs font-extrabold text-primary-foreground shadow-glow">{qty}</span>}
      {!canOrder && <span className="absolute inset-x-2 bottom-2 rounded-lg border border-border/50 bg-background/90 px-2 py-1.5 text-center text-[11px] font-bold text-muted-foreground backdrop-blur">{orderingDisabled ? 'Indisponível' : !scheduled ? 'Indisponível neste horário' : 'Esgotado'}</span>}
    </div>
    <div className="flex flex-1 flex-col p-3 sm:p-4">
      <h3 className="line-clamp-2 min-h-10 text-sm font-extrabold leading-tight sm:min-h-12 sm:text-base">{p.name}</h3>
      {p.description && <p className="mt-1.5 line-clamp-2 min-h-8 text-[11px] leading-relaxed text-muted-foreground sm:min-h-10 sm:text-xs">{p.description}</p>}
      <div className="mt-auto flex min-h-12 items-end justify-between gap-2 pt-3">
        <CatalogPrice price={p.price} regularPrice={p.regularPrice} className="font-display text-lg font-extrabold text-primary sm:text-xl"/>
        {canOrder ? <Button onClick={onAdd} aria-label={`Adicionar ${p.name}`} size="icon" className="menu-add-button menu-cta menu-buy-pulse relative z-20 size-10 shrink-0 rounded-full shadow-glow sm:size-11"><Plus className="h-5 w-5" /></Button> : <span className="pb-1 text-[10px] font-bold text-muted-foreground">No momento, indisponível</span>}
      </div>
    </div>
  </article>;
}
