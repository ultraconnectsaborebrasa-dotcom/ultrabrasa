import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowDown, Plus, Save, Play, Pause, Workflow, Trash2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { whatsappFlows, saveWhatsAppFlow, startWhatsAppFlow, cancelWhatsAppFlow } from '@/lib/whatsapp-flows.functions';
import { flowSchema, newFlowStep, type Flow, type FlowStep } from '@/lib/whatsapp-flows';
import { confirmAction } from '@/lib/confirm-action';
import { WhatsAppNativeFlows } from './WhatsAppNativeFlows';
const labels={text:'Texto',image:'Imagem',audio:'Áudio',video:'Vídeo'};
const states:Record<string,string>={pending:'Aguardando',sending:'Enviando',completed:'Concluído',cancelled:'Interrompido',unknown:'Conferir envio'};
const field='w-full rounded-lg border bg-background p-2 text-sm';
export function WhatsAppFlows({onBack,phone,builtins}:{onBack:()=>void;phone:string|null;builtins:{enabled:boolean;stock:boolean;temporary:boolean}}) {
  const [draft,setDraft]=useState<Flow|null>(null);
  const [preview,setPreview]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [media,setMedia]=useState<Record<string,string>>({});
  const queryClient=useQueryClient();
  const list=useServerFn(whatsappFlows), save=useServerFn(saveWhatsAppFlow),start=useServerFn(startWhatsAppFlow),cancel=useServerFn(cancelWhatsAppFlow);
  const query=useQuery({queryKey:['whatsapp-flows'],queryFn:()=>list(),staleTime:30000});
  const refresh=()=>queryClient.invalidateQueries({queryKey:['whatsapp-flows']});
  const error=(e:unknown)=>toast.error(e instanceof Error?e.message:'Não foi possível concluir.');
  const saveMutation=useMutation({mutationFn:save,onSuccess:()=>{toast.success('Fluxo salvo.');setDraft(null);void refresh();},onError:error});
  const startMutation=useMutation({mutationFn:start,onSuccess:()=>{toast.success('Fluxo iniciado para esta conversa.');void refresh();},onError:error});
  const cancelMutation=useMutation({mutationFn:cancel,onSuccess:()=>{toast.success('Fluxo interrompido.');void refresh();},onError:error});
  const editStep=(index:number,change:Partial<FlowStep>)=>setDraft(d=>d?{...d,steps:d.steps.map((s,i)=>i===index?{...s,...change}:s)}:d);
  async function upload(file:File,index:number,kind:FlowStep['kind']) {
    const mime:Record<string,string>={'image/jpeg':'jpg','image/png':'png','audio/mpeg':'mp3','audio/ogg':'ogg','audio/mp4':'m4a','video/mp4':'mp4','video/3gpp':'3gp'};
    const ext=mime[file.type];
    if(!ext||!file.type.startsWith(`${kind==='image'?'image':kind}/`)||file.size>(kind==='image'?5:16)*1024*1024){toast.error('Formato inválido ou arquivo muito grande. Imagens até 5 MB; áudio/vídeo até 16 MB.');return;}
    setUploading(true);
    try {
      const path=`flows/${crypto.randomUUID()}.${ext}`;
      const r=await supabase.storage.from('whatsapp-flow-media').upload(path,file,{contentType:file.type});if(r.error)throw r.error;
      editStep(index,{path});
      const signed=await supabase.storage.from('whatsapp-flow-media').createSignedUrl(path,3600);if(signed.error)throw signed.error;
      setMedia(m=>({...m,[path]:signed.data.signedUrl}));
    } catch(e){error(e);}finally{setUploading(false);}
  }
  async function edit(raw:unknown) {
    const parsed=flowSchema.safeParse(raw);if(!parsed.success){toast.error('Fluxo inválido.');return;}
    setDraft(parsed.data);setPreview(false);
    for(const s of parsed.data.steps.filter(s=>s.kind!=='text')) {
      const r=await supabase.storage.from('whatsapp-flow-media').createSignedUrl(s.path,3600);
      if(r.data)setMedia(m=>({...m,[s.path]:r.data.signedUrl}));
    }
  }
  function mediaView(s:FlowStep) {
    const url=media[s.path];if(!url)return <p className="text-xs text-muted-foreground">{s.path?'Arquivo anexado':'Nenhum arquivo anexado'}</p>;
    if(s.kind==='image')return <img src={url} alt="Imagem da etapa" width={320} height={200} loading="lazy" className="max-h-48 w-full rounded-lg object-contain"/>;
    if(s.kind==='audio')return <audio controls preload="none" src={url} className="w-full"/>;
    return <video controls preload="none" src={url} className="max-h-48 w-full rounded-lg"/>;
  }
  return <section className="wa-interface flex h-full min-h-0 flex-col rounded-xl border bg-wa-panel text-foreground">
    <header className="grid grid-cols-2 items-center gap-3 border-b p-4 sm:flex sm:flex-wrap"><Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft/> Conversas</Button><div className="col-span-2 flex min-w-0 items-center gap-3 sm:flex-1"><Workflow className="shrink-0 text-success"/><div className="min-w-0 flex-1"><h1 className="text-lg font-semibold">Fluxos do WhatsApp</h1><p className="text-xs text-muted-foreground">Mensagens organizadas, no seu ritmo.</p></div></div><Button variant="outline" size="sm" onClick={()=>void refresh()}><RefreshCw/> Atualizar fluxos</Button><Button size="sm" onClick={()=>{setDraft({name:'',enabled:false,keyword:'',steps:[newFlowStep()]});setPreview(false);}}><Plus/> Novo fluxo</Button></header>
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
    {!draft?<div className="space-y-6">
      <div><h2 className="mb-3 font-semibold">Atendimento atual</h2><div className="grid gap-3 sm:grid-cols-3">{[
        {name:'Atendimento por horário',active:builtins.enabled&&!builtins.stock,desc:'Saudação, cardápio e montagem do pedido.'},
        {name:'Estoque encerrado',active:builtins.stock,desc:builtins.temporary?'Retorno temporário configurado.':'Encerramento manual.'},
        {name:'Retorno no próximo expediente',active:builtins.enabled,desc:'Uma vez, dentro de 24h, para contatos elegíveis.'},
      ].map(b=><div key={b.name} className="rounded-xl border bg-wa-surface p-4"><span className={b.active?'text-xs text-success':'text-xs text-muted-foreground'}>{b.active?'Habilitado':'Pausado'}</span><h3 className="mt-2 font-medium">{b.name}</h3><p className="mt-1 text-xs text-muted-foreground">{b.desc}</p><p className="mt-2 text-xs text-muted-foreground">Gerenciado pelos controles atuais do robô.</p></div>)}</div></div>
      {query.data&&<WhatsAppNativeFlows messages={query.data.robotMessages} enabled={builtins.enabled} stock={builtins.stock}/> }
      <div><h2 className="mb-3 font-semibold">Seus fluxos</h2>{query.isPending?<p>Carregando fluxos…</p>:query.isError?<p role="alert">Não foi possível carregar. Use Atualizar fluxos.</p>:!query.data?.flows.length?<div className="rounded-xl border border-dashed p-8 text-center"><Workflow className="mx-auto mb-3 text-success"/><p>Crie seu primeiro fluxo</p><p className="mt-1 text-sm text-muted-foreground">Adicione texto, arquivos, espera e digitação por etapa.</p></div>:<div className="grid gap-3 md:grid-cols-2">{query.data.flows.map(f=><article key={f.id} className="rounded-xl border p-4"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{f.name}</h3><span className={f.enabled?'text-xs text-success':'text-xs text-muted-foreground'}>{f.enabled?'Ativo':'Pausado'}</span></div><p className="my-2 text-xs text-muted-foreground">{Array.isArray(f.steps)?f.steps.length:0} etapas · {f.keyword?`Palavra-chave: ${f.keyword} + manual`:"Início manual na conversa"}</p><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={()=>void edit(f)}>Editar fluxo</Button><Button variant="outline" size="sm" disabled={!f.enabled||!phone||startMutation.isPending} onClick={async()=>{if(phone&&await confirmAction(`Iniciar “${f.name}” para ${phone}? Este fluxo enviará mensagens e arquivos a esta pessoa e assumirá o atendimento.`))startMutation.mutate({data:{id:crypto.randomUUID(),flowId:f.id,phone}});}}><Play/> Iniciar nesta conversa</Button></div></article>)}</div>}</div>
      <div className="rounded-xl border bg-wa-surface p-4 text-sm"><strong>Envio individual e seguro</strong><p className="mt-1 text-muted-foreground">Abra uma conversa antes de iniciar manualmente, ou configure uma palavra-chave exata. Os fluxos respeitam o robô, o encerramento, os horários e as 24 horas da última mensagem do cliente. Sem disparos em massa. Ofertas precisam de autorização do cliente.</p><p className="mt-2 text-xs text-muted-foreground">A espera é mínima por etapa. O processamento existente pode acrescentar cerca de um minuto. “Digitando” depende do WhatsApp e não garante exibição no aparelho.</p></div>
      <div><h2 className="mb-3 font-semibold">Últimas execuções</h2><div className="space-y-2">{query.data?.runs.map(r=><div key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"><span className="font-medium">{query.data.flows.find(f=>f.id===r.flow_id)?.name??'Fluxo'}</span><span>{r.phone}</span><span className="text-muted-foreground">{states[r.state]??r.state} · {r.step_index} etapas enviadas</span>{r.error&&<p className="w-full text-xs text-destructive">{r.error}</p>}{r.state==='pending'&&<Button variant="outline" size="sm" disabled={cancelMutation.isPending} onClick={()=>cancelMutation.mutate({data:{id:r.id}})}><Pause/> Interromper</Button>}</div>)}{!query.data?.runs.length&&<p className="text-sm text-muted-foreground">Nenhum fluxo iniciado.</p>}</div></div>
    </div>:<div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-3"><Button variant="ghost" size="sm" onClick={()=>setDraft(null)}>Cancelar edição</Button><Button variant="outline" size="sm" onClick={()=>setPreview(p=>!p)}><Play/> {preview?'Voltar à edição':'Prévia sem envio'}</Button><Button disabled={uploading||saveMutation.isPending} onClick={()=>{const r=flowSchema.safeParse(draft);if(!r.success){toast.error(r.error.issues[0]?.message??'Revise as etapas.');return;}saveMutation.mutate({data:r.data});}}><Save/> Salvar fluxo</Button></div>
      <label className="block text-sm font-medium">Nome do fluxo<input aria-label="Nome do fluxo" className={`${field} mt-1`} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
      <label className="block text-sm font-medium">Palavra-chave (opcional)<input aria-label="Palavra-chave" className={`${field} mt-1`} value={draft.keyword} maxLength={100} onChange={e=>setDraft({...draft,keyword:e.target.value})}/><span className="mt-1 block text-xs text-muted-foreground">Texto exato enviado pelo cliente. Deixe vazio para início somente manual. Não inicia durante atendimento humano.</span></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={e=>setDraft({...draft,enabled:e.target.checked})}/> Fluxo ativo</label>
      <p className="text-xs text-muted-foreground">Áudio OGG com codec Opus, mono, é enviado como mensagem de voz do WhatsApp. MP3 e M4A continuam como arquivo de áudio. O indicador disponível é “digitando”; “gravando áudio” não está disponível no WhatsApp oficial.</p>
      {preview&&<p className="rounded-lg bg-success/10 p-3 text-sm text-success">Prévia da sequência — nenhuma mensagem será enviada.</p>}
      {draft.steps.map((s,i)=><div key={i}><article className="rounded-xl border bg-wa-surface p-4"><div className="mb-3 flex items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-success/10 text-sm font-semibold text-success">{i+1}</span><h2 className="flex-1 font-medium">{labels[s.kind]}</h2>{!preview&&<><Button variant="ghost" size="sm" disabled={i===draft.steps.length-1||uploading} aria-label={`Mover etapa ${i+1} para baixo`} onClick={()=>{const steps=[...draft.steps];const a=steps[i],b=steps[i+1];if(a&&b){steps[i]=b;steps[i+1]=a;setDraft({...draft,steps});}}}><ArrowDown/></Button><Button variant="ghost" size="sm" disabled={draft.steps.length===1||uploading} aria-label={`Remover etapa ${i+1}`} onClick={()=>setDraft({...draft,steps:draft.steps.filter((_,j)=>i!==j)})}><Trash2/></Button></>}</div>
      {preview?<><p className="mb-2 text-xs text-muted-foreground">Espera: {s.delay}s · Digitando: {s.typing}s</p>{s.kind!=='text'&&mediaView(s)}<p className="mt-2 whitespace-pre-wrap text-sm">{s.text}</p></>:<div className="space-y-3">
        <label className="block text-xs">Tipo da etapa<select aria-label={`Tipo da etapa ${i+1}`} className={`${field} mt-1`} value={s.kind} onChange={e=>editStep(i,{kind:e.target.value as FlowStep['kind'],path:''})}>{Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        {s.kind!=='text'&&<div><label className="block text-xs">Arquivo da etapa {i+1}<input aria-label={`Arquivo da etapa ${i+1}`} type="file" className={`${field} mt-1`} disabled={uploading} accept={s.kind==='image'?'image/jpeg,image/png':s.kind==='audio'?'audio/mpeg,audio/ogg,audio/mp4':'video/mp4,video/3gpp'} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f,i,s.kind);}}/></label><div className="mt-2">{mediaView(s)}</div></div>}
        {s.kind!=='audio'&&<label className="block text-xs">{s.kind==='text'?'Mensagem':'Legenda'}<textarea aria-label={`Mensagem da etapa ${i+1}`} className={`${field} mt-1 min-h-24`} value={s.text} maxLength={1000} onChange={e=>editStep(i,{text:e.target.value})}/></label>}
        <div className="grid grid-cols-2 gap-3"><label className="text-xs">Espera antes de enviar (s)<input aria-label={`Espera da etapa ${i+1}`} type="number" min={0} max={3600} className={`${field} mt-1`} value={s.delay} onChange={e=>editStep(i,{delay:Number(e.target.value)})}/></label><label className="text-xs">Digitando antes de enviar (s)<input aria-label={`Digitação da etapa ${i+1}`} type="number" min={0} max={20} className={`${field} mt-1`} value={s.typing} onChange={e=>editStep(i,{typing:Number(e.target.value)})}/></label></div>
      </div>}</article>{i<draft.steps.length-1&&<ArrowDown className="mx-auto my-2 text-muted-foreground"/>}</div>)}
      {!preview&&<Button variant="outline" disabled={draft.steps.length>=20||uploading} onClick={()=>setDraft({...draft,steps:[...draft.steps,newFlowStep()]})}><Plus/> Adicionar etapa</Button>}{uploading&&<p role="status">Enviando arquivo…</p>}
    </div>}
    </div>
  </section>;
}
