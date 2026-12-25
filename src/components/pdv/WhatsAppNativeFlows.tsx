import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { nativeFlows, nativeMessageSchema, type NativeMessage, type RobotMessages } from '@/lib/whatsapp-native-flows';
import { saveNativeWhatsAppFlow } from '@/lib/whatsapp-flows.functions';
import { SERVICE_RETURN_MESSAGE } from '@/lib/whatsapp-service-return';
import { robotMessageTemplate } from '@/lib/whatsapp-personalization';

export function WhatsAppNativeFlows({messages,enabled,stock,onSaved}:{messages:RobotMessages;enabled:boolean;stock:boolean;onSaved?:()=>void}) {
  const [draft,setDraft]=useState<NativeMessage|null>(null);
  const [keywords,setKeywords]=useState('');
  const [uploading,setUploading]=useState(false);
  const [mediaUrl,setMediaUrl]=useState('');
  async function preview(path:string){const r=await supabase.storage.from('whatsapp-flow-media').createSignedUrl(path,3600);if(r.error){toast.error('Não foi possível abrir o arquivo.');return;}setMediaUrl(r.data.signedUrl);}
  async function upload(file:File){
    const mime:Record<string,{kind:'image'|'audio'|'video';ext:string}>={'image/jpeg':{kind:'image',ext:'jpg'},'image/png':{kind:'image',ext:'png'},'audio/mpeg':{kind:'audio',ext:'mp3'},'audio/ogg':{kind:'audio',ext:'ogg'},'audio/mp4':{kind:'audio',ext:'m4a'},'video/mp4':{kind:'video',ext:'mp4'},'video/3gpp':{kind:'video',ext:'3gp'}};
    const format=mime[file.type];if(!format||file.size>(format.kind==='image'?5:16)*1024*1024){toast.error('Use JPG/PNG até 5 MB; MP3/OGG/M4A ou MP4/3GP até 16 MB.');return;}
    setUploading(true);try{const path=`flows/${crypto.randomUUID()}.${format.ext}`;const r=await supabase.storage.from('whatsapp-flow-media').upload(path,file,{contentType:file.type});if(r.error)throw r.error;setDraft(d=>d?{...d,media:{kind:format.kind,path}}:d);await preview(path);toast.success('Arquivo carregado. Clique em Salvar texto do robô para aplicar.');}catch{toast.error('Não foi possível carregar o arquivo.');}finally{setUploading(false);}
  }
  const save=useServerFn(saveNativeWhatsAppFlow);
  const client=useQueryClient();
  const mutation=useMutation({mutationFn:save,onSuccess:async()=>{await client.invalidateQueries({queryKey:['whatsapp-flows']});await client.invalidateQueries({queryKey:['whatsapp']});toast.success('Texto do robô atualizado.');setDraft(null);onSaved?.();},onError:(e)=>toast.error(e instanceof Error?e.message:'Não foi possível salvar.')});
  return <div className="space-y-3">
    <h2 className="font-semibold">Primeiras mensagens e avisos do robô</h2>
    <p className="text-sm text-muted-foreground">Todas as mensagens usam {'{{primeiro_nome}}'}: somente o primeiro nome válido do cliente. Sem nome válido, o robô envia o texto sem nome.</p>
    <p className="text-sm text-muted-foreground">Edite a mensagem ou acrescente palavras-chave sem recriar o fluxo. Os horários, lembretes, mapa e pausas do atendimento continuam iguais. A palavra-chave corresponde à mensagem inteira, sem diferenciar maiúsculas ou acentos.</p>
    {draft?<div className="space-y-4 rounded-xl border bg-wa-surface p-4">
      <h3 className="font-semibold">{nativeFlows.find(f=>f.id===draft.id)?.name}</h3>
      <label className="block text-sm">Texto do robô<textarea aria-label="Texto do robô" className="mt-1 min-h-48 w-full rounded-lg border bg-background p-3" value={draft.text} maxLength={4000} onChange={e=>setDraft({...draft,text:e.target.value})}/></label>
      {(draft.id==='stock'||draft.id==='stock-sabbath')&&<div className="space-y-2 rounded-lg border p-3">
        <label className="block text-sm">Foto, áudio ou vídeo do aviso<input aria-label="Foto, áudio ou vídeo do aviso" type="file" accept="image/jpeg,image/png,audio/mpeg,audio/ogg,audio/mp4,video/mp4,video/3gpp" disabled={uploading||mutation.isPending} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);e.target.value='';}} className="mt-2 block w-full text-sm"/></label>
        <p className="text-xs text-muted-foreground">JPG/PNG até 5 MB; MP3/OGG/M4A e MP4/3GP até 16 MB. O texto sai primeiro e o arquivo logo depois.</p>
        <p className="text-xs text-muted-foreground">Para aparecer como mensagem de voz do WhatsApp, use OGG com codec Opus, mono. MP3 e M4A saem como arquivo de áudio. O WhatsApp oficial não disponibiliza o indicador “gravando áudio”.</p>
        {uploading&&<p role="status">Enviando arquivo…</p>}
        {draft.media?<><p className="text-sm">Arquivo atual: {draft.media.kind==='image'?'Foto':draft.media.kind==='audio'?'Áudio':'Vídeo'}</p>{mediaUrl&&(draft.media.kind==='image'?<img src={mediaUrl} alt="Foto do aviso de estoque esgotado" width={320} height={200} loading="lazy" className="max-h-48 w-full rounded-lg object-contain"/>:draft.media.kind==='audio'?<audio src={mediaUrl} controls preload="none" className="w-full"/>:<video src={mediaUrl} controls preload="none" className="max-h-48 w-full rounded-lg"/>)}<Button variant="outline" disabled={uploading||mutation.isPending} onClick={()=>{setDraft({...draft,media:null});setMediaUrl('');}}>Remover arquivo</Button></>:<p className="text-xs text-muted-foreground">Sem arquivo: somente mensagem de texto.</p>}
      </div>}
      <label className="block text-sm">Palavras-chave adicionais<textarea aria-label="Palavras-chave adicionais" className="mt-1 min-h-20 w-full rounded-lg border bg-background p-3" value={keywords} onChange={e=>setKeywords(e.target.value)}/><span className="mt-1 block text-xs text-muted-foreground">Uma por linha, até 20. As palavras e regras atuais continuam funcionando. Lembretes e encerramentos continuam automáticos; palavras-chave não antecipam horários nem retomam atendimento pausado.</span></label>
      <p className="text-xs text-muted-foreground">Salvar não envia mensagens e não reenvia avisos anteriores.</p>
      <div className="flex flex-wrap gap-2"><Button disabled={mutation.isPending||uploading} onClick={()=>{const r=nativeMessageSchema.safeParse({...draft,keywords:[...new Set(keywords.split('\n').map(k=>k.trim()).filter(Boolean))]});if(!r.success){toast.error('Revise o texto e as palavras-chave (até 20, com até 100 caracteres cada).');return;}mutation.mutate({data:r.data});}}>Salvar texto do robô</Button><Button variant="outline" disabled={mutation.isPending||uploading} onClick={()=>setDraft(null)}>Cancelar alteração</Button><Button variant="ghost" disabled={mutation.isPending||uploading} onClick={()=>{const f=nativeFlows.find(f=>f.id===draft.id);if(f){setDraft({...draft,text:f.text,keywords:[]});setKeywords('');}}}>Restaurar texto original</Button></div>
    </div>:<div className="grid gap-3 md:grid-cols-2">{nativeFlows.map(f=><article key={f.id} className="rounded-xl border bg-wa-surface p-4">
      <div className="flex items-center justify-between gap-2"><h3 className="font-medium">{f.name}</h3><span className="text-xs text-muted-foreground">{!enabled?'Robô desligado':f.window==='stock'?(stock?'Em uso':'Configurado'):stock?'Aguardando reabertura':'Configurado'}</span></div>
      <p className="mt-1 text-xs text-muted-foreground">{f.when}</p><p className="mt-3 text-xs font-medium text-muted-foreground">Mensagem atual</p><p className="my-3 whitespace-pre-wrap text-sm">{robotMessageTemplate(messages[f.id]?.text??f.text)}</p>
      {messages[f.id]?.media&&<p className="mb-2 text-xs text-muted-foreground">Arquivo atual: {messages[f.id]?.media?.kind==='image'?'Foto':messages[f.id]?.media?.kind==='audio'?'Áudio':'Vídeo'}</p>}
      {!!messages[f.id]?.keywords.length&&<p className="mb-2 text-xs text-muted-foreground">Palavras-chave: {messages[f.id]?.keywords.join(', ')}</p>}
      <Button variant="outline" size="sm" aria-label={`Editar ${f.name}`} onClick={()=>{setDraft({id:f.id,text:robotMessageTemplate(messages[f.id]?.text??f.text),keywords:messages[f.id]?.keywords??[],media:messages[f.id]?.media??null});setMediaUrl('');if(messages[f.id]?.media?.path)void preview(messages[f.id]!.media!.path);setKeywords((messages[f.id]?.keywords??[]).join('\n'));}}>{f.window==='stock'?'Editar mensagem e arquivo':'Editar mensagem'}</Button>
    </article>)}</div>}
    <details className="rounded-xl border p-4"><summary className="cursor-pointer text-sm font-medium">Retorno no próximo expediente · aviso de serviço</summary><p className="mt-3 whitespace-pre-wrap text-sm">{robotMessageTemplate(SERVICE_RETURN_MESSAGE)}</p><p className="mt-2 text-xs text-muted-foreground">Texto de serviço preservado, sem ofertas, enviado uma vez dentro de 24 horas. Confirmação, Pix e coleta de dados continuam vinculados ao pedido e às regras atuais.</p></details>
  </div>;
}