import { whatsappSendOutcome } from './whatsapp-send-outcome';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { flowSchema, flowMaySend, nextFlowDue, flowKeywordMatches, type FlowStep } from './whatsapp-flows';
import { businessSchema, businessPeriod } from './whatsapp-business';
import { gateway, sendText, sendTyping } from './whatsapp.server';
import { confirmedThisTurn } from './whatsapp-confirmed-turn.server';
import { personalizeRobotMessage } from './whatsapp-personalization';
type DB=SupabaseClient<Database>;
function checked<T>(r:{data:T;error:{message:string}|null}):NonNullable<T> {if(r.error)throw new Error(r.error.message);if(r.data==null)throw new Error('Dados não encontrados.');return r.data;}
function checkedWrite(r:{error:{message:string}|null}):void {if(r.error)throw new Error(r.error.message);}
async function eligible(db:DB,phone:string,actor:string,automatic=false) {
  const cfg=checked(await db.from('whatsapp_settings').select('business,auto_reply_enabled,account_state').eq('id',1).single());
  const c=checked(await db.from('whatsapp_conversations').select('last_inbound_at,assigned_to,automation_paused,name').eq('phone',phone).single());
  const b=businessSchema.parse(cfg.business);
  if(!cfg.auto_reply_enabled||cfg.account_state!=='ok'||b.stockExhausted||b.circuitPaused||businessPeriod(b)==='closed')throw new Error('Robô desligado, atendimento encerrado ou WhatsApp indisponível.');
  if(!flowMaySend(c,automatic?null:actor)||automatic&&(c.automation_paused||c.assigned_to))throw new Error('Conversa transferida ou fora das 24 horas permitidas.');
  if(automatic&&await confirmedThisTurn(db,phone))throw new Error('Pedido confirmado neste turno. O atendimento continua com a equipe.');
  return c;
}
export async function startFlow(db:DB,userDb:DB,actor:string,d:{id:string;flowId:string;phone:string}) {
  const previousResult=await db.from('whatsapp_flow_runs').select('id,started_by,phone,flow_id').eq('id',d.id).maybeSingle();if(previousResult.error)throw new Error(previousResult.error.message);const previous=previousResult.data;
  if(previous){if(previous.started_by!==actor||previous.phone!==d.phone||previous.flow_id!==d.flowId)throw new Error('Execução inválida.');return {id:previous.id};}
  const raw=checked(await userDb.from('whatsapp_flows').select('*').eq('id',d.flowId).single());
  const flow=flowSchema.parse(raw);if(!flow.enabled)throw new Error('Ative o fluxo antes de iniciar.');
  checkedWrite(await userDb.rpc('wa_conversation_action',{_phone:d.phone,_action:'take'}));
  await eligible(db,d.phone,actor);
  checkedWrite(await db.from('whatsapp_flow_runs').insert({id:d.id,flow_id:d.flowId,phone:d.phone,steps:flow.steps,started_by:actor,due_at:nextFlowDue(flow.steps[0]!)}));
  return {id:d.id};
}
export async function sendMedia(db:DB,phone:string,step:FlowStep,key:string,actor:string|null,source='pdv') {
  const signed=checked(await db.storage.from('whatsapp-flow-media').createSignedUrl(step.path,300));
  const reserved=checked(await db.from('whatsapp_messages').insert({phone,direction:'out',source,kind:step.kind,body:step.text||`[${step.kind}]`,status:'sending',reply_to:key,sent_by:actor}).select('id').single());
  let accepted=false;
  try {
    // WhatsApp voice notes require OGG/Opus; MP3/M4A remain basic audio.
    const media={link:signed.signedUrl,...(step.kind==='audio'&&step.path.endsWith('.ogg')?{voice:true}:{}),...(step.kind!=='audio'&&step.text?{caption:step.text}:{})};
    const r=await gateway('/messages',{method:'POST',body:{messaging_product:'whatsapp',to:phone,type:step.kind,[step.kind]:media}});
    accepted=true;const id=r?.messages?.[0]?.id;if(!id)throw new Error('Envio sem identificador; conferir conversa.');
    checkedWrite(await db.from('whatsapp_messages').update({wa_message_id:id,status:'accepted'}).eq('id',reserved.id));
    checkedWrite(await db.rpc('wa_reconcile',{_id:id}));
    checkedWrite(await db.from('whatsapp_conversations').update({last_message:step.text||`[${step.kind}]`,last_message_at:new Date().toISOString()}).eq('phone',phone));
    return id as string;
  } catch(e) {
    const error=e instanceof Error?e.message:'Falha de envio';
    checkedWrite(await db.from('whatsapp_messages').update({status:whatsappSendOutcome(e,accepted),error}).eq('id',reserved.id).in('status',['sending','accepted','unknown']));throw e;
  }
}
export async function processFlowRuns(db:DB,limit=2) {
  for(let i=0;i<limit;i++) {
    const run=checked(await db.rpc('wa_claim_flow_run'))[0];if(!run)return;
    let sending=false;
    try {
      const flow=checked(await db.from('whatsapp_flows').select('enabled').eq('id',run.flow_id).single());
      if(!flow.enabled)throw new Error('Fluxo pausado.');
      const steps=flowSchema.shape.steps.parse(run.steps);let step=steps[run.step_index];if(!step)throw new Error('Etapa inválida.');
      const contact=await eligible(db,run.phone,run.started_by,run.automatic);
      step={...step,text:personalizeRobotMessage(step.text,contact.name,run.automatic)};
      if(step.typing) {
        const inbound=checked(await db.from('whatsapp_messages').select('wa_message_id').eq('phone',run.phone).eq('direction','in').order('provider_at',{ascending:false}).limit(1));
        if(inbound[0]?.wa_message_id)await sendTyping(run.phone,inbound[0].wa_message_id);
        await new Promise(r=>setTimeout(r,step.typing*1000));
        await eligible(db,run.phone,run.started_by,run.automatic);
      }
      const key=`flow:${run.id}:${run.step_index}`;
      const existing=checked(await db.from('whatsapp_messages').select('id').eq('reply_to',key).limit(1));
      if(existing.length)throw new Error('Envio anterior requer conferência.');
      sending=true;
      const providerId=step.kind==='text'
        ?await sendText(db,run.phone,step.text,{replyTo:key,sentBy:run.automatic?null:run.started_by,source:run.automatic?'auto':'pdv'})
        :await sendMedia(db,run.phone,step,key,run.automatic?null:run.started_by,run.automatic?'auto':'pdv');
      if(!providerId)throw new Error('WhatsApp não retornou identificador; conferir antes de repetir.');
      const next=steps[run.step_index+1];
      checkedWrite(await db.from('whatsapp_flow_runs').update({state:next?'pending':'completed',step_index:run.step_index+1,due_at:next?nextFlowDue(next):new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',run.id).eq('state','sending'));
    } catch(e) {
      checkedWrite(await db.from('whatsapp_flow_runs').update({state:sending?'unknown':'cancelled',error:e instanceof Error?e.message:'Falha no fluxo',updated_at:new Date().toISOString()}).eq('id',run.id).eq('state','sending'));
      // A cancelled keyword flow must not look like a completed attendance.
      // Preserve staff ownership and never retry a potentially delivered step.
      if(run.automatic){
        checkedWrite(await db.from('whatsapp_conversations').update({attendance_status:'needs_reply'}).eq('phone',run.phone).eq('automation_paused',false).is('assigned_to',null).neq('attendance_status','finished'));
      }
    }
  }
}

/** Exact inbound keyword only; no directory scan, no automatic promotion campaign. */
export async function startKeywordFlow(db:DB,phone:string,inboundId:string,text:string) {
  const active=checked(await db.from('whatsapp_flow_runs').select('id').eq('phone',phone).in('state',['pending','sending']).limit(1));
  if(active.length)return true;
  const previous=checked(await db.from('whatsapp_flow_runs').select('id').eq('inbound_id',inboundId).limit(1));
  if(previous.length)return true;
  const keyword=text.trim().toLocaleLowerCase('pt-BR');if(!keyword||keyword.length>100)return false;
  const found=checked(await db.from('whatsapp_flows').select('*').eq('enabled',true).eq('keyword',keyword).limit(1));
  const raw=found[0];if(!raw||!flowKeywordMatches(raw.keyword,text))return false;
  try {await eligible(db,phone,'',true);}catch{return false;}
  const flow=flowSchema.parse(raw);
  const r=await db.from('whatsapp_flow_runs').insert({id:crypto.randomUUID(),flow_id:raw.id,phone,steps:flow.steps,started_by:'00000000-0000-0000-0000-000000000000',automatic:true,inbound_id:inboundId,due_at:nextFlowDue(flow.steps[0]!)});
  if(r.error&&r.error.code!=='23505')throw new Error(r.error.message);
  return true;
}

