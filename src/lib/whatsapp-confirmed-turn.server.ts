import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { windowStart } from './whatsapp-rulebot';

export function brazilPhoneAlias(phone:string):string|null {
  if(/^55\d{2}9\d{8}$/.test(phone))return phone.slice(0,4)+phone.slice(5);
  if(/^55\d{2}[6-9]\d{7}$/.test(phone))return phone.slice(0,4)+'9'+phone.slice(4);
  return null;
}

/** Read both Brazilian mobile representations; never merge contact history. */
export async function confirmedThisTurn(db:SupabaseClient<Database>,phone:string,now=new Date()):Promise<boolean> {
  const alias=brazilPhoneAlias(phone);
  const phones=alias?[phone,alias]:[phone];
  const since=windowStart(now);
  const conversations=await db.from('whatsapp_conversations').select('order_confirmed_at').in('phone',phones).gte('order_confirmed_at',since).limit(2);
  if(conversations.error)throw new Error(conversations.error.message);
  if(conversations.data?.some(c=>c.order_confirmed_at&&Date.parse(c.order_confirmed_at)>=Date.parse(since)))return true;
  // Closing/reopening attendance may clear its timestamp; persisted acceptance remains authoritative.
  const requests=await db.from('whatsapp_order_requests').select('status').in('phone',phones).eq('status','accepted').gte('updated_at',since).limit(1);
  if(requests.error)throw new Error(requests.error.message);
  return Boolean(requests.data?.some(r=>r.status==='accepted'));
}