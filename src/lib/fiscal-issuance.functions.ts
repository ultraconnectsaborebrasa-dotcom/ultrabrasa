import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { authorizeFiscalUser, fiscalAction } from './fiscal-issuance.server';

export const manageFiscalTest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ orderId: z.string().min(1).max(100), action: z.enum(['review', 'send', 'consult', 'xml', 'document']), environment: z.union([z.literal(1),z.literal(2)]).default(2), confirmation: z.enum(['EMITIR TESTE','EMITIR PRODUÇÃO']).optional() }).parse(input))
  .handler(async ({ data, context }) => {
    await authorizeFiscalUser(context);
    if (data.action==='send' && data.confirmation!==(data.environment===1 ? 'EMITIR PRODUÇÃO' : 'EMITIR TESTE')) throw new Error('Confirme o ambiente de emissão selecionado.');
    return fiscalAction(data.orderId, context.userId, data.action, data.environment);
  });

