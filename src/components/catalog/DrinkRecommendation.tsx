import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { brl } from '@/lib/pdv-store';
import type { CatalogProduct } from '@/lib/catalog';

export function DrinkRecommendation({ products, onAdd }: { products: CatalogProduct[]; onAdd: (product: CatalogProduct) => void }) {
  if (!products.length) return null;
  return <section aria-label="Sugestão de bebida" className="space-y-3 border-y border-border py-4">
    <div><h2 className="text-lg font-bold">Quer acrescentar algo pra beber?</h2><p className="text-sm text-muted-foreground">Refrigerantes de lata e 1 litro</p></div>
    <div className="space-y-2">{products.map(product => <div key={product.id} className="flex items-center gap-3">
      {product.image && <img src={product.image} alt={product.name} width={48} height={48} className="size-12 rounded-md object-cover" />}
      <div className="min-w-0 flex-1"><b className="block text-sm">{product.name}</b><span className="text-sm text-primary">{brl(product.price)}</span></div>
      <Button size="sm" variant="outline" aria-label={`Incluir bebida ${product.name}`} onClick={() => onAdd(product)}><Plus size={16} />Adicionar</Button>
    </div>)}</div>
  </section>;
}