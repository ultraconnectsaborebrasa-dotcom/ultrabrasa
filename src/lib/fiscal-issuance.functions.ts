import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { authorizeFiscalUser, fiscalTestAction } from './fiscal-issuance.server';

export const manageFiscalTest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().min(1).max(100), action: z.enum(['review', 'send', 'consult', 'xml', 'document']), confirmation: z.literal('EMITIR TESTE').optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await authorizeFiscalUser(context);
    if (data.action === 'send' && data.confirmation !== 'EMITIR TESTE') throw new Error('Confirme a emissão em homologação.');
    return fiscalTestAction(data.orderId, context.userId, data.action);
  });
