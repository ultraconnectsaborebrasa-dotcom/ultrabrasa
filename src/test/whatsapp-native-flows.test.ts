import { describe,it,expect } from 'vitest';
import { nativeFlows,nativeText,nativeKeyword,nativeKeywordReply,nativeMessageSchema } from '@/lib/whatsapp-native-flows';
import { businessSchema } from '@/lib/whatsapp-business';
describe('Mensagens nativas editáveis',()=>{
  it('preserva textos originais sem configuração',()=>{for(const f of nativeFlows)expect(nativeText({},f.text)).toBe(f.text);});
  it('usa o novo texto sem modificar mensagens de pedido',()=>{const f=nativeFlows[0];const settings={'lunch-opening':{text:'Novo texto',keywords:[]}};expect(nativeText(settings,f.text)).toBe('Novo texto');expect(nativeText(settings,'Pedido #2: R$ 39,80')).toBe('Pedido #2: R$ 39,80');});
  it('reconhece palavra inteira sem acentos ou maiúsculas',()=>{const m={location:{text:'Endereço',keywords:['Localização']}};expect(nativeKeyword(m,'location',' LOCALIZACAO ')).toBe(true);expect(nativeKeyword(m,'location','quero localizacao')).toBe(false);});
  it('não antecipa abertura noturna',()=>{const m={'night-opening':{text:'Boa noite editada',keywords:['menu']}};expect(nativeKeywordReply(m,'menu','lunch',new Date('2026-12-15T12:00:00Z'))).toBeNull();expect(nativeKeywordReply(m,'menu','night',new Date('2026-12-15T20:00:00Z'))).toBeNull();expect(nativeKeywordReply(m,'menu','night',new Date('2026-12-15T21:00:00Z'))).toBe('Boa noite editada');});
  it('lembretes não são disparados por palavras-chave',()=>expect(nativeKeywordReply({'lunch-reminder':{text:'Lembrete',keywords:['voltar']}},'voltar','lunch')).toBeNull());
  it('preserva configurações legadas e valida limites',()=>{expect(businessSchema.parse({}).robotMessages).toEqual({});expect(nativeMessageSchema.safeParse({id:'pix',text:'x',keywords:[]}).success).toBe(false);expect(nativeMessageSchema.safeParse({id:'location',text:' ',keywords:[]}).success).toBe(false);expect(nativeMessageSchema.safeParse({id:'location',text:'x',keywords:Array(21).fill('a')}).success).toBe(false);});
});