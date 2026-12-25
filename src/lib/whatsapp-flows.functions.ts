import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { flowSchema } from './whatsapp-flows';
import { businessSchema } from './whatsapp-business';
import { nativeMessageSchema } from './whatsapp-native-flows';
export const whatsappFlows = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const { data:allowed,error }=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(error||!allowed)throw new Error('Somente o administrador pode gerenciar fluxos.');
  const flows=await context.supabase.from('whatsapp_flows').select('*').order('updated_at',{ascending:false}).limit(100);
  const runs=await context.supabase.from('whatsapp_flow_runs').select('id,flow_id,phone,state,step_index,error,created_at').order('created_at',{ascending:false}).limit(30);
  if(flows.error||runs.error)throw new Error('Não foi possível carregar os fluxos.');
  const settings=await context.supabase.from('whatsapp_settings').select('business').eq('id',1).single();
  if(settings.error)throw new Error('Não foi possível carregar os textos do robô.');
  return {flows:flows.data,runs:runs.data,robotMessages:businessSchema.parse(settings.data.business).robotMessages};
});
export const saveNativeWhatsAppFlow=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(d=>nativeMessageSchema.parse(d)).handler(async({data,context})=>{
  const r=await context.supabase.rpc('save_wa_robot_message_media',{p_key:data.id,p_text:data.text,p_keywords:data.keywords,p_media:data.media??null});
  if(r.error)throw new Error(r.error.message);
  return {ok:true};
});
export const saveWhatsAppFlow=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d)=>flowSchema.parse(d)).handler(async({data,context})=>{
  const allowed=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(allowed.error||!allowed.data)throw new Error('Somente o administrador pode editar fluxos.');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  for(const step of data.steps.filter(s=>s.kind!=='text')) {
    const file=await supabaseAdmin.storage.from('whatsapp-flow-media').createSignedUrl(step.path,60);
    if(file.error)throw new Error('Arquivo da etapa não encontrado.');
  }
  const row={name:data.name,enabled:data.enabled,keyword:data.keyword,steps:data.steps,updated_at:new Date().toISOString()};
  const r=data.id?await context.supabase.from('whatsapp_flows').update(row).eq('id',data.id).select('id').single():await context.supabase.from('whatsapp_flows').insert(row).select('id').single();
  if(r.error)throw new Error(r.error.message);return r.data;
});
export const startWhatsAppFlow=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d)=>z.object({id:z.string().uuid(),flowId:z.string().uuid(),phone:z.string().regex(/^[1-9]\d{9,14}$/)}).parse(d)).handler(async({data,context})=>{
  const allowed=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(allowed.error||!allowed.data)throw new Error('Somente o administrador pode iniciar fluxos.');
  const {startFlow}=await import('./whatsapp-flows.server');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  return startFlow(supabaseAdmin,context.supabase,context.userId,data);
});
export const cancelWhatsAppFlow=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d)=>z.object({id:z.string().uuid()}).parse(d)).handler(async({data,context})=>{
  const allowed=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(allowed.error||!allowed.data)throw new Error('Sem permissão.');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const r=await supabaseAdmin.from('whatsapp_flow_runs').update({state:'cancelled',updated_at:new Date().toISOString()}).eq('id',data.id).eq('state','pending').select('id');
  if(r.error)throw new Error(r.error.message);
  if(!r.data.length)throw new Error('Etapa já em envio ou encerrada; atualize para conferir.');
  return {ok:true};
});
