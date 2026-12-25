import { describe,it,expect } from 'vitest';
import { nativeFlows,nativeText,nativeKeyword,nativeKeywordReply,nativeMessageSchema,stockRobotMessage } from '@/lib/whatsapp-native-flows';
import { businessSchema } from '@/lib/whatsapp-business';
describe('Mensagens nativas editáveis',()=>{
  it('preserva textos originais sem configuração',()=>{for(const f of nativeFlows)expect(nativeText({},f.text)).toBe(f.text);});
  it('usa o novo texto sem modificar mensagens de pedido',()=>{const f=nativeFlows[0];const settings={'lunch-opening':{text:'Novo texto',keywords:[]}};expect(nativeText(settings,f.text)).toBe('Novo texto');expect(nativeText(settings,'Pedido #2: R$ 39,80')).toBe('Pedido #2: R$ 39,80');});
  it('reconhece palavra inteira sem acentos ou maiúsculas',()=>{const m={location:{text:'Endereço',keywords:['Localização']}};expect(nativeKeyword(m,'location',' LOCALIZACAO ')).toBe(true);expect(nativeKeyword(m,'location','quero localizacao')).toBe(false);});
  it('não antecipa abertura noturna',()=>{const m={'night-opening':{text:'Boa noite editada',keywords:['menu']}};expect(nativeKeywordReply(m,'menu','lunch',new Date('2026-12-15T12:00:00Z'))).toBeNull();expect(nativeKeywordReply(m,'menu','night',new Date('2026-12-15T20:00:00Z'))).toBeNull();expect(nativeKeywordReply(m,'menu','night',new Date('2026-12-15T21:00:00Z'))).toBe('Boa noite editada');});
  it('lembretes não são disparados por palavras-chave',()=>expect(nativeKeywordReply({'lunch-reminder':{text:'Lembrete',keywords:['voltar']}},'voltar','lunch')).toBeNull());
  it('preserva configurações legadas e valida limites',()=>{expect(businessSchema.parse({}).robotMessages).toEqual({});expect(nativeMessageSchema.safeParse({id:'pix',text:'x',keywords:[]}).success).toBe(false);expect(nativeMessageSchema.safeParse({id:'location',text:' ',keywords:[]}).success).toBe(false);expect(nativeMessageSchema.safeParse({id:'location',text:'x',keywords:Array(21).fill('a')}).success).toBe(false);});
});
describe('Avisos de estoque com arquivo',()=>{
 const media={kind:'video' as const,path:'flows/abc-123.mp4'};
 it.each(['image','audio','video'] as const)('permite %s no aviso',kind=>expect(nativeMessageSchema.safeParse({id:'stock',text:'Encerramos por hoje',keywords:[],media:{kind,path:'flows/abc-123.mp4'}}).success).toBe(true));
 it('não permite arquivo na abertura nem caminho externo',()=>{expect(nativeMessageSchema.safeParse({id:'lunch-opening',text:'Olá',keywords:[],media}).success).toBe(false);expect(nativeMessageSchema.safeParse({id:'stock',text:'Olá',keywords:[],media:{...media,path:'https://example.com/a.mp4'}}).success).toBe(false);});
 it('usa texto e arquivo de descanso na sexta e sábado antes das 16h',()=>{const messages={stock:{text:'Normal',keywords:[],media},'stock-sabbath':{text:'Descanso',keywords:[],media:{kind:'audio' as const,path:'flows/abc.mp3'}}};expect(stockRobotMessage(messages,new Date('2026-12-25T13:00:00Z')).text).toBe('Descanso');expect(stockRobotMessage(messages,new Date('2026-12-26T18:59:00Z')).media?.kind).toBe('audio');expect(stockRobotMessage(messages,new Date('2026-12-26T19:00:00Z'))).toEqual({text:'Normal',media});});
 it('mantém anexos ao ler configurações e permite removê-los',()=>{expect(businessSchema.parse({robotMessages:{stock:{text:'Encerrado',keywords:[],media}}}).robotMessages['stock']?.media).toEqual(media);expect(nativeMessageSchema.parse({id:'stock',text:'Encerrado',keywords:[],media:null}).media).toBeNull();});
});
