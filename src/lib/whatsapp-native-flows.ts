import { z } from 'zod';
import { robotMediaSchema } from './whatsapp-flows';
import { FIRST_CONTACT_MESSAGE, FIRST_CONTACT_REMINDER_MESSAGE, NIGHT_MENU_MESSAGE, NIGHT_REMINDER_MESSAGE, NIGHT_MESSAGE, NIGHT_SERVING_MENU_MESSAGE, AFTERNOON_MESSAGES, AFTERNOON_REMINDER_MESSAGE, LUNCH_CLOSED_MESSAGE, CLOSING_MESSAGE, STORE_LOCATION_MESSAGE, DELIVERY_TIME_MESSAGE } from './whatsapp-rulebot';
import { STOCK_EXHAUSTED_MESSAGE, SABBATH_STOCK_EXHAUSTED_MESSAGE, stockExhaustedMessage } from './whatsapp-stock-exhausted';

export const nativeFlows = [
  {id:'lunch-opening',name:'Abertura do almoço',text:FIRST_CONTACT_MESSAGE,window:'lunch',when:'Primeiro contato no almoço'},
  {id:'lunch-reminder',name:'Lembrete do almoço',text:FIRST_CONTACT_REMINDER_MESSAGE,window:'reminder',when:'Após 3 minutos sem resposta'},
  {id:'night-opening',name:'Abertura da noite',text:NIGHT_MENU_MESSAGE,window:'night',when:'Noite, a partir das 18h'},
  {id:'night-reminder',name:'Lembrete da noite',text:NIGHT_REMINDER_MESSAGE,window:'reminder',when:'Após 5 minutos sem resposta'},
  {id:'night-preparation',name:'Preparação da noite',text:NIGHT_MESSAGE,window:'night',when:'Das 16h às 18h'},
  {id:'night-menu',name:'Cardápio da noite',text:NIGHT_SERVING_MENU_MESSAGE,window:'night',when:'Perguntas sobre atendimento noturno'},
  {id:'afternoon-opening',name:'Abertura da tarde',text:AFTERNOON_MESSAGES[0],window:'afterLunch',when:'Entre almoço e noite'},
  {id:'afternoon-menu',name:'Cardápio da tarde',text:AFTERNOON_MESSAGES[1],window:'afterLunch',when:'Segundo aviso da tarde'},
  {id:'afternoon-reminder',name:'Lembrete da tarde',text:AFTERNOON_REMINDER_MESSAGE,window:'reminder',when:'Após 5 minutos sem resposta'},
  {id:'lunch-closed',name:'Marmitas encerradas',text:LUNCH_CLOSED_MESSAGE,window:'night',when:'Perguntas sobre marmitas após o almoço'},
  {id:'closing',name:'Atendimento encerrado',text:CLOSING_MESSAGE,window:'closed',when:'Fora do expediente'},
  {id:'stock',name:'Estoque encerrado',text:STOCK_EXHAUSTED_MESSAGE,window:'stock',when:'Encerramento manual ou temporário'},
  {id:'stock-sabbath',name:'Estoque encerrado · descanso',text:SABBATH_STOCK_EXHAUSTED_MESSAGE,window:'stock',when:'Sexta-feira e sábado antes das 16h'},
  {id:'location',name:'Endereço da loja',text:STORE_LOCATION_MESSAGE,window:'open',when:'Perguntas de localização; mantém o envio do mapa'},
  {id:'delivery-time',name:'Prazo de entrega',text:DELIVERY_TIME_MESSAGE,window:'open',when:'Perguntas sobre prazo durante atendimento'},
] as const;
export { robotMediaSchema } from './whatsapp-flows';
export const nativeMessageSchema=z.object({id:z.string().refine(id=>nativeFlows.some(f=>f.id===id)),text:z.string().trim().min(1).max(4000),keywords:z.array(z.string().trim().min(1).max(100)).max(20),media:robotMediaSchema.nullable().optional()}).refine(m=>!m.media||m.id==='stock'||m.id==='stock-sabbath');
export type NativeMessage=z.infer<typeof nativeMessageSchema>;
export type RobotMessages=Record<string,{text:string;keywords:string[];media?:z.infer<typeof robotMediaSchema>|null|undefined}>;
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export function nativeKeyword(messages:RobotMessages,id:string,text:string) {
  return (messages[id]?.keywords??[]).some(k=>normalize(k)===normalize(text));
}
export function nativeText(messages:RobotMessages,text:string) {
  const flow=nativeFlows.find(f=>f.text===text);
  return flow?messages[flow.id]?.text??text:text;
}
export function nativeKeywordReply(messages:RobotMessages,text:string,window:string,now=new Date()) {
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',hourCycle:'h23'}).format(now));
  const flow=nativeFlows.find(f=>f.window===window&&nativeKeyword(messages,f.id,text)&&!(f.id==='night-opening'&&hour<18)&&!(f.id==='night-preparation'&&hour>=18));
  return flow?nativeText(messages,flow.text):null;
}
export function stockRobotMessage(messages:RobotMessages,now=new Date()) {
  const id=stockExhaustedMessage(now)===SABBATH_STOCK_EXHAUSTED_MESSAGE?'stock-sabbath':'stock';
  const original=id==='stock'?STOCK_EXHAUSTED_MESSAGE:SABBATH_STOCK_EXHAUSTED_MESSAGE;
  return {text:messages[id]?.text??original,media:messages[id]?.media??null};
}
