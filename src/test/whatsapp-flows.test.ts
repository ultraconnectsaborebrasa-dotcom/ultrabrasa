import { describe,it,expect } from 'vitest';
import { flowSchema,flowMaySend,nextFlowDue,flowKeywordMatches } from '@/lib/whatsapp-flows';
const step={kind:'text' as const,text:'Olá!',path:'',delay:30,typing:3};
describe('Fluxos do WhatsApp',()=>{
  it('palavra-chave corresponde ao texto inteiro sem diferenciar maiúsculas',()=>{expect(flowKeywordMatches('cardapio',' CARDAPIO ')).toBe(true);expect(flowKeywordMatches('cardapio','quero cardapio')).toBe(false);expect(flowKeywordMatches('','')).toBe(false);});
  it('aceita etapas com espera e digitação',()=>expect(flowSchema.parse({name:'Atendimento',enabled:false,steps:[step]}).steps[0]).toEqual(step));
  it('recusa texto vazio',()=>expect(flowSchema.safeParse({name:'Teste',enabled:true,steps:[{...step,text:''}]}).success).toBe(false));
  it('recusa mídia sem arquivo privado',()=>expect(flowSchema.safeParse({name:'Teste',enabled:true,steps:[{...step,kind:'image',path:'https://example.com/photo.png'}]}).success).toBe(false));
  it('aceita os três tipos de mídia',()=>{for(const [kind,ext] of [['image','png'],['audio','mp3'],['video','mp4']])expect(flowSchema.safeParse({name:'Teste',enabled:false,steps:[{...step,kind,path:`flows/12345678-1234-1234-1234-123456789abc.${ext}`}]}).success).toBe(true);});
  it('limita digitação a 20 segundos',()=>expect(flowSchema.safeParse({name:'Teste',enabled:true,steps:[{...step,typing:21}]}).success).toBe(false));
  it('limita espera a uma hora',()=>expect(flowSchema.safeParse({name:'Teste',enabled:true,steps:[{...step,delay:3601}]}).success).toBe(false));
  it('calcula a espera antes da próxima etapa',()=>expect(nextFlowDue(step,Date.parse('2026-12-15T12:00:00Z'))).toBe('2026-12-15T12:00:30.000Z'));
  it('permite envio somente ao responsável dentro de 24h',()=>expect(flowMaySend({last_inbound_at:'2026-12-15T12:00:00Z',assigned_to:'a'},'a',Date.parse('2026-12-15T13:00:00Z'))).toBe(true));
  it('interrompe depois de transferência',()=>expect(flowMaySend({last_inbound_at:'2026-12-15T12:00:00Z',assigned_to:'b'},'a',Date.parse('2026-12-15T13:00:00Z'))).toBe(false));
  it('bloqueia no limite exato de 24h',()=>expect(flowMaySend({last_inbound_at:'2026-12-14T13:00:00Z',assigned_to:'a'},'a',Date.parse('2026-12-15T13:00:00Z'))).toBe(false));
});
