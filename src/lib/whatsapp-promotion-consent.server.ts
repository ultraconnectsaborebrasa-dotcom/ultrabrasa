import { botWindow } from './whatsapp-rulebot';
import { isPromotionConfirmation, PROMOTION_INVITATION } from './whatsapp-promotion-consent';

type Admin = Awaited<typeof import('@/integrations/supabase/client.server')>['supabaseAdmin'];

export async function promotionConfirmationText(db: Admin, phone: string, job: string, key: string, text: string): Promise<string> {
  if (!isPromotionConfirmation(key) || botWindow() === 'closed' || text.length + PROMOTION_INVITATION.length + 2 > 4000) return text;
  const result = await db.rpc('wa_prepare_promotion_invitation', { _phone: phone, _job: job, _text: PROMOTION_INVITATION });
  if (result.error) throw new Error(result.error.message);
  return result.data === true ? `${text}\n\n${PROMOTION_INVITATION}` : text;
}

export async function recordPromotionInvitation(db: Admin, phone: string, job: string, key: string, providerId: string) {
  if (!isPromotionConfirmation(key)) return;
  const result = await db.rpc('wa_record_promotion_invitation', { _phone: phone, _job: job, _provider_id: providerId });
  if (result.error) throw new Error(result.error.message);
}