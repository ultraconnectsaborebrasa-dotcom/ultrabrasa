import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { PROMOTION_INVITATION } from './whatsapp-promotion-consent';

async function requireAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (error || !data) throw new Error('Somente o administrador pode usar o WhatsApp');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin;
}

async function requireStaff(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc('wa_staff');
  if (error || !data) throw new Error('Sem permissão para o WhatsApp');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin;
}

export const whatsappStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await requireStaff(context);
    if (!process.env['WHATSAPP_API_KEY']) return { connected: false as const, reason: 'Não conectado' };
    const { gateway, recoverPending } = await import('@/lib/whatsapp.server');
    await recoverPending(db, 5);
    try {
      const p = await gateway('/phone_number?fields=display_phone_number,verified_name,quality_rating,is_on_biz_app');
      return { connected: true as const, phone: p.display_phone_number as string, name: p.verified_name as string | undefined, quality: p.quality_rating as string | undefined, coexistence: Boolean(p.is_on_biz_app) };
    } catch (e) {
      return { connected: false as const, reason: e instanceof Error ? e.message : 'Falha ao consultar' };
    }
  });

export const whatsappSend = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { phone: string; text: string; orderId?: string | null }) => {
    if (typeof i?.phone !== 'string' || typeof i?.text !== 'string' || !i.text.trim() || i.text.length > 4000) throw new Error('Mensagem inválida');
    return { phone: i.phone, text: i.text, orderId: typeof i.orderId === 'string' ? i.orderId.slice(0, 80) : null };
  })
  .handler(async ({ data, context }) => {
    const db = await requireStaff(context);
    const take=await context.supabase.rpc('wa_conversation_action',{_phone:data.phone.replace(/\D/g,''),_action:'take'});
    if(take.error)throw new Error(take.error.message);
    const { sendText } = await import('@/lib/whatsapp.server');
    const phone = data.phone.replace(/\D/g, '');
    const promotionKey = data.text === PROMOTION_INVITATION ? `manual-promotion:${crypto.randomUUID()}` : null;
    if (promotionKey) {
      const prepared = await db.rpc('wa_prepare_manual_promotion_invitation', { _phone: phone, _key: promotionKey, _text: PROMOTION_INVITATION });
      if (prepared.error) throw new Error(prepared.error.message);
      if (!prepared.data) throw new Error('Este cliente já recebeu o convite ou respondeu. Confira também se enviou mensagem nas últimas 24 horas.');
    }
    const id = await sendText(db, phone, data.text, { orderId: data.orderId, replyTo: promotionKey, sentBy: context.userId, sentByName: (await context.supabase.from('profiles').select('display_name').eq('id', context.userId).maybeSingle()).data?.display_name ?? null });
    if (promotionKey) {
      const recorded = await db.rpc('wa_record_promotion_invitation', { _phone: phone, _job: promotionKey, _provider_id: id });
      if (recorded.error) throw new Error('Mensagem enviada, mas não foi possível registrar o convite. Confira a conversa antes de tentar novamente.');
    }
    const waiting=await context.supabase.rpc('wa_conversation_action',{_phone:data.phone.replace(/\D/g,''),_action:'waiting'});
    if(waiting.error)throw new Error(waiting.error.message);
    return { id };
  });

export const whatsappSyncHistory = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context);
    const { gateway } = await import('@/lib/whatsapp.server');
    const out: string[] = [];
    for (const sync_type of ['smb_app_state_sync', 'history']) {
      try { await gateway('/smb_app_data', { method: 'POST', body: { messaging_product: 'whatsapp', sync_type } }); out.push(`${sync_type}: ok`); }
      catch (e) { out.push(`${sync_type}: ${e instanceof Error ? e.message : 'erro'}`); }
    }
    return { results: out };
  });

/** Returns one received photo or audio to authorized staff; the file never gets a public address. */
export const whatsappMedia = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => {
    if (typeof i?.id !== 'string' || !/^[0-9a-f-]{8,64}$/i.test(i.id)) throw new Error('Mensagem inválida');
    return { id: i.id };
  })
  .handler(async ({ data, context }) => {
    const db = await requireStaff(context);
    const row = await db.from('whatsapp_messages').select('media_id,kind').eq('id', data.id).maybeSingle();
    if (row.error) throw new Error(row.error.message);
    const { whatsappMediaKind, bytesToBase64 } = await import('@/lib/whatsapp-media');
    const kind = whatsappMediaKind(String(row.data?.kind ?? ''), row.data?.media_id);
    if (!kind || !row.data?.media_id) return { ok: false as const, error: 'Esta mensagem não tem foto ou áudio.' };
    const { downloadWhatsAppMedia } = await import('@/lib/whatsapp.server');
    try {
      const file = await downloadWhatsAppMedia(row.data.media_id, { audio: kind === 'audio' });
      return { ok: true as const, mime: file.mime, data: bytesToBase64(file.bytes) };
    } catch (e) {
      console.error('WhatsApp media download failed', data.id, e instanceof Error ? e.message : e);
      return { ok: false as const, error: 'O arquivo não está mais disponível no WhatsApp.' };
    }
  });
