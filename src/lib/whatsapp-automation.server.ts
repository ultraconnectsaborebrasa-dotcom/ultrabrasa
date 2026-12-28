import { GatewayError } from '@lovable.dev/ai-gateway';
import { whatsappGatewayUnavailable } from './whatsapp-send-outcome';
// Delivery or lunch questions start the scripted lunch flow instead of a human handoff.
const LUNCH_INTEREST=/marmit|quentinh|almo[cç]o|comida|quero|pedido|pedir|card[aá]pio|hoje|entreg|delivery|frete|tele/i;
import { botWindow,windowStart,ruleParse,recentInboundChunks,GREETING_MESSAGE,nightOpeningMessage,AFTERNOON_MESSAGES,AFTERNOON_REMINDER_MESSAGE,AFTERNOON_REMINDER_DELAY_MS,isAfternoonMenuJob,isAfternoonReminderJob,CLOSING_MESSAGE,LUNCH_CLOSED_MESSAGE,HANDOFF_MESSAGE,CONFIRM_HINT,earlyLunchMessage,earlyLunchMessages,regularLunchMessages,lunchMenuOpen,faqReply,prefersManualOrder,isCatalogOrderMessage,FIRST_CONTACT_MESSAGE,FIRST_CONTACT_REMINDER_MESSAGE,FIRST_CONTACT_REMINDER_DELAY_MS,isFirstContactJob,isFirstContactReminderJob,ORDER_CONFIRMATION_REMINDER_DELAY_MS,isOrderConfirmationReminderJob,isStoreLocationQuestion,isStoreLocationJob,STORE_LOCATION_MESSAGE,STORE_LOCATION,STORE_LOCATION_MAPS_MESSAGE,isDeliveryTimeQuestion,DELIVERY_TIME_MESSAGE,deliveryMenuFollowUp } from './whatsapp-rulebot';
import { z } from 'zod';
import { readPdvProducts } from './pdv-product-projection.server';
import { businessSchema,conversationDraftSchema,missingOrderFields,followUpMessage,lunchQtyAck,summaryReady,paymentLabel,addressAck,titleAddr,deliveryAddressComplete,customerNameWithProfile } from './whatsapp-business';
import { gateway,sendText,sendLocation,sendTyping,digits } from './whatsapp.server';
import { ATTACHMENT_ACK, ATTACHMENT_GROUP_MS, hasRecentReply } from './whatsapp-attachments';
import { personalizeRobotMessage } from './whatsapp-personalization';
import { isOrderConfirmationJob, canSendOrderConfirmation, canSendPdvOrderConfirmation, orderConfirmedMessage, isNightOrderConfirmation } from './whatsapp-confirmation';
import { pixPaymentMessage } from './whatsapp-payment';
import { isStockExhaustedJob } from './whatsapp-stock-exhausted';
import { isServiceReturnJob, serviceReturnMessage } from './whatsapp-service-return';
import { nativeText, nativeKeyword, nativeKeywordReply, stockRobotMessage } from './whatsapp-native-flows';
import { isMarmitaPriceQuestion, marmitaPriceMessage } from './whatsapp-rulebot';
import { NIGHT_MENU_MESSAGE, NIGHT_REMINDER_MESSAGE, NIGHT_REMINDER_DELAY_MS, isNightOpeningJob, isNightReminderJob, personalizeNightMessage } from './whatsapp-rulebot';
import { brazilPhoneAlias, confirmedThisTurn } from './whatsapp-confirmed-turn.server';
export { brazilPhoneAlias } from './whatsapp-confirmed-turn.server';
type Admin = Awaited<typeof import('@/integrations/supabase/client.server')>['supabaseAdmin'];
type Job = {id:string;phone:string;kind:string;payload:unknown};
const jobPayload=z.object({replyWindow:z.string().optional(),closureInterrupted:z.boolean().optional(),stockMedia:z.boolean().optional(),text:z.string().max(4000).optional(),serviceReturnId:z.string().uuid().optional(),shift:z.enum(['morning','evening']).optional(),inboundId:z.string().optional(),orderId:z.string().nullable().optional(),requestId:z.string().optional(),pixPrompt:z.boolean().nullish().transform(value=>value??false),automatic:z.boolean().optional(),summaryVersion:z.number().int().optional(),summaryTotal:z.number().optional(),attendanceStartedAt:z.string().optional(),confirmationPrompt:z.boolean().optional(),confirmationReminder:z.boolean().optional(),location:z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),name:z.string().min(1).max(200),address:z.string().min(1).max(500)}).optional()});
const check = <T>(r:{data:T;error:{message:string}|null}):NonNullable<T> => {if(r.error) throw new Error(r.error.message);if(r.data===null||r.data===undefined)throw new Error('Dados não encontrados');return r.data;};
const checkEmpty = <T>(r:{data:T;error:{message:string}|null}):T => {if(r.error)throw new Error(r.error.message);return r.data;};
/** Uses the existing managed recovery schedule; never broadcasts to the contact directory. */
export async function prepareServiceReturns(db:Admin) {
  return check(await db.rpc('wa_prepare_service_returns'));
}
export async function queueJob(db:Admin,key:string,phone:string,kind:'interpret'|'text'|'document'|'receipt',payload:Record<string,unknown>,options:{delayMs?:number}={}) {
  checkEmpty(await db.from('whatsapp_jobs').upsert({dedup_key:key,phone:digits(phone),kind,payload:{...payload,...(kind==='text'&&payload['automatic']&&payload['inboundId']&&!isServiceReturnJob(key)?{replyWindow:windowStart()}: {})} as never,next_attempt_at:new Date(Date.now()+(options.delayMs??0)).toISOString()},{onConflict:'dedup_key',ignoreDuplicates:true}));
}
async function handoff(db:Admin,phone:string,reason:string,inboundId?:string,notify=false){
  // Silent pause: the customer never receives an automatic "vou encaminhar" message.
  void inboundId;void notify;
  checkEmpty(await db.from('whatsapp_conversations').update({automation_paused:true,automation_pause_reason:'human',order_confirmed_at:null,attendance_status:'needs_reply'}).eq('phone',phone));return reason;
}
/** Stock notices use one durable key per phone and service period, including
 * the fallback from a blocked sales job. Never revive a reserved/ambiguous send. */
async function queueStockNotice(db:Admin,phone:string,inboundId:string|undefined,b:ReturnType<typeof businessSchema.parse>,now=new Date()){
  const key=`stock-exhausted:${windowStart(now)}:${phone}`;
  const existing=checkEmpty(await db.from('whatsapp_jobs').select('id,state').eq('dedup_key',key).maybeSingle());
  if(existing&&['failed','unknown'].includes(existing.state)){await handoff(db,phone,'Aviso de estoque anterior requer conferência',inboundId);return;}
  if(existing?.state==='cancelled'&&inboundId){
    const reserved=checkEmpty(await db.from('whatsapp_messages').select('id,status').eq('reply_to',existing.id).maybeSingle());
    if(reserved){
      if(!['accepted','sent','delivered','read','played'].includes(reserved.status))await handoff(db,phone,'Aviso de estoque anterior requer conferência',inboundId);
      return;
    }
    const replacementKey=`${key}:replacement`;
    const replacement=checkEmpty(await db.from('whatsapp_jobs').select('state').eq('dedup_key',replacementKey).maybeSingle());
    if(replacement&&['cancelled','failed','unknown'].includes(replacement.state)){
      await handoff(db,phone,'Aviso de estoque substituto requer conferência',inboundId);return;
    }
    await queueJob(db,replacementKey,phone,'text',{text:stockRobotMessage(b.robotMessages,now).text,automatic:true,inboundId});
    return;
  }
  await queueJob(db,key,phone,'text',{text:stockRobotMessage(b.robotMessages,now).text,automatic:true,inboundId});
}
async function queueClosingNotice(db:Admin,phone:string,inboundId:string){
  await queueJob(db,`closing:${inboundId}`,phone,'text',{text:CLOSING_MESSAGE,automatic:true,inboundId});
}
async function interpret(db:Admin,j:Job){
  // Static/rule-based attendance: no AI generation calls in this flow.
  const payload=jobPayload.parse(j.payload);
  const cfg=check(await db.from('whatsapp_settings').select('business,auto_reply_enabled,account_state').eq('id',1).single());
  const b=businessSchema.parse(cfg.business??{});
  const c=check(await db.from('whatsapp_conversations').select('name,draft,draft_version,automation_paused,automation_pause_reason,order_confirmed_at,last_inbound_at,attendance_started_at,assigned_to').eq('phone',j.phone).single());
  if(!cfg.auto_reply_enabled||cfg.account_state!=='ok')return;
  const messages=check(await db.from('whatsapp_messages').select('direction,body,kind,wa_message_id,created_at').eq('phone',j.phone).order('provider_at',{ascending:false}).limit(30)).reverse();
  const current=messages.find(m=>m.wa_message_id===payload.inboundId);
  const latestInbound=messages.filter(m=>m.direction==='in').at(-1);
  if(latestInbound?.wa_message_id!==payload.inboundId)return;
  const text=(current?.body??'').trim();
  if(isCatalogOrderMessage(text)){
    // O pedido já existe: cancela lembretes e não responde. Aceite, Pix e mensagens manuais não são automáticos.
    checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('phone',j.phone).eq('kind','text').eq('payload->>automatic','true').in('state',['pending','leased']));
    if(!c.automation_paused||c.automation_pause_reason!=='order_confirmed'||!c.order_confirmed_at){
      checkEmpty(await db.from('whatsapp_conversations').update({automation_paused:true,automation_pause_reason:'order_confirmed',order_confirmed_at:new Date().toISOString(),draft:{},draft_version:c.draft_version+1}).eq('phone',j.phone).eq('draft_version',c.draft_version));
    }
    return;
  }
  // Depois de qualquer pedido, só um novo atendimento iniciado pela equipe pode reabrir o robô.
  if(c.automation_paused||c.assigned_to||await confirmedThisTurn(db,j.phone))return;
  if(!c.last_inbound_at||Date.now()-Date.parse(c.last_inbound_at)>86400000)return;
  const openReq=checkEmpty(await db.from('whatsapp_order_requests').select('id').eq('phone',j.phone).eq('status','awaiting_acceptance').limit(1));
  if(openReq?.length){await handoff(db,j.phone,'Cliente escreveu com pedido aguardando aceite');return;}
  const now=new Date();const win=botWindow(now);const since=windowStart(now);
  const attendanceStartedAt=c.attendance_started_at??c.last_inbound_at;
  // Atendimento antigo que ninguém encerrou: chamar em outro expediente da noite começa um novo, senão a abertura seria descartada.
  const nightAttendance=async()=>{
    if(!c.attendance_started_at||!c.last_inbound_at||Date.parse(c.attendance_started_at)>=Date.parse(since))return attendanceStartedAt;
    const restarted=Date.parse(c.last_inbound_at)>=Date.parse(since)?c.last_inbound_at:since;
    const rows=checkEmpty(await db.from('whatsapp_conversations').update({attendance_started_at:restarted}).eq('phone',j.phone).eq('attendance_started_at',c.attendance_started_at).select('attendance_started_at'))??[];
    return rows[0]?.attendance_started_at??attendanceStartedAt;
  };
  // A abertura é única por atendimento; se foi descartada sem ser enviada, uma nova mensagem do cliente a reagenda.
  const queueNightOpening=async(text:string,startedAt:string)=>{
    const key=`night-opening:${startedAt}:${j.phone}`;const jobData={text,automatic:true,inboundId:payload.inboundId,attendanceStartedAt:startedAt,replyWindow:since};
    await queueJob(db,key,j.phone,'text',jobData);
    checkEmpty(await db.from('whatsapp_jobs').update({state:'pending',payload:jobData as never,next_attempt_at:new Date().toISOString(),lease_until:null,completed_at:null,processing_error:null}).eq('dedup_key',key).eq('state','cancelled'));
  };
  const sentSince=checkEmpty(await db.from('whatsapp_messages').select('body,status').eq('phone',j.phone).eq('direction','out').gte('created_at',since)) ?? [];
  const firstContactCandidates=checkEmpty(await db.from('whatsapp_messages').select('body,status').eq('phone',j.phone).eq('direction','out').gte('created_at',attendanceStartedAt).order('created_at',{ascending:true}).limit(100)) ?? [];
  const firstContactTexts=[FIRST_CONTACT_MESSAGE,nativeText(b.robotMessages,FIRST_CONTACT_MESSAGE),personalizeRobotMessage(nativeText(b.robotMessages,FIRST_CONTACT_MESSAGE),c.name)];
  const firstContactRows=firstContactCandidates.filter(m=>m.status!=='failed'&&m.status!=='cancelled'&&firstContactTexts.some(t=>m.body?.startsWith(t)));
  const firstContactSeen=firstContactRows.length>0||(!c.attendance_started_at&&sentSince.some(m=>m.status!=='failed'&&m.status!=='cancelled'&&firstContactTexts.some(t=>m.body?.startsWith(t))));
  const already=(t:string)=>sentSince.some(m=>m.status!=='failed'&&m.status!=='cancelled'&&[t,nativeText(b.robotMessages,t),personalizeRobotMessage(nativeText(b.robotMessages,t),c.name)].some(v=>(m.body??'').startsWith(v.slice(0,40))));
  // Localização é informativa e permanece disponível no expediente, mesmo sem estoque.
  // Prazo e outras respostas comerciais dependem do modo de atendimento.
  if(win!=='closed'&&(isStoreLocationQuestion(text)||nativeKeyword(b.robotMessages,'location',text))){
    if(!already(STORE_LOCATION_MESSAGE)){
      const inbound=payload.inboundId??j.id;
      await queueJob(db,`store-location:${inbound}`,j.phone,'text',{text:STORE_LOCATION_MESSAGE,automatic:true,inboundId:payload.inboundId});
      await queueJob(db,`store-location-pin:${inbound}`,j.phone,'text',{text:STORE_LOCATION_MAPS_MESSAGE,location:STORE_LOCATION,automatic:true,inboundId:payload.inboundId},{delayMs:1000});
    }
    return;
  }
  if(b.stockExhausted){
    const stockMessage=stockRobotMessage(b.robotMessages,now).text;
    if(!already(stockMessage))await queueStockNotice(db,j.phone,payload.inboundId,b,now);
    return;
  }
  if(win==='closed'){
    if(!already(CLOSING_MESSAGE)&&payload.inboundId)await queueClosingNotice(db,j.phone,payload.inboundId);
    return;
  }
  const {startKeywordFlow}=await import('./whatsapp-flows.server');
  if(payload.inboundId&&await startKeywordFlow(db,j.phone,payload.inboundId,text))return;
  if(isDeliveryTimeQuestion(text)||nativeKeyword(b.robotMessages,'delivery-time',text)){
    const inbound=payload.inboundId??j.id;
    if(!already(DELIVERY_TIME_MESSAGE)){
      await queueJob(db,`delivery-time:${inbound}`,j.phone,'text',{text:DELIVERY_TIME_MESSAGE,automatic:true,inboundId:payload.inboundId});
      // Depois do prazo, o link do cardápio sai como segundo aviso — uma única vez por período.
      const menu=deliveryMenuFollowUp(now);
      if(menu&&!already(menu)&&!already(nightOpeningMessage(now)))await queueJob(db,`delivery-time-menu:${inbound}`,j.phone,'text',{text:menu,automatic:true,inboundId:payload.inboundId},{delayMs:1200});
    }
    return;
  }
  const products=await readPdvProducts(db);
  const lunchP=products.find(p=>p.id===b.lunchProductId&&p.active&&p.price>0);
  const previous=conversationDraftSchema.parse(c.draft);
  const inProgress=previous.items.length>0||!!previous.address.street||!!previous.payment;
  const keywordReply=!inProgress?nativeKeywordReply(b.robotMessages,text,win,now):null;
  if(keywordReply){
    if(!already(keywordReply)){
      if(win==='night'&&!c.attendance_started_at)checkEmpty(await db.from('whatsapp_conversations').update({attendance_started_at:attendanceStartedAt}).eq('phone',j.phone).is('attendance_started_at',null));
      if(win==='night'&&keywordReply===nativeText(b.robotMessages,NIGHT_MENU_MESSAGE)){await queueNightOpening(keywordReply,await nightAttendance());return;}
      const key=win==='lunch'?`first-contact:${attendanceStartedAt}:${j.phone}`:`native-keyword:${payload.inboundId??j.id}`;
      await queueJob(db,key,j.phone,'text',{text:keywordReply,automatic:true,inboundId:payload.inboundId,attendanceStartedAt});
    }
    return;
  }
  const manualByChat=prefersManualOrder(text);
  // O perfil já identifica o cliente antes da coleta: respostas soltas não viram um novo nome.
  const identifiedPrevious={...previous,customer:customerNameWithProfile(previous.customer,c.name)};
  const missingBefore=missingOrderFields(identifiedPrevious);
  // Lê a sequência atual sem reprocesar mensagens antigas nem sobrescrever correções do cliente.
  const chunks=previous.summarySent?[text]:recentInboundChunks(messages,payload.inboundId,since);
  let folded=identifiedPrevious;
  for(const chunk of chunks){folded=ruleParse(chunk,folded,lunchP?.id??'',missingOrderFields(folded)).draft;}
  const whole=ruleParse(text,identifiedPrevious,lunchP?.id??'',missingBefore);
  const foldedChanged=JSON.stringify(folded)!==JSON.stringify(previous);
  const parsed={...whole,draft:foldedChanged?folded:whole.draft,extracted:whole.extracted||foldedChanged};
  parsed.draft.customer=customerNameWithProfile(parsed.draft.customer,c.name);
  const previousTotal=Math.round(previous.items.reduce((sum,item)=>sum+(lunchP?.price??b.lunchPrice)*item.qty,0)*100)/100;
  const interactionConfirms=previous.summarySent&&summaryReady(previous,previousTotal)&&previous.quotedTotal===previousTotal;
  if(parsed.wantsHuman&&!interactionConfirms){await handoff(db,j.phone,'Cliente pediu atendente',payload.inboundId,true);return;}
  const say=async(key:string,t:string)=>queueJob(db,`${key}:${payload.inboundId}`,j.phone,'text',{text:t,automatic:true,inboundId:payload.inboundId});
  if(win==='afterLunch'){
    for(let i=0;i<AFTERNOON_MESSAGES.length;i++){
      const msg=AFTERNOON_MESSAGES[i];
      if(!msg||already(msg))continue;
      await queueJob(db,`campaign:${since}:afternoon:${i}:${j.phone}`,j.phone,'text',{text:msg,automatic:true,inboundId:payload.inboundId,attendanceStartedAt});
    }
    return;
  }
  if(win==='night'){
    const faq=faqReply(text,b,lunchP?.price??b.lunchPrice,now);
    if(faq){if(!already(faq))await say('night-faq',faq);return;}
    if(!inProgress&&!/marmit|quentinh/i.test(text)){
      const opening=nightOpeningMessage(now);
      if(!already(opening)){
        if(opening===NIGHT_MENU_MESSAGE&&!c.attendance_started_at)checkEmpty(await db.from('whatsapp_conversations').update({attendance_started_at:attendanceStartedAt}).eq('phone',j.phone).is('attendance_started_at',null));
        if(opening===NIGHT_MENU_MESSAGE)await queueNightOpening(opening,await nightAttendance());
        else await say('night',opening);
        return;
      }
      await handoff(db,j.phone,'Cliente precisa de ajuda no atendimento da noite',payload.inboundId,true);return;
    }
    if(/marmit|quentinh/i.test(text)&&!inProgress){if(!already(LUNCH_CLOSED_MESSAGE))await say('lunch-closed',LUNCH_CLOSED_MESSAGE);return;}
    await handoff(db,j.phone,'Atendimento da noite precisa de contexto humano',payload.inboundId,true);return;
  }
  if(!lunchP){await handoff(db,j.phone,'Marmita não configurada no PDV');return;}
  if(lunchP.stock!==null&&lunchP.stock<=0){await handoff(db,j.phone,'Disponibilidade da marmita precisa de conferência',payload.inboundId,true);return;}
  if(isMarmitaPriceQuestion(text)&&!interactionConfirms){
    const reply=marmitaPriceMessage(b,lunchP.price);
    if(!already(reply))await say('faq',reply);
    return;
  }
  // A abertura pertence ao atendimento, não ao período: voltar a chamar não repete o link.
  // Conversas antigas sem início recebem a abertura somente se ainda não houver pedido em coleta.
  if(!inProgress&&!firstContactSeen&&(c.attendance_started_at||parsed.greeting)){
    if(!c.attendance_started_at)checkEmpty(await db.from('whatsapp_conversations').update({attendance_started_at:attendanceStartedAt}).eq('phone',j.phone).is('attendance_started_at',null));
    await queueJob(db,`first-contact:${attendanceStartedAt}:${j.phone}`,j.phone,'text',{text:FIRST_CONTACT_MESSAGE,automatic:true,inboundId:payload.inboundId,attendanceStartedAt});
    return;
  }
  // Depois do resumo válido, qualquer interação confirma exatamente o que foi apresentado.
  if(current&&current.kind!=='text'&&!interactionConfirms){await handoff(db,j.phone,'Mensagem com áudio ou mídia requer atendimento humano',payload.inboundId,true);return;}
  const faq=faqReply(text,b,lunchP.price,now);
  if(faq&&!parsed.extracted&&!interactionConfirms){if(!already(faq))await say('faq',faq);return;}
  const earlyMessage=earlyLunchMessage(b,lunchP.price);
  const earlyCampaign=earlyLunchMessages(b,lunchP.price);
  const regularCampaign=regularLunchMessages(b,lunchP.price);
  const campaignSeen=firstContactSeen||already(GREETING_MESSAGE)||already(earlyMessage)||earlyCampaign.some(already)||regularCampaign.some(already);
  const lunchInterest=parsed.greeting||manualByChat||LUNCH_INTEREST.test(text);
  if(!inProgress&&!campaignSeen&&!parsed.extracted&&!lunchInterest){await handoff(db,j.phone,'Mensagem não identificada pelo robô',payload.inboundId,true);return;}
  const d=interactionConfirms?previous:parsed.draft;
  const total=interactionConfirms?previousTotal:Math.round(d.items.reduce((s,i)=>s+lunchP.price*i.qty,0)*100)/100;
  if(d.payment==='Pix'&&!b.pixKey){await handoff(db,j.phone,'Chave Pix não configurada');return;}
  const missing=missingOrderFields(d);
  const changed=!interactionConfirms&&JSON.stringify({...d,summarySent:false,quotedTotal:0})!==JSON.stringify({...previous,summarySent:false,quotedTotal:0});
  if((parsed.confirms||interactionConfirms)&&previous.summarySent&&!changed&&summaryReady(d,total,missing)&&previous.quotedTotal===total){
    if(!d.payment)return;
    const req={customer:d.customer,type:d.type,items:d.items.map(i=>({...i,note:i.note||'',quotedPrice:lunchP.price})),note:['Origem: BOT AUTOMÁTICO',d.payment==='Cartão'&&d.type==='Delivery'?'Levar maquininha':'',`Pagamento: ${paymentLabel(d.payment,d.type==='Delivery')}`].filter(Boolean).join(' · '),delivery:{address:d.address,paymentMethod:d.payment,cashFor:d.cashFor??0,chargeDeliveryFee:false}};
    const rid=checkEmpty(await db.rpc('wa_confirm_request',{_phone:j.phone,_inbound_id:payload.inboundId??j.id,_version:c.draft_version,_total:total,_request:req}));
    if(!rid)return;
    // Staff acceptance is required before the order reaches the kitchen; acceptance queues the confirmation message.
    return;
  }
  let reply:string;
  const nextVersion=c.draft_version+1;
  d.summarySent=false;d.quotedTotal=0;
  if(summaryReady(d,total,missing)){
    if(previous.summarySent&&!changed){reply=CONFIRM_HINT;d.summarySent=true;d.quotedTotal=total;}
    else{
      const brl=(v:number)=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
      const qty=d.items[0]?.qty??0;
      const where=d.type==='Delivery'?[`${titleAddr(d.address.street)}, ${d.address.number} — ${titleAddr(d.address.neighborhood)}`,d.address.reference?`Referência: ${d.address.reference}`:''].filter(Boolean).join('\n'):'Retirada no local';
      const troco=d.payment==='Dinheiro'?(d.cashFor?` (troco para ${brl(d.cashFor)})`:' (sem troco)'):'';
      reply=`Perfeito! ❤️ Confira seu pedido:\n\nNome: ${d.customer}\nQuantidade: ${qty} marmita${qty>1?'s':''}\nValor unitário: ${brl(lunchP.price)}\nTotal: ${brl(total)}\nEndereço: ${where}\nPagamento: ${d.payment}${troco}\n\nEstá tudo certinho? Posso confirmar seu pedido?`;
      // Only the sender can mark a new summary as accepted by WhatsApp.
    }
  } else if(manualByChat&&!parsed.extracted){reply=`Sem problema! Vamos montar seu pedido por aqui. ${followUpMessage(missing)}`;}
  else if(parsed.thanks&&!parsed.extracted){reply='Imagina! 😊 '+followUpMessage(missing);}
  else if(!parsed.extracted&&!parsed.greeting&&inProgress&&previous.summarySent){reply=CONFIRM_HINT;}
  else if(!lunchMenuOpen(now)&&!parsed.extracted&&!parsed.greeting&&!inProgress&&campaignSeen&&!messages.slice(0,-1).every(m=>m.direction==='out'||m.wa_message_id===payload.inboundId)&&!LUNCH_INTEREST.test(text)){await handoff(db,j.phone,'Mensagem não identificada pelo robô',payload.inboundId,true);return;}
  else{
    const ack=d.items[0]&&!previous.items.length?`${lunchQtyAck(d.items[0].qty)} `:d.type==='Delivery'&&deliveryAddressComplete(d)&&!deliveryAddressComplete(previous)?`${addressAck(d.address)} `:'';
    const ask=missing.length>1?`Para finalizar, me fala ${missing.map(f=>f==='itens e quantidades'?'quantas marmitas':f==='entrega ou retirada'?'o endereço completo':f==='rua'?'a rua':f==='número'?'o número da casa':f==='forma de pagamento'?'a forma de pagamento (Pix, cartão ou dinheiro)':f==='troco (ou sem troco)'?'se precisa de troco':`o ${f}`).filter((v,i,a)=>a.indexOf(v)===i).join(', ').replace(/, ([^,]*)$/,' e $1')} 😊`:followUpMessage(missing);
    reply=`${ack}${ask}`.trim();
  }
  const updated=check(await db.from('whatsapp_conversations').update({draft:d,draft_version:nextVersion}).eq('phone',j.phone).eq('draft_version',c.draft_version).eq('automation_paused',false).select('phone'));
  if(!updated.length)return;
  const confirmationPrompt=summaryReady(d,total,missing);
  await queueJob(db,`reply:${payload.inboundId}`,j.phone,'text',{text:reply,automatic:true,inboundId:payload.inboundId,...(confirmationPrompt?{summaryVersion:nextVersion,summaryTotal:total,confirmationPrompt:true}:{})});
}
/** The exact job id is the only outbound lookup; any reserved previous
 * attempt without positive evidence remains blocked, including templates. */
async function confirmSentSummary(db:Admin,phone:string,p:z.infer<typeof jobPayload>){
  if(p.summaryVersion===undefined)return;
  const draft=check(await db.from('whatsapp_conversations').select('draft').eq('phone',phone).single());
  checkEmpty(await db.from('whatsapp_conversations').update({draft:{...conversationDraftSchema.parse(draft.draft),summarySent:true,quotedTotal:p.summaryTotal??0}}).eq('phone',phone).eq('draft_version',p.summaryVersion).eq('automation_paused',false));
}
async function recoverExistingOutbound(db:Admin,jobId:string,phone?:string,p?:z.infer<typeof jobPayload>){
  const pre=checkEmpty(await db.from('whatsapp_messages').select('wa_message_id,status').eq('reply_to',jobId).maybeSingle());
  if(pre?.wa_message_id&&['accepted','sent','delivered','read','played'].includes(pre.status)){
    if(phone&&p)await confirmSentSummary(db,phone,p);
    checkEmpty(await db.from('whatsapp_jobs').update({state:'completed',provider_id:pre.wa_message_id,completed_at:new Date().toISOString(),lease_until:null}).eq('id',jobId));
    return true;
  }
  if(pre)throw new Error('Envio anterior requer revisão');
  return false;
}
/** A blocked automatic reply may be replaced, never replayed. Only a recent
 * direct inbound from the current attendance may trigger a new closure notice.
 * Scheduled reminders, attachments and service returns must not initiate one. */
async function resolveBlockedReply(db:Admin,j:Job&{dedup_key:string},p:z.infer<typeof jobPayload>,b:ReturnType<typeof businessSchema.parse>,enabled:boolean,c:{automation_paused:boolean;assigned_to?:string|null;last_inbound_at:string|null},reason:string){
  if(await recoverExistingOutbound(db,j.id,j.phone,p))return;
  const reminder=isFirstContactReminderJob(j.dedup_key)||isAfternoonReminderJob(j.dedup_key)||isNightReminderJob(j.dedup_key)||isOrderConfirmationReminderJob(j.dedup_key);
  if(enabled&&!c.automation_paused&&!c.assigned_to&&j.kind==='text'&&p.inboundId&&!p.stockMedia&&!reminder&&!isServiceReturnJob(j.dedup_key)&&!j.dedup_key.startsWith('attachment-ack:')&&c.last_inbound_at&&Date.now()-Date.parse(c.last_inbound_at)<300_000){
    const latest=checkEmpty(await db.from('whatsapp_messages').select('wa_message_id').eq('phone',j.phone).eq('direction','in').order('provider_at',{ascending:false}).limit(1))??[];
    if(latest[0]?.wa_message_id===p.inboundId&&!await confirmedThisTurn(db,j.phone)){
      const open=checkEmpty(await db.from('whatsapp_order_requests').select('id').eq('phone',j.phone).eq('status','awaiting_acceptance').limit(1));
      if(!open?.length){
        if(b.stockExhausted)await queueStockNotice(db,j.phone,p.inboundId,b);
        else if(botWindow()==='closed')await queueClosingNotice(db,j.phone,p.inboundId);
        else await handoff(db,j.phone,'Horário ou estoque mudou antes do envio',p.inboundId);
      }
    }
  }
  checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',processing_error:reason,lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));
}
function blockedMode(key:string,p:z.infer<typeof jobPayload>,stock:boolean){
  if(isServiceReturnJob(key))return stock;
  if(stock)return (!isStockExhaustedJob(key)&&!isStoreLocationJob(key))||!!p.replyWindow&&p.replyWindow!==windowStart();
  if(isStockExhaustedJob(key)||p.closureInterrupted)return true;
  return !!p.replyWindow&&p.replyWindow!==windowStart();
}
// Stop claiming new jobs before a long batch risks exhausting the worker's
// background execution window. In-flight sends are never forcibly retried.
export async function processJobs(db:Admin,limit=2,budgetMs=12_000){
  const started=Date.now();
  for(let n=0;n<limit;n++){
    if(n>0&&Date.now()-started>=budgetMs)return;
    let cfg=check(await db.from('whatsapp_settings').select('business,account_state,auto_reply_enabled,stock_exhausted_until').eq('id',1).single());
    if(cfg.stock_exhausted_until && new Date(cfg.stock_exhausted_until).getTime() <= Date.now()) {
      check(await db.rpc('expire_whatsapp_stock_exhausted'));
      cfg=check(await db.from('whatsapp_settings').select('business,account_state,auto_reply_enabled,stock_exhausted_until').eq('id',1).single());
    }
    // Receive attachments even when automatic replies are paused. Sending stays gated separately.
    if(n>0&&Date.now()-started>=budgetMs)return;
    const claimed=check(await db.rpc('wa_claim_job'));const j=claimed?.[0];if(!j)return;
    let payloadValidated=false;
    try{
      const p=jobPayload.parse(j.payload);
      payloadValidated=true;
      const serviceReturn=isServiceReturnJob(j.dedup_key);
      if(serviceReturn&&(!p.automatic||!p.serviceReturnId||j.dedup_key!==`service-return:${p.serviceReturnId}`||check(await db.rpc('wa_service_return_allowed',{_id:p.serviceReturnId}))!==true)){
        checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
      }
      const confirmation=isOrderConfirmationJob(j.dedup_key);
      const handoffNotice=j.dedup_key.startsWith('handoff:');
      const legacyLunchCampaign=j.dedup_key.startsWith('campaign:')&&!j.dedup_key.includes(':afternoon:');
      if(j.kind==='text'&&(legacyLunchCampaign||j.dedup_key.startsWith('menu-reminder:'))){
        checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
      }
      if(j.dedup_key.startsWith('receipt-ack:')){checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null}).eq('id',j.id));continue;}
      const business=businessSchema.parse(cfg.business);
      if(!['interpret','receipt'].includes(j.kind)&&(business.circuitPaused||cfg.account_state!=='ok')){
        checkEmpty(await db.from('whatsapp_jobs').update({state:'pending',lease_until:null,next_attempt_at:new Date(Date.now()+60000).toISOString()}).eq('id',j.id));continue;
      }
      let pdvOrder: {id:string;status:string;number?:number|undefined;customer?:string|undefined;paymentStatus?:string|undefined;payments:unknown[]} | undefined;
      const pdvPixJob=j.dedup_key.startsWith('accepted:pdv:')&&j.dedup_key.endsWith(':pix-key');
      if((confirmation||pdvPixJob)&&j.dedup_key.startsWith('accepted:pdv:')&&p.orderId){
        const snapshot=check(await db.from('pdv_state').select('data').eq('id',1).single());
        pdvOrder=z.object({orders:z.array(z.object({id:z.string(),status:z.string(),number:z.number().optional(),customer:z.string().optional(),paymentStatus:z.string().optional(),payments:z.array(z.unknown()).default([])}))}).parse(snapshot.data).orders.find(o=>o.id===p.orderId);
        if(!canSendPdvOrderConfirmation(pdvOrder?.status)){
          checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
        }
        // A confirmação independe da baixa; a cobrança Pix não deve ser enviada depois que a comanda já foi paga.
        if(pdvPixJob&&pdvOrder&&(pdvOrder.payments.length>0||pdvOrder.paymentStatus==='pago'||pdvOrder.status==='pago')){
          checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
        }
      }
      if((p.orderId||p.requestId)&&!pdvOrder){
        const q=db.from('whatsapp_order_requests').select('status,id').eq(p.requestId?'id':'order_id',p.requestId??p.orderId??'');
        const target=checkEmpty(await q.maybeSingle());
        if((confirmation&&!canSendOrderConfirmation(target?.status))||target&&['rejected','cancelled'].includes(target.status)){checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null}).eq('id',j.id));continue;}
        if(p.pixPrompt&&!confirmation){
          const snapshot=check(await db.from('pdv_state').select('data').eq('id',1).single());
          const orders=z.object({orders:z.array(z.object({id:z.string(),payments:z.array(z.unknown()).default([])}))}).parse(snapshot.data).orders;
          // Comprovante recebido antes do aceite não impede a chave; somente pagamento já baixado impede nova cobrança.
          if(orders.find(o=>o.id===p.orderId)?.payments.length){
            if(j.dedup_key.endsWith(':pix-key')){checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null}).eq('id',j.id));continue;}
            p.text='Seu pedido está confirmado! 😊';
          }
        }
      }
      if(confirmation&&!p.orderId&&!p.requestId){checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null}).eq('id',j.id));continue;}
      // Pedido do cardápio grava o celular com o 9; o WhatsApp do Brasil identifica a conversa sem ele (e vice-versa).
      const alias=brazilPhoneAlias(j.phone);
      if(alias){
        const own=checkEmpty(await db.from('whatsapp_conversations').select('last_inbound_at').eq('phone',j.phone).maybeSingle());
        if(!own?.last_inbound_at){
          const other=checkEmpty(await db.from('whatsapp_conversations').select('phone,last_inbound_at').eq('phone',alias).maybeSingle());
          if(other?.last_inbound_at){checkEmpty(await db.from('whatsapp_jobs').update({phone:alias}).eq('id',j.id));j.phone=alias;}
        }
      }
      const c=check(await db.from('whatsapp_conversations').select('name,automation_paused,automation_pause_reason,last_inbound_at,attendance_status,attendance_started_at,assigned_to,order_confirmed_at,draft,draft_version').eq('phone',j.phone).single());
      if(p.automatic&&!['interpret','receipt'].includes(j.kind)&&blockedMode(j.dedup_key,p,business.stockExhausted)){
        await resolveBlockedReply(db,j,p,business,cfg.auto_reply_enabled,c,'Resposta substituída ou interrompida: condição de atendimento mudou');continue;
      }
      if(isNightOpeningJob(j.dedup_key)||isNightReminderJob(j.dedup_key)){
        if(botWindow()!=='night'||nightOpeningMessage()!==NIGHT_MENU_MESSAGE||!p.attendanceStartedAt||Date.parse(p.attendanceStartedAt)<Date.parse(windowStart())||c.attendance_started_at!==p.attendanceStartedAt||c.assigned_to||c.order_confirmed_at){
          checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
        }
      }
      // Only the acceptance confirmation/Pix and manual staff messages survive this guard.
      if(p.automatic&&j.kind!=='receipt'&&!confirmation&&!j.dedup_key.endsWith(':pix-key')&&await confirmedThisTurn(db,j.phone)){
        checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
      }
      // A abertura pertence ao atendimento: outra saudação não a cancela nem cria um segundo envio.
      if(isFirstContactJob(j.dedup_key)&&p.attendanceStartedAt&&c.attendance_started_at!==p.attendanceStartedAt){
        checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
      }
      if(p.summaryVersion!==undefined&&c.draft_version!==undefined&&c.draft_version!==p.summaryVersion){
        checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString(),processing_error:'Rascunho atualizado antes do envio'}).eq('id',j.id));continue;
      }
      if(isOrderConfirmationReminderJob(j.dedup_key)){
        const currentDraft=conversationDraftSchema.safeParse(c.draft);
        if(c.order_confirmed_at||c.draft_version!==p.summaryVersion||!currentDraft.success||!currentDraft.data.summarySent){
          checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
        }
      }
      // Pedido do cardápio aguardando aceite também dispensa o lembrete, mesmo sem pausar a conversa.
      const reminderJob=isFirstContactReminderJob(j.dedup_key)||isAfternoonReminderJob(j.dedup_key)||isNightReminderJob(j.dedup_key);
      const awaitingCatalogOrder=reminderJob&&!c.order_confirmed_at&&Boolean(checkEmpty(await db.from('whatsapp_order_requests').select('id').eq('phone',j.phone).eq('status','awaiting_acceptance').limit(1))?.length);
      if(reminderJob&&awaitingCatalogOrder||(isFirstContactReminderJob(j.dedup_key)||isAfternoonReminderJob(j.dedup_key))&&c.order_confirmed_at){
        checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
      }
      const confirmedOrderIntake=j.kind==='interpret'&&c.automation_pause_reason==='order_confirmed';
      // Pausa órfã: pedido já recusado/cancelado e ninguém atendendo — o robô volta a responder.
      if(p.automatic&&c.automation_paused&&c.automation_pause_reason!=='order_confirmed'&&c.attendance_status==='new'&&!c.assigned_to){
        const open=checkEmpty(await db.from('whatsapp_order_requests').select('id').eq('phone',j.phone).eq('status','awaiting_acceptance').limit(1));
        if(!open?.length){checkEmpty(await db.from('whatsapp_conversations').update({automation_paused:false}).eq('phone',j.phone));c.automation_paused=false;}
      }
      // Comprovante enviado depois do pedido confirmado: o agradecimento único continua permitido.
      const confirmedOrderAttachmentAck=j.dedup_key.startsWith('attachment-ack:')&&c.automation_pause_reason==='order_confirmed';
      if(p.automatic&&j.kind!=='receipt'&&(((c.automation_paused||c.assigned_to)&&!handoffNotice&&!confirmedOrderIntake&&!confirmedOrderAttachmentAck)||!cfg.auto_reply_enabled)){checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString(),processing_error:'Automação indisponível ou atendimento humano ativo'}).eq('id',j.id));continue;}
      if(j.kind==='receipt'){const {processReceipt}=await import('./payment-receipts.server');await processReceipt(db,p.inboundId??'');}
      else if(j.kind==='interpret')await interpret(db,j);
      else{
        if(!c.last_inbound_at||Date.now()-Date.parse(c.last_inbound_at)>=86400000){
          const pixKeyJob=j.dedup_key.endsWith(':pix-key');
          if((confirmation||pixKeyJob)&&p.orderId&&j.kind==='text'){
            const req=checkEmpty(await db.from('whatsapp_order_requests').select('public_code,order_number,request').eq('order_id',p.orderId).maybeSingle());
            const code=req?.public_code??(req?.order_number?`#${req.order_number}`:pdvOrder?.number?`#${pdvOrder.number}`:'');
            // Fora da janela: só confirmação (com prazo) e, se o pagamento for Pix, a chave. Nada mais.
            if(code&&(confirmation||pixKeyJob)){
              if(await recoverExistingOutbound(db,j.id,j.phone,p))continue;
              const {sendTemplateMessage}=await import('./whatsapp.server');
              const night=isNightOrderConfirmation();
              const waId=confirmation
                ?await sendTemplateMessage(db,j.phone,night?'pedido_confirmado_noite':'pedido_confirmado_almoco',[code],orderConfirmedMessage().replace('Seu pedido foi',`Seu pedido ${code} foi`),{orderId:p.orderId,replyTo:j.id})
                :await sendTemplateMessage(db,j.phone,'pagamento_pix_pedido',[code,business.pixKey],pixPaymentMessage(business.pixKey),{orderId:p.orderId,replyTo:j.id});
              if(!waId)throw new Error('WhatsApp não retornou identificador');
              checkEmpty(await db.from('whatsapp_jobs').update({provider_id:waId,state:'completed',completed_at:new Date().toISOString(),lease_until:null}).eq('id',j.id));
              continue;
            }
          }
          checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',processing_error:'Janela de 24h encerrada; modelo aprovado necessário',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));
          continue;
        }
        if(await recoverExistingOutbound(db,j.id,j.phone,p))continue;
        let providerId:string|undefined;
        if(j.kind==='text'){
          let text=serviceReturn?serviceReturnMessage(p.shift):confirmation?orderConfirmedMessage():j.dedup_key.endsWith(':pix-key')?pixPaymentMessage(business.pixKey):p.text??'';
          if(p.automatic&&!serviceReturn&&!confirmation)text=nativeText(business.robotMessages,text);
          if(p.automatic&&(isNightOpeningJob(j.dedup_key)||isNightReminderJob(j.dedup_key)||text.includes('{{primeiro_nome}}')))text=personalizeNightMessage(text,c.name);
          if(p.automatic&&isStockExhaustedJob(j.dedup_key))text=p.stockMedia?`[${stockRobotMessage(business.robotMessages).media?.kind??'arquivo'}]`:stockRobotMessage(business.robotMessages).text;
          if(p.automatic&&(j.dedup_key.startsWith('campaign:')||isFirstContactJob(j.dedup_key)||isFirstContactReminderJob(j.dedup_key)||isAfternoonReminderJob(j.dedup_key)||isNightOpeningJob(j.dedup_key)||isNightReminderJob(j.dedup_key)||isOrderConfirmationReminderJob(j.dedup_key))&&p.inboundId){
            const latest=checkEmpty(await db.from('whatsapp_messages').select('wa_message_id').eq('phone',j.phone).eq('direction','in').order('provider_at',{ascending:false}).limit(1))??[];
            if(latest[0]?.wa_message_id!==p.inboundId){
              // Outra mensagem do cliente não cancela a abertura; só os lembretes dependem do silêncio.
              if((isFirstContactJob(j.dedup_key)||isNightOpeningJob(j.dedup_key))&&p.attendanceStartedAt&&latest[0]?.wa_message_id){
                p.inboundId=latest[0].wa_message_id;
              }else{checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;}
            }
          }
          if(p.automatic){
            const recent=checkEmpty(await db.from('whatsapp_messages').select('body,created_at,status').eq('phone',j.phone).eq('direction','out').gte('created_at',new Date(Date.now()-ATTACHMENT_GROUP_MS).toISOString()))??[];
            let duplicate=hasRecentReply(recent,text)||hasRecentReply(recent,personalizeRobotMessage(text,c.name));
            if(text===ATTACHMENT_ACK&&p.inboundId){
              const inbound=checkEmpty(await db.from('whatsapp_messages').select('media_id,created_at').eq('wa_message_id',p.inboundId).maybeSingle());
              if(inbound?.media_id){
                const earlier=checkEmpty(await db.from('whatsapp_messages').select('wa_message_id').eq('phone',j.phone).eq('direction','in').eq('media_id',inbound.media_id).lt('created_at',inbound.created_at).limit(1));
                duplicate=duplicate||Boolean(earlier?.length);
              }
            }
            if(duplicate){
              const confirmed=recent.some(m=>['accepted','sent','delivered','read','played'].includes(m.status)&&[text,personalizeRobotMessage(text,c.name)].some(t=>m.body?.trim()===t.trim()));
              if(p.summaryVersion!==undefined&&!confirmed)await handoff(db,j.phone,'Resumo semelhante sem confirmação de envio',p.inboundId);
              checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString(),processing_error:confirmed?'Resposta equivalente já aceita':'Resposta semelhante ou anexo anterior; não repetir'}).eq('id',j.id));continue;
            }
          }
          if(p.automatic){
            // A service return must not extend the window or send after staff/customer activity during typing.
            if(serviceReturn&&(!p.serviceReturnId||check(await db.rpc('wa_service_return_allowed',{_id:p.serviceReturnId}))!==true)){
              checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
            }
            await sendTyping(j.phone,p.inboundId??'');
            await new Promise(r=>setTimeout(r,j.dedup_key.startsWith('campaign:')?3000:1500+Math.min(1500,text.length*8)));
            const live=check(await db.from('whatsapp_conversations').select('automation_paused,assigned_to,last_inbound_at,draft_version').eq('phone',j.phone).single());
            const liveCfg=check(await db.from('whatsapp_settings').select('business,auto_reply_enabled,account_state').eq('id',1).single());
            const liveBusiness=businessSchema.parse(liveCfg.business);
            if((live.automation_paused&&!handoffNotice)||live.assigned_to||!liveCfg.auto_reply_enabled||await confirmedThisTurn(db,j.phone)){
              checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString(),processing_error:'Atendimento humano ou robô desativado'}).eq('id',j.id));continue;
            }
            if(p.summaryVersion!==undefined&&live.draft_version!==undefined&&live.draft_version!==p.summaryVersion){
              checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString(),processing_error:'Rascunho atualizado durante a digitação'}).eq('id',j.id));continue;
            }
            if(liveCfg.account_state!=='ok'||liveBusiness.circuitPaused){
              checkEmpty(await db.from('whatsapp_jobs').update({state:'pending',lease_until:null,next_attempt_at:new Date(Date.now()+60000).toISOString()}).eq('id',j.id));continue;
            }
            if(blockedMode(j.dedup_key,p,liveBusiness.stockExhausted)){
              await resolveBlockedReply(db,j,p,liveBusiness,liveCfg.auto_reply_enabled,live,'Resposta substituída ou interrompida durante a digitação');continue;
            }
            if(!live.last_inbound_at||Date.now()-Date.parse(live.last_inbound_at)>=86400000){
              checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString(),processing_error:'Janela de 24h encerrada durante digitação'}).eq('id',j.id));continue;
            }
            if(isStockExhaustedJob(j.dedup_key)&&!p.stockMedia)text=stockRobotMessage(liveBusiness.robotMessages).text;
            if(isNightOpeningJob(j.dedup_key)||isNightReminderJob(j.dedup_key)){
              const latest=checkEmpty(await db.from('whatsapp_messages').select('wa_message_id').eq('phone',j.phone).eq('direction','in').order('provider_at',{ascending:false}).limit(1))??[];
              const active=check(await db.from('whatsapp_conversations').select('attendance_started_at,assigned_to,order_confirmed_at').eq('phone',j.phone).single());
              if(isNightOpeningJob(j.dedup_key)&&latest[0]?.wa_message_id)p.inboundId=latest[0].wa_message_id;
              if(latest[0]?.wa_message_id!==p.inboundId||active.attendance_started_at!==p.attendanceStartedAt||active.assigned_to||active.order_confirmed_at||botWindow()!=='night'){
                checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null}).eq('id',j.id));continue;
              }
            }
            if(serviceReturn&&(!p.serviceReturnId||check(await db.rpc('wa_service_return_allowed',{_id:p.serviceReturnId}))!==true)){
              checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;
            }
          }
          if(p.stockMedia&&p.automatic&&isStockExhaustedJob(j.dedup_key)){
            const attachment=stockRobotMessage(businessSchema.parse(check(await db.from('whatsapp_settings').select('business').eq('id',1).single()).business).robotMessages).media;
            if(!attachment){checkEmpty(await db.from('whatsapp_jobs').update({state:'cancelled',lease_until:null,completed_at:new Date().toISOString()}).eq('id',j.id));continue;}
            const {sendMedia}=await import('./whatsapp-flows.server');
            providerId=await sendMedia(db,j.phone,{...attachment,text:'',delay:0,typing:0},j.id,null,'auto');
          }else providerId=p.location
            ?await sendLocation(db,j.phone,p.location,{fallbackText:STORE_LOCATION_MAPS_MESSAGE,source:p.automatic?'auto':'pdv',replyTo:j.id})
            :await sendText(db,j.phone,text,{source:p.automatic?'auto':'pdv',replyTo:j.id,orderId:p.orderId??null});
          if(!providerId)throw new Error('WhatsApp não retornou identificador');
          await confirmSentSummary(db,j.phone,p);
          if(p.automatic&&isStockExhaustedJob(j.dedup_key)&&!p.stockMedia&&stockRobotMessage(business.robotMessages).media){
            await queueJob(db,`${j.dedup_key}:media`,j.phone,'text',{text:'',automatic:true,stockMedia:true,inboundId:p.inboundId},{delayMs:1000});
          }
          if(p.automatic&&p.inboundId&&p.attendanceStartedAt&&isFirstContactJob(j.dedup_key)&&!isFirstContactReminderJob(j.dedup_key)){
            await queueJob(db,`first-contact-reminder:${p.attendanceStartedAt}:${j.phone}`,j.phone,'text',{text:FIRST_CONTACT_REMINDER_MESSAGE,automatic:true,inboundId:p.inboundId,attendanceStartedAt:p.attendanceStartedAt},{delayMs:FIRST_CONTACT_REMINDER_DELAY_MS});
          }
          if(p.automatic&&p.inboundId&&p.attendanceStartedAt&&isAfternoonMenuJob(j.dedup_key)){
            await queueJob(db,`afternoon-reminder:${p.attendanceStartedAt}:${j.phone}`,j.phone,'text',{text:AFTERNOON_REMINDER_MESSAGE,automatic:true,inboundId:p.inboundId,attendanceStartedAt:p.attendanceStartedAt},{delayMs:AFTERNOON_REMINDER_DELAY_MS});
          }
          if(p.automatic&&p.inboundId&&p.attendanceStartedAt&&isNightOpeningJob(j.dedup_key)){
            await queueJob(db,`night-reminder:${p.attendanceStartedAt}:${j.phone}`,j.phone,'text',{text:NIGHT_REMINDER_MESSAGE,automatic:true,inboundId:p.inboundId,attendanceStartedAt:p.attendanceStartedAt},{delayMs:NIGHT_REMINDER_DELAY_MS});
          }
          if(p.automatic&&p.inboundId&&p.confirmationPrompt&&p.summaryVersion!==undefined){
            await queueJob(db,`confirmation-reminder:${p.summaryVersion}:${j.phone}`,j.phone,'text',{text:CONFIRM_HINT,automatic:true,inboundId:p.inboundId,summaryVersion:p.summaryVersion,summaryTotal:p.summaryTotal,confirmationReminder:true},{delayMs:ORDER_CONFIRMATION_REMINDER_DELAY_MS});
          }
        }
        else{
          const b=businessSchema.parse(cfg.business);if(!b.pdfPath)throw new Error('Cadastre o PDF');
          const url=check(await db.storage.from('whatsapp-menu').createSignedUrl(b.pdfPath,300));
          const reserved=check(await db.from('whatsapp_messages').insert({phone:j.phone,direction:'out',kind:'document',body:'Cardápio PDF',source:'pdv',status:'sending',reply_to:j.id}).select('id').single());
          const r=await gateway('/messages',{method:'POST',body:{messaging_product:'whatsapp',to:j.phone,type:'document',document:{link:url.signedUrl,filename:'Cardapio-Ultrabrasa.pdf'}}});
          providerId=r?.messages?.[0]?.id;if(!providerId)throw new Error('WhatsApp não retornou identificador');
          checkEmpty(await db.from('whatsapp_messages').update({wa_message_id:providerId,status:'accepted'}).eq('id',reserved.id));checkEmpty(await db.rpc('wa_reconcile',{_id:providerId}));
        }
        checkEmpty(await db.from('whatsapp_jobs').update({provider_id:providerId??null}).eq('id',j.id));

      }
      checkEmpty(await db.from('whatsapp_jobs').update({state:'completed',completed_at:new Date().toISOString(),lease_until:null}).eq('id',j.id));
    }catch(e){
      const detail=e instanceof Error?e.message:String(e);
      const reason=payloadValidated?detail:'Validação interna antes do envio: '+detail;
      const ambiguous=payloadValidated&&(!['interpret','receipt'].includes(j.kind)||e instanceof GatewayError&&(e.outcome==='unknown'||['NetworkError','TimeoutError'].includes(e.name)));
      checkEmpty(await db.from('whatsapp_jobs').update({state:ambiguous?'unknown':'failed',processing_error:reason.slice(0,1000),lease_until:null}).eq('id',j.id));
      // A recusa de moeda do provedor fica registrada no envio, mas não pausa o robô nem a conversa.
      if(j.kind!=='receipt'&&!/\b131042\b/.test(reason))await handoff(db,j.phone,reason);
      if(e instanceof GatewayError&&[402,403,429].includes(e.httpStatus??0)){
        const b=businessSchema.parse(cfg.business);checkEmpty(await db.from('whatsapp_settings').update({business:{...b,circuitPaused:true,circuitReason:reason.slice(0,500)}}).eq('id',1));return;
      }
      // Leave untouched jobs pending for the next existing recovery interval.
      if(whatsappGatewayUnavailable(e))return;
    }
  }
}

