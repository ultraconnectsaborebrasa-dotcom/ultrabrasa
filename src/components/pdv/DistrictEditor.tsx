import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { DEFAULT_DISTRICTS, moveNeighborhood, neighborhoodKey, validateDistricts, type DeliveryDistrict } from '@/lib/eunapolis-delivery';
import { useDistrictCatalog, useSaveDistricts } from '@/lib/delivery-district-cloud';
export function DistrictEditor({onClose}:{onClose:()=>void}){
 const config=useDistrictCatalog();
 const save=useSaveDistricts();
 const [revision,setRevision]=useState(config.revision);
 const [draft,setDraft]=useState<DeliveryDistrict[]>(()=>structuredClone(config.districts));
 const [name,setName]=useState('');
 const [target,setTarget]=useState('distrito-1');
 const [busy,setBusy]=useState(false);
 function change(id:string,patch:Partial<DeliveryDistrict>){setDraft(prev=>prev.map(z=>z.id===id?{...z,...patch}:z));}
 function move(n:string,id:string){try{setDraft(moveNeighborhood(draft,n,id));}catch(e){toast.error(String(e));}}
 function add(){
  if(draft.some(z=>z.neighborhoods.some(n=>neighborhoodKey(n)===neighborhoodKey(name)))){toast.error('Esse bairro já existe. Use a opção de mover.');return;}
  move(name,target);setName('');
 }
 async function submit(){setBusy(true);try{await save(validateDistricts(draft),revision);toast.success('Distritos salvos na nuvem.');onClose();}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível salvar');}finally{setBusy(false);}}
 return <div role="dialog" aria-modal="true" aria-label="Bairros e zonas" className="fixed inset-0 z-50 overflow-y-auto bg-background/95 p-4">
 <div className="mx-auto max-w-4xl space-y-4 rounded-xl border bg-card p-4">
 <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-bold">Bairros e zonas</h2><Button variant="outline" onClick={onClose}>Fechar</Button></div>
 {!config.revision&&<p role="alert" className="text-warning">Configuração na nuvem indisponível. O padrão local permanece ativo.</p>}
 {revision!==config.revision&&<Button variant="outline" onClick={()=>{setDraft(structuredClone(config.districts));setRevision(config.revision);}}>Recarregar versão da nuvem</Button>}
 <div className="flex flex-wrap gap-2"><input aria-label="Novo bairro" className="field flex-1" value={name} onChange={e=>setName(e.target.value)} placeholder="Novo bairro"/><select aria-label="Distrito do novo bairro" className="field w-auto" value={target} onChange={e=>setTarget(e.target.value)}>{draft.map(z=><option key={z.id} value={z.id}>{z.name}</option>)}</select><Button disabled={!name.trim()} onClick={add}>Adicionar</Button></div>
 <div className="grid gap-3 md:grid-cols-2">{draft.map(z=><section key={z.id} className="space-y-2 rounded-lg border p-3"><div className="flex gap-2"><input aria-label={'Nome '+z.id} className="field flex-1" value={z.name} onChange={e=>change(z.id,{name:e.target.value})}/><input aria-label={'Cor '+z.id} type="color" value={z.color} onChange={e=>change(z.id,{color:e.target.value})}/></div>
 <ul className="space-y-1">{z.neighborhoods.map(n=><li key={n} className="flex flex-wrap items-center gap-1 border-b py-1 text-sm"><span className="flex-1">{n}</span><select aria-label={'Mover '+n} className="field h-8 w-auto text-xs" value={z.id} onChange={e=>move(n,e.target.value)}>{draft.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}<option value="unassigned">Sem distrito</option></select><Button size="sm" variant="ghost" aria-label={'Remover '+n} onClick={()=>move(n,'unassigned')}>Remover</Button></li>)}</ul></section>)}</div>
 <p className="text-xs text-muted-foreground">Sem distrito: bairros removidos e desconhecidos continuam disponíveis para designação. Os contornos são referências visuais e não alteram o endereço.</p>
 <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={()=>setDraft(structuredClone(DEFAULT_DISTRICTS))}>Restaurar padrão</Button><Button disabled={busy||!revision||revision!==config.revision} onClick={()=>void submit()}>{busy?'Salvando…':'Salvar distritos'}</Button></div></div></div>;
}
