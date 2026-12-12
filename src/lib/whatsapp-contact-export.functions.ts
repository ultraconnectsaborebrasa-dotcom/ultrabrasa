import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { ContactPage } from './whatsapp-contact-export';

export async function readWhatsAppContactPage(context: { supabase: SupabaseClient<Database>; userId: string }, cursor: string | null): Promise<ContactPage> {
  const permission = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (permission.error || !permission.data) throw new Error('Somente o administrador pode exportar contatos.');
  let query = context.supabase.from('whatsapp_conversations').select('phone,name,customer_id').order('phone').limit(500);
  if (cursor !== null) query = query.gt('phone', cursor);
  const result = await query;
  if (result.error) throw new Error('Não foi possível carregar os contatos. Tente novamente.');
  const ids = [...new Set(result.data.flatMap(row => row.customer_id ? [row.customer_id] : []))];
  const names = new Map<string, string>();
  if (ids.length) {
    const customers = await context.supabase.from('pdv_customers').select('id,profile_name').in('id', ids);
    if (customers.error) throw new Error('Não foi possível carregar os nomes dos contatos. Tente novamente.');
    for (const customer of customers.data) if (customer.profile_name?.trim()) names.set(customer.id, customer.profile_name);
  }
  return {
    contacts: result.data.map(row => ({ phone: row.phone, name: (row.customer_id ? names.get(row.customer_id) : null) ?? row.name })),
    nextCursor: result.data.length === 500 ? result.data.at(-1)?.phone ?? null : null,
  };
}

export const whatsappExportContacts = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ cursor: z.string().regex(/^\d{1,20}$/).nullable() }).parse(input))
  .handler(({ data, context }) => readWhatsAppContactPage(context, data.cursor));