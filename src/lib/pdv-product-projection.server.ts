import { z } from 'zod';

type Admin = Awaited<typeof import('@/integrations/supabase/client.server')>['supabaseAdmin'];
const productsSchema=z.object({products:z.array(z.object({id:z.string(),name:z.string(),price:z.number(),stock:z.number().nullable(),active:z.boolean()}))});

/** Read the current catalog only. Never download orders just to check price or stock. */
export async function readPdvProducts(db: Admin) {
  const {data,error}=await db.from('pdv_state').select('products:data->products').eq('id',1).single();
  if(error)throw new Error(error.message);
  if(data===null||data===undefined)throw new Error('Dados não encontrados');
  return productsSchema.parse(data).products;
}
