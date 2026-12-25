import { z } from 'zod';
export const robotMediaSchema=z.object({kind:z.enum(['image','audio','video']),path:z.string().regex(/^flows\/[a-zA-Z0-9-]+\.(jpg|png|mp3|ogg|m4a|mp4|3gp)$/)});
export const flowStepSchema = z.object({
  kind: z.enum(['text','image','audio','video']),
  text: z.string().max(1000).default(''),
  path: z.string().max(200).default(''),
  delay: z.number().int().min(0).max(3600),
  typing: z.number().int().min(0).max(20),
}).superRefine((s,c) => {
  if(s.kind==='text'&&!s.text.trim()) c.addIssue({code:'custom',message:'Escreva a mensagem.'});
  if(s.kind!=='text'&&!/^flows\/[a-f0-9-]+\.(jpg|png|mp3|ogg|m4a|mp4|3gp)$/.test(s.path)) c.addIssue({code:'custom',message:'Envie um arquivo para esta etapa.'});
});
export const flowSchema = z.object({id:z.string().uuid().optional(),name:z.string().trim().min(1).max(100),enabled:z.boolean(),keyword:z.string().trim().max(100).default('').transform(v=>v.toLocaleLowerCase('pt-BR')),steps:z.array(flowStepSchema).min(1).max(20)});
export type FlowStep = z.infer<typeof flowStepSchema>;
export type Flow = z.infer<typeof flowSchema>;
export function flowMaySend(c:{last_inbound_at:string|null;assigned_to:string|null},actor:string|null,now=Date.now()) {
  return !!c.last_inbound_at && now-Date.parse(c.last_inbound_at)<86400000 && now>=Date.parse(c.last_inbound_at) && c.assigned_to===actor;
}
export function nextFlowDue(step:FlowStep,now=Date.now()) { return new Date(now+step.delay*1000).toISOString(); }
export const newFlowStep = ():FlowStep => ({kind:'text',text:'',path:'',delay:0,typing:0});

export function flowKeywordMatches(keyword:string,text:string) { return !!keyword.trim() && keyword.trim().toLocaleLowerCase('pt-BR')===text.trim().toLocaleLowerCase('pt-BR'); }
