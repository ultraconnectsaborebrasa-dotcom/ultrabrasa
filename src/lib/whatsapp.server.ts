import { whatsappSendOutcome } from './whatsapp-send-outcome';
// Server-only WhatsApp helpers. Import only inside server handlers.
import { ATTACHMENT_ACK, isAttachment } from './whatsapp-attachments';
import { businessSchema, conversationDraftSchema } from './whatsapp-business';
import { isPromotionChoice, isPromotionReplyCandidate } from './whatsapp-promotion-consent';
import { personalizeRobotMessage } from './whatsapp-personalization';
const GATEWAY_URL = 'https://connector-gateway.lovable.dev/whatsapp';
function keys() {
  const lovable = process.env['LOVABLE_API_KEY'];
  const wa = process.env['WHATSAPP_API_KEY'];
  if (!lovable) throw new Error('LOVABLE_API_KEY não configurada');
  if (!wa) throw new Error('WhatsApp ainda não conectado');
  return { lovable, wa };
}

export async function gateway(path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}) {
  const { lovable, wa } = keys();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 12_000);
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${GATEWAY_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${lovable}`, 'X-Connection-Api-Key': wa, 'Content-Type': 'application/json' },
      body: init.body === undefined ? null : JSON.stringify(init.body),
      signal: controller.signal,
    });
    text = await res.text();
  } catch {
    // A timeout/disconnection does not prove that the provider rejected the message.
    throw new Error(`WhatsApp transporte indisponível: ${controller.signal.aborted ? 'tempo limite excedido' : 'falha de conexão'}`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`WhatsApp [${res.status}]: ${text.slice(0, 500)}`);
  try { return text ? JSON.parse(text) : {}; }
  catch { throw new Error('WhatsApp transporte indisponível: resposta inválida'); }
}

type Admin = Awaited<typeof import('@/integrations/supabase/client.server')>['supabaseAdmin'];

export const digits = (s: string) => s.replace(/\D/g, '');

export async function downloadWhatsAppMedia(mediaId:string,opts:{audio?:boolean}={}) {
  if(!/^\d+$/.test(mediaId))throw new Error('Identificador de mídia inválido');
  const info=await gateway(`/media/${mediaId}`);
  const limit=5*1024*1024;
  if(!Number.isFinite(Number(info.file_size))||Number(info.file_size)<=0||Number(info.file_size)>limit)throw new Error('Arquivo excede 5 MB');
  const mime=String(info.mime_type??'');
  if(!(opts.audio?/^audio\/(ogg|mpeg|mp4|aac|amr|webm)/.test(mime):['image/jpeg','image/png','image/webp','application/pdf'].includes(mime))||typeof info.url!=='string')throw new Error('Formato não suportado');
  const {lovable,wa}=keys();
  const res=await fetch(`${GATEWAY_URL}/media_download`,{headers:{Authorization:`Bearer ${lovable}`,'X-Connection-Api-Key':wa,'X-WhatsApp-Media-URL':info.url}});
  if(!res.ok||!res.body)throw new Error(`Download WhatsApp falhou [${res.status}]`);
  const reader=res.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new Error('Arquivo excede 5 MB');}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return {bytes,mime};
}

/** Best-effort "typing..." indicator via read receipt. Cosmetic: never throws. */
export async function sendTyping(phone: string, messageId: string) {
  try {
    if (!/^wamid\.[^\s]+$/.test(messageId) || !digits(phone)) return;
    await gateway('/messages', { method: 'POST', timeoutMs: 1200, body: { messaging_product: 'whatsapp', status: 'read', message_id: messageId, typing_indicator: { type: 'text' } } });
  } catch { /* indicador é apenas visual */ }
}

/** Sends a text and records the outbound message. Returns the provider id. */
export async function sendText(db: Admin, phone: string, text: string, extra: { orderId?: string | null; sentBy?: string | null; sentByName?: string | null; source?: string; replyTo?: string | null } = {}) {
  const to = digits(phone);
  if (!/^[1-9]\d{9,14}$/.test(to)) throw new Error('Número inválido');
  if (!text.trim()) throw new Error('Mensagem vazia');
  const settings = await db.from('whatsapp_settings').select('account_state').eq('id',1).single();
  if(settings.error || settings.data.account_state !== 'ok') throw new Error('WhatsApp indisponível');
  const conversation = await db.from('whatsapp_conversations').select('last_inbound_at,name').eq('phone',to).single();
  if(conversation.error || !conversation.data.last_inbound_at || Date.now()-Date.parse(conversation.data.last_inbound_at)>=86400000) throw new Error('Fora da janela de 24h: é necessário um modelo aprovado');
  const robot = extra.source === 'auto' || Boolean(extra.replyTo && !extra.sentBy);
  const body = personalizeRobotMessage(text, conversation.data.name, robot).trim().slice(0, 4000);
  if (!body) throw new Error('Mensagem vazia');
  const reserved = await db.from('whatsapp_messages').insert({phone:to,direction:'out',source:extra.source??'pdv',body,status:'sending',order_id:extra.orderId??null,sent_by:extra.sentBy??null,sent_by_name:extra.sentByName??null,reply_to:extra.replyTo??null}).select('id').single();
  if(reserved.error) throw new Error(reserved.error.message);
  let accepted = false;
  try {
    const r = await gateway('/messages', { method: 'POST', body: { messaging_product: 'whatsapp', to, type: 'text', text: { body } } });
    const waId: string | undefined = r?.messages?.[0]?.id;
    accepted = true;
    if(!waId) throw new Error('WhatsApp não retornou o identificador; conferir envio antes de tentar novamente');
    const ins = await db.from('whatsapp_messages').update({wa_message_id:waId,status:'accepted'}).eq('id',reserved.data.id);
    if (ins.error) throw new Error(ins.error.message);
    await finishAcceptedMessage(db, waId, to, body);
    return waId;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const failed = await db.from('whatsapp_messages').update({status:whatsappSendOutcome(e,accepted),error:msg,...(whatsappSendOutcome(e,accepted)==='failed'?{failed_at:new Date().toISOString()}:{})}).eq('id',reserved.data.id).in('status',['sending','accepted','unknown']);
    if(failed.error) console.error('WhatsApp outcome persistence failed');
    throw e;
  }
}

export type WhatsAppLocation = { latitude: number; longitude: number; name: string; address: string };

/** Somente uma recusa definitiva do formato permite a alternativa por link; falhas ambíguas nunca são reenviadas. */
export function shouldUseLocationFallback(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /^WhatsApp \[(?:400|404|422)\]:/.test(message) && !/\b131042\b/.test(message)
    && /location|localiza|unsupported|not supported|invalid.{0,30}type|type.{0,30}invalid|parameter|param/i.test(message);
}

/** Envia o pino nativo e, se o provedor recusar esse formato, reutiliza o mesmo registro para o link do Maps. */
export async function sendLocation(db: Admin, phone: string, location: WhatsAppLocation, extra: { fallbackText: string; source?: string; replyTo?: string | null } ) {
  const to = digits(phone);
  if (!/^[1-9]\d{9,14}$/.test(to)) throw new Error('Número inválido');
  if (!Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90 || !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180) throw new Error('Coordenadas inválidas');
  const name = location.name.trim().slice(0, 200);
  const address = location.address.trim().slice(0, 500);
  const fallbackText = extra.fallbackText.trim().slice(0, 4000);
  if (!name || !address || !fallbackText) throw new Error('Dados da localização incompletos');
  const settings = await db.from('whatsapp_settings').select('account_state').eq('id',1).single();
  if(settings.error || settings.data.account_state !== 'ok') throw new Error('WhatsApp indisponível');
  const conversation = await db.from('whatsapp_conversations').select('last_inbound_at').eq('phone',to).single();
  if(conversation.error || !conversation.data.last_inbound_at || Date.now()-Date.parse(conversation.data.last_inbound_at)>=86400000) throw new Error('Fora da janela de 24h: é necessário um modelo aprovado');
  let body = `📍 ${name}\n${address}`;
  const reserved = await db.from('whatsapp_messages').insert({phone:to,direction:'out',source:extra.source??'pdv',kind:'location',body,status:'sending',reply_to:extra.replyTo??null}).select('id').single();
  if(reserved.error) throw new Error(reserved.error.message);
  let accepted = false;
  try {
    let r: any;
    try {
      r = await gateway('/messages', { method: 'POST', body: { messaging_product: 'whatsapp', to, type: 'location', location: { latitude: location.latitude, longitude: location.longitude, name, address } } });
    } catch (error) {
      if (!shouldUseLocationFallback(error)) throw error;
      body = fallbackText;
      const fallback = await db.from('whatsapp_messages').update({kind:'text',body}).eq('id',reserved.data.id);
      if(fallback.error) throw new Error(fallback.error.message);
      r = await gateway('/messages', { method: 'POST', body: { messaging_product: 'whatsapp', to, type: 'text', text: { body } } });
    }
    const waId: string | undefined = r?.messages?.[0]?.id;
    accepted = true;
    if(!waId) throw new Error('WhatsApp não retornou o identificador; conferir envio antes de tentar novamente');
    const ins = await db.from('whatsapp_messages').update({wa_message_id:waId,status:'accepted'}).eq('id',reserved.data.id);
    if (ins.error) throw new Error(ins.error.message);
    await finishAcceptedMessage(db, waId, to, body);
    return waId;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const failed = await db.from('whatsapp_messages').update({status:whatsappSendOutcome(e,accepted),error:msg,...(whatsappSendOutcome(e,accepted)==='failed'?{failed_at:new Date().toISOString()}:{})}).eq('id',reserved.data.id).in('status',['sending','accepted','unknown']);
    if(failed.error) console.error('WhatsApp outcome persistence failed');
    throw e;
  }
}

// The provider ID was already durably recorded. Pending callbacks can be
// reconciled later by the existing recovery path, without repeating the send.
async function finishAcceptedMessage(db: Admin, providerId: string, phone: string, body: string) {
  try {
    const result = await db.rpc('wa_reconcile', { _id: providerId });
    if (result.error) throw new Error(result.error.message);
  } catch { console.warn('WhatsApp: conciliação pendente após aceite'); }
  try { await touchConversation(db, phone, body, false); }
  catch { console.warn('WhatsApp: atualização de conversa pendente após aceite'); }
}

async function touchConversation(db: Admin, phone: string, last: string, inbound: boolean, name?: string | null, at = new Date().toISOString()) {
  if(inbound){const r=await db.rpc('wa_touch_inbound',{_phone:phone,_body:last,_name:name??'',_at:at});if(r.error)throw new Error(r.error.message);return;}
  const cur = await db.from('whatsapp_conversations').select('unread,name').eq('phone', phone).maybeSingle();
  if (cur.error) throw new Error(cur.error.message);
  const row: Record<string, unknown> = { phone, last_message: last.slice(0, 200), last_message_at: at };
  if (name || cur.data?.name) row['name'] = name || cur.data?.name;
  if (inbound) { row['unread'] = (cur.data?.unread ?? 0) + 1; row['last_inbound_at'] = at; }
  const up = await db.from('whatsapp_conversations').upsert(row as never, { onConflict: 'phone' });
  if (up.error) throw new Error(up.error.message);
}

const tsOf = (t?: string | number) => (t ? new Date(Number(t) * 1000).toISOString() : new Date().toISOString());

function describe(m: any): { kind: string; body: string; media: string | null } {
  const t = m?.type ?? 'text';
  if (t === 'text') return { kind: 'text', body: m.text?.body ?? '', media: null };
  const media = m?.[t];
  if (media && typeof media === 'object' && 'id' in media) return { kind: t, body: media.caption ?? media.filename ?? `[${t}]`, media: media.id };
  if (t === 'reaction') return { kind: t, body: `Reagiu ${m.reaction?.emoji ?? ''}`, media: null };
  if (t === 'location') return { kind: t, body: `📍 ${m.location?.latitude},${m.location?.longitude}`, media: null };
  return { kind: t, body: `[${t}]`, media: null };
}

async function storeMessage(db: Admin, m: any, direction: 'in' | 'out', source: string, phone: string, name?: string | null) {
  if (!m?.id) return false;
  const d = describe(m);
  const at = tsOf(m.timestamp);
  if(direction==='in'&&source==='customer'){
    const stored=await db.rpc('wa_store_inbound',{_message:{id:m.id,phone,kind:d.kind,body:d.body,media:d.media,name:name??null,at}});
    if(stored.error)throw new Error(stored.error.message);return Boolean(stored.data);
  }
  const ins = await db.from('whatsapp_messages').upsert({ wa_message_id: m.id, phone, direction, source, kind: d.kind, body: d.body, media_id: d.media, status: direction === 'in' ? 'received' : 'sent', provider_at: at }, { onConflict: 'wa_message_id', ignoreDuplicates: true }).select('id');
  if (ins.error) throw new Error(ins.error.message);
  const isNew = (ins.data?.length ?? 0) > 0;
  if (isNew) await touchConversation(db, phone, d.body, direction === 'in' && source === 'customer', name, at);
  return isNew;
}

async function maybeAutoReply(db: Admin, phone: string, inboundId: string) {
  const s = await db.from('whatsapp_settings').select('auto_reply_enabled,account_state').eq('id', 1).single();
  if (s.error) throw new Error(s.error.message);
  if (!s.data.auto_reply_enabled || s.data.account_state !== 'ok') return;
  const {queueJob}=await import('./whatsapp-automation.server');
  await queueJob(db,`interpret:${inboundId}`,phone,'interpret',{inboundId,automatic:true});
}

export async function processEvent(db: Admin, event: string, payload: any) {
  const value = payload?.entry?.[0]?.changes?.[0]?.value ?? {};
  if (event === 'whatsapp.message') {
    const names = new Map<string, string>((value.contacts ?? []).map((c: any) => [c.wa_id, c.profile?.name]));
    for (const m of value.messages ?? []) {
      const phone = digits(m.from ?? '');
      if (!phone) continue;
      await storeMessage(db, m, 'in', 'customer', phone, names.get(m.from));
      // Persist explicit choices even with the robot off or a human attending; never interpret them as an order.
      if(m.type==='text'&&isPromotionReplyCandidate(describe(m).body)){
        const choice=await db.rpc('wa_record_promotion_choice',{_phone:phone,_inbound_id:m.id});
        if(choice.error)throw new Error(choice.error.message);
        if(choice.data === true || isPromotionChoice(describe(m).body)) continue;
      }
      if(isAttachment(m.type,describe(m).media)){
        const {queueJob}=await import('./whatsapp-automation.server');
        await queueJob(db,`attachment-ack:${m.id}`,phone,'text',{text:ATTACHMENT_ACK,inboundId:m.id,automatic:true});
        if(['image','document'].includes(m.type))await queueJob(db,`receipt:${m.id}`,phone,'receipt',{inboundId:m.id,automatic:false});
        const conversation=await db.from('whatsapp_conversations').select('draft').eq('phone',phone).single();
        if(conversation.error)throw new Error(conversation.error.message);
        const settings=await db.from('whatsapp_settings').select('business').eq('id',1).single();
        if(settings.error)throw new Error(settings.error.message);
        const stockExhausted=businessSchema.parse(settings.data.business??{}).stockExhausted;
        if(conversationDraftSchema.parse(conversation.data.draft??{}).summarySent||stockExhausted)await maybeAutoReply(db,phone,m.id);
      }else await maybeAutoReply(db, phone, m.id);
    }
  } else if (event === 'whatsapp.status') {
    for (const s of value.statuses ?? []) {
      const r = await db.rpc('wa_apply_status', { _id: s.id, _status: s.status, _at: tsOf(s.timestamp), _errors: s.errors ?? null });
      if (r.error) throw new Error(r.error.message);
    }
  } else if (event === 'whatsapp.smb_message_echoes') {
    for (const m of value.message_echoes ?? []) await storeMessage(db, m, 'out', 'phone', digits(m.to ?? ''));
  } else if (event === 'whatsapp.history') {
    for (const h of value.history ?? []) for (const t of h.threads ?? []) for (const m of t.messages ?? []) {
      const phone = digits(t.id ?? m.from ?? m.to ?? '');
      if (!phone) continue;
      const fromBusiness = m.from && digits(m.from) !== phone;
      await storeMessage(db, m, fromBusiness ? 'out' : 'in', 'history', phone);
    }
  } else if (event === 'whatsapp.smb_app_state_sync') {
    for (const s of value.state_sync ?? []) {
      const phone = digits(s.contact?.phone_number ?? '');
      if (!phone || s.action !== 'add') continue;
      const up = await db.from('whatsapp_conversations').upsert({ phone, name: s.contact?.full_name ?? null }, { onConflict: 'phone', ignoreDuplicates: false });
      if (up.error) throw new Error(up.error.message);
    }
  } else if (event === 'whatsapp.account_update') {
    const ev = value.event as string | undefined;
    const blocked = ['PARTNER_REMOVED', 'PARTNER_APP_UNINSTALLED', 'ACCOUNT_OFFBOARDED'].includes(ev ?? '') || (ev === 'DISABLED_UPDATE' && value.ban_info?.waba_ban_state === 'DISABLE');
    let accountDeleted=false;
    if(ev==='ACCOUNT_DELETED'){const number=await gateway('/phone_number?fields=display_phone_number');accountDeleted=digits(value.phone_number??'')===digits(number.display_phone_number??'');}
    const state = blocked||accountDeleted ? 'blocked' : ev === 'ACCOUNT_RECONNECTED' ? 'ok' : undefined;
    const r = await db.from('whatsapp_settings').update({ account_event: ev ?? null, ...(state ? { account_state: state } : {}), updated_at: new Date().toISOString() }).eq('id', 1);
    if (r.error) throw new Error(r.error.message);
  }
  // Other events stay stored in the inbox for reference.
}

export async function runEvent(db: Admin, row: { id: string; event: string; payload: unknown; attempts: number }) {
  const claimed=await db.from('whatsapp_webhook_events').update({lease_until:new Date(Date.now()+60000).toISOString()}).eq('id',row.id).is('processed_at',null).or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`).select('id');
  if(claimed.error) return false;
  if(!claimed.data.length) return true;
  try {
    await processEvent(db, row.event, row.payload);
    const r = await db.from('whatsapp_webhook_events').update({ processed_at: new Date().toISOString(), processing_error: null,lease_until:null }).eq('id', row.id);
    if (r.error) throw new Error(r.error.message);
    return true;
  } catch (e) {
    const attempts = row.attempts + 1;
    await db.from('whatsapp_webhook_events').update({ attempts, lease_until:null,processing_error: e instanceof Error ? e.message : String(e), next_attempt_at: new Date(Date.now() + Math.min(3600, 30 * 2 ** attempts) * 1000).toISOString() }).eq('id', row.id);
    return false;
  }
}

/** Retries a few unfinished events whose backoff expired (fair: ordered by next attempt). */
export async function recoverPending(db: Admin, limit = 5) {
  const p = await db.from('whatsapp_webhook_events').select('id,event,payload,attempts').is('processed_at', null).lte('next_attempt_at', new Date().toISOString()).order('next_attempt_at').limit(limit);
  if (p.error) return;
  for (const row of p.data) await runEvent(db, row);
}

/** Envia modelo aprovado pela Meta: usado quando o cliente não abriu conversa nas últimas 24h (ex.: pedido pelo cardápio). */
export async function sendTemplateMessage(db: Admin, phone: string, template: string, params: string[], body: string, extra: { orderId?: string | null; replyTo?: string | null } = {}) {
  const to = digits(phone);
  if (!/^[1-9]\d{9,14}$/.test(to)) throw new Error('Número inválido');
  const reserved = await db.from('whatsapp_messages').insert({phone:to,direction:'out',source:'auto',body,status:'sending',order_id:extra.orderId??null,reply_to:extra.replyTo??null}).select('id').single();
  if (reserved.error) throw new Error(reserved.error.message);
  let accepted = false;
  try {
    const r = await gateway('/messages', { method: 'POST', body: { messaging_product: 'whatsapp', to, type: 'template', template: { name: template, language: { code: 'pt_BR' }, components: [{ type: 'body', parameters: params.map(text => ({ type: 'text', text })) }] } } });
    const waId: string | undefined = r?.messages?.[0]?.id;
    accepted = true;
    if (!waId) throw new Error('WhatsApp não retornou o identificador; conferir envio antes de tentar novamente');
    const up = await db.from('whatsapp_messages').update({wa_message_id:waId,status:'accepted'}).eq('id',reserved.data.id);
    if (up.error) throw new Error(up.error.message);
    await finishAcceptedMessage(db, waId, to, body);
    return waId;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.from('whatsapp_messages').update({status:whatsappSendOutcome(e,accepted),error:msg,...(whatsappSendOutcome(e,accepted)==='failed'?{failed_at:new Date().toISOString()}:{})}).eq('id',reserved.data.id).in('status',['sending','accepted','unknown']);
    throw e;
  }
}
