import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { nativeFlows, nativeMessageSchema, type NativeMessage, type RobotMessages } from '@/lib/whatsapp-native-flows';
import { saveNativeWhatsAppFlow } from '@/lib/whatsapp-flows.functions';
import { SERVICE_RETURN_MESSAGE } from '@/lib/whatsapp-service-return';
import { robotMessageTemplate } from '@/lib/whatsapp-personalization';

export function WhatsAppNativeFlows({messages,enabled,stock}:{messages:RobotMessages;enabled:boolean;stock:boolean}) {
  const [draft,setDraft]=useState<NativeMessage|null>(null);
  const [keywords,setKeywords]=useState('');
  const save=useServerFn(saveNativeWhatsAppFlow);
  const client=useQueryClient();
  const mutation=useMutation({mutationFn:save,onSuccess:async()=>{await client.invalidateQueries({queryKey:['whatsapp-flows']});await client.invalidateQueries({queryKey:['whatsapp']});toast.success('Texto do robô atualizado.');setDraft(null);},onError:(e)=>toast.error(e instanceof Error?e.message:'Não foi possível salvar.')});
  return <div className="space-y-3">
    <h2 className="font-semibold">Fluxos já usados pelo robô</h2>
    <p className="text-sm text-muted-foreground">Todas as mensagens usam {'{{primeiro_nome}}'}: somente o primeiro nome válido do cliente. Sem nome válido, o robô envia o texto sem nome.</p>
    <p className="text-sm text-muted-foreground">Edite a mensagem ou acrescente palavras-chave sem recriar o fluxo. Os horários, lembretes, mapa e pausas do atendimento continuam iguais. A palavra-chave corresponde à mensagem inteira, sem diferenciar maiúsculas ou acentos.</p>
    {draft?<div className="space-y-4 rounded-xl border bg-wa-surface p-4">
      <h3 className="font-semibold">{nativeFlows.find(f=>f.id===draft.id)?.name}</h3>
      <label className="block text-sm">Texto do robô<textarea aria-label="Texto do robô" className="mt-1 min-h-48 w-full rounded-lg border bg-background p-3" value={draft.text} maxLength={4000} onChange={e=>setDraft({...draft,text:e.target.value})}/></label>
      <label className="block text-sm">Palavras-chave adicionais<textarea aria-label="Palavras-chave adicionais" className="mt-1 min-h-20 w-full rounded-lg border bg-background p-3" value={keywords} onChange={e=>setKeywords(e.target.value)}/><span className="mt-1 block text-xs text-muted-foreground">Uma por linha, até 20. As palavras e regras atuais continuam funcionando. Lembretes e encerramentos continuam automáticos; palavras-chave não antecipam horários nem retomam atendimento pausado.</span></label>
      <p className="text-xs text-muted-foreground">Salvar não envia mensagens e não reenvia avisos anteriores.</p>
      <div className="flex flex-wrap gap-2"><Button disabled={mutation.isPending} onClick={()=>{const r=nativeMessageSchema.safeParse({...draft,keywords:[...new Set(keywords.split('\n').map(k=>k.trim()).filter(Boolean))]});if(!r.success){toast.error('Revise o texto e as palavras-chave (até 20, com até 100 caracteres cada).');return;}mutation.mutate({data:r.data});}}>Salvar texto do robô</Button><Button variant="outline" disabled={mutation.isPending} onClick={()=>setDraft(null)}>Cancelar alteração</Button><Button variant="ghost" disabled={mutation.isPending} onClick={()=>{const f=nativeFlows.find(f=>f.id===draft.id);if(f){setDraft({...draft,text:f.text,keywords:[]});setKeywords('');}}}>Restaurar texto original</Button></div>
    </div>:<div className="grid gap-3 md:grid-cols-2">{nativeFlows.map(f=><article key={f.id} className="rounded-xl border bg-wa-surface p-4">
      <div className="flex items-center justify-between gap-2"><h3 className="font-medium">{f.name}</h3><span className="text-xs text-muted-foreground">{!enabled?'Robô desligado':f.window==='stock'?(stock?'Em uso':'Configurado'):stock?'Aguardando reabertura':'Configurado'}</span></div>
      <p className="mt-1 text-xs text-muted-foreground">{f.when}</p><p className="my-3 line-clamp-3 whitespace-pre-wrap text-sm">{robotMessageTemplate(messages[f.id]?.text??f.text)}</p>
      {!!messages[f.id]?.keywords.length&&<p className="mb-2 text-xs text-muted-foreground">Palavras-chave: {messages[f.id]?.keywords.join(', ')}</p>}
      <Button variant="outline" size="sm" aria-label={`Editar ${f.name}`} onClick={()=>{setDraft({id:f.id,text:robotMessageTemplate(messages[f.id]?.text??f.text),keywords:messages[f.id]?.keywords??[]});setKeywords((messages[f.id]?.keywords??[]).join('\n'));}}>Editar texto e palavras-chave</Button>
    </article>)}</div>}
    <details className="rounded-xl border p-4"><summary className="cursor-pointer text-sm font-medium">Retorno no próximo expediente · aviso de serviço</summary><p className="mt-3 whitespace-pre-wrap text-sm">{robotMessageTemplate(SERVICE_RETURN_MESSAGE)}</p><p className="mt-2 text-xs text-muted-foreground">Texto de serviço preservado, sem ofertas, enviado uma vez dentro de 24 horas. Confirmação, Pix e coleta de dados continuam vinculados ao pedido e às regras atuais.</p></details>
  </div>;
}