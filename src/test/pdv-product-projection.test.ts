import { describe, expect, it, vi } from 'vitest';
import { readPdvProducts } from '@/lib/pdv-product-projection.server';

function mockDb(data: unknown,error: {message:string}|null=null) {
  const single=vi.fn().mockResolvedValue({data,error});
  const eq=vi.fn(()=>({single}));
  const select=vi.fn(()=>({eq}));
  const from=vi.fn(()=>({select}));
  return {db:{from} as unknown as Parameters<typeof readPdvProducts>[0],from,select,eq,single};
}
describe('PDV product-only projection',()=>{
  it('requests only products and preserves price, stock and activity',async()=>{
    const products=[{id:'m',name:'Marmita',price:19.9,stock:0,active:true},{id:'g',name:'Guaraná',price:5,stock:null,active:false}];
    const {db,from,select,eq}=mockDb({products});
    expect(await readPdvProducts(db)).toEqual(products);
    expect(from).toHaveBeenCalledWith('pdv_state');
    expect(select).toHaveBeenCalledWith('products:data->products');
    expect(eq).toHaveBeenCalledWith('id',1);
  });
  it('propagates failures rather than inventing availability',async()=>{
    await expect(readPdvProducts(mockDb(null,{message:'network'}).db)).rejects.toThrow('network');
    await expect(readPdvProducts(mockDb(null).db)).rejects.toThrow('Dados não encontrados');
    await expect(readPdvProducts(mockDb({products:[{id:'m'}]}).db)).rejects.toThrow();
  });
});
