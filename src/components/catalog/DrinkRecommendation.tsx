import { CupSoda, Plus } from 'lucide-react';
import { brl } from '@/lib/pdv-store';
import type { CatalogProduct } from '@/lib/catalog';

export function DrinkRecommendation({ products, onAdd }: { products: CatalogProduct[]; onAdd: (product: CatalogProduct) => void }) {
  if (!products.length) return null;
  return <section aria-label="Sugestão de bebida" className="menu-rise space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
    <div className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ember-gradient text-primary-foreground shadow-glow"><CupSoda className="h-5 w-5" /></span>
      <div><h2 className="text-lg font-bold leading-tight">Quer acrescentar algo pra beber?</h2><p className="text-sm text-muted-foreground">Refrigerantes de lata e 1 litro · um toque e já entra no pedido</p></div>
    </div>
    <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1">{products.map((product, i) => (
      <button key={product.id} type="button" style={{ animationDelay: `${i * 60}ms` }} aria-label={`Incluir bebida ${product.name}`} onClick={() => onAdd(product)}
        className="menu-rise menu-card group flex w-32 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-border bg-card text-left">
        <div className="h-20 w-full overflow-hidden bg-muted">
          {product.image ? <img src={product.image} alt="" width={128} height={80} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-primary"><CupSoda className="h-8 w-8" /></div>}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-2">
          <b className="line-clamp-2 text-xs leading-tight">{product.name}</b>
          <span className="mt-auto flex items-center justify-between text-sm font-bold text-primary">{brl(product.price)}<span className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground transition group-hover:scale-110"><Plus className="h-3.5 w-3.5" /></span></span>
        </div>
      </button>))}
    </div>
  </section>;
}
