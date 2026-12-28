import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {defaultBusiness} from '@/lib/whatsapp-business';
vi.mock('@/lib/whatsapp.server',()=>({gateway:vi.fn(),sendText:vi.fn(),sendTemplateMessage:vi.fn(),sendLocation:vi.fn(),sendTyping:vi.fn(),digits:(s:string)=>s.replace(/\D/g,'')}));
vi.mock('@lovable.dev/ai-gateway',()=>({generateResponse:vi.fn(),GatewayError:class GatewayError extends Error{}}));
vi.mock('@/lib/whatsapp-flows.server',()=>({sendMedia:vi.fn()}));
vi.mock('@/lib/payment-receipts.server',()=>({processReceipt:vi.fn()}));
import {processJobs} from '@/lib/whatsapp-automation.server';
import {sendText,sendTemplateMessage,sendLocation,sendTyping} from '@/lib/whatsapp.server';
import {sendMedia} from '@/lib/whatsapp-flows.server';
import {processReceipt} from '@/lib/payment-receipts.server';
import { orderConfirmedMessage } from '@/lib/whatsapp-confirmation';
import { pixPaymentMessage } from '@/lib/whatsapp-payment';
import { STORE_LOCATION, STORE_LOCATION_MAPS_MESSAGE } from '@/lib/whatsapp-rulebot';
type Db=Parameters<typeof processJobs>[0];
function mockDb({paused=false,enabled=true,windowOpen=true,state='ok',kind='text',recent=[] as {body:string;created_at:string;status:string}[],text='Teste',previous=null as null|{wa_message_id:string;status:string},confirmation=false,pix=false,requestStatus='accepted',receipts=[] as {id:string;order_id:string|null}[],location=false,skipConfirmation=false,pdvStatus=undefined as string|undefined,pixPrompt=true as boolean|null|string,neverContacted=false,pdvPaid=false,stock=false,stockMedia=false,attachment=true,availableJobs=1,jobKey='',latestInbound='wamid.in',lastInboundAge=0,assignedTo=null as string|null,closureInterrupted=false}={}){
 const updates:Record<string,unknown>[]=[];let claims=0;const originalStock=stock;
 const db={from:(table:string)=>{let mode='read';const filters:Record<string,unknown>={};const q={select:()=>q,eq:(field:string,value:unknown)=>{filters[field]=value;return q;},gte:()=>q,in:()=>q,order:()=>q,limit:()=>q,single:async()=>({data:table==='whatsapp_settings'?{business:{...defaultBusiness,stockExhausted:stock,robotMessages:stock?{stock:{text:'Encerrado',keywords:[],media:attachment?{kind:'image',path:'flows/abc.jpg'}:null},'stock-sabbath':{text:'Encerrado',keywords:[],media:attachment?{kind:'image',path:'flows/abc.jpg'}:null}}:{},pixKey:'73982423404'},account_state:state,auto_reply_enabled:enabled}:table==='pdv_state'?{data:{orders:pdvStatus?[{id:'wa-request-1',number:12,status:pdvStatus,customer:'Simone',paymentStatus:pdvPaid?'pago':'',payments:pdvPaid?[{method:'Pix',amount:12}]:[]}]:[]}}:{automation_paused:paused,assigned_to:assignedTo,last_inbound_at:neverContacted?null:windowOpen?new Date(Date.now()-lastInboundAge).toISOString():new Date(Date.now()-25*3600000).toISOString()},error:null}),maybeSingle:async()=>({data:table==='whatsapp_order_requests'?{status:requestStatus,id:'request-1'}:table==='whatsapp_jobs'?null:previous,error:null}),upsert:(data:Record<string,unknown>)=>{updates.push(data);mode='update';return q;},update:(data:Record<string,unknown>)=>{updates.push(data);mode='update';return q;},then:(resolve:(r:unknown)=>unknown)=>Promise.resolve({data:mode==='update'?null:table==='whatsapp_messages'?(filters['direction']==='in'?[{wa_message_id:latestInbound}]:recent):table==='payment_receipts'?receipts.filter(r=>filters['order_id']===undefined||r.order_id===filters['order_id']):[],error:null}).then(resolve)};return q;},rpc:async()=>({data:claims++<availableJobs?[{id:'job-1',phone:'5573999999999',kind,dedup_key:jobKey|| (originalStock?'stock-exhausted:shift:phone'+(stockMedia?':media':''):confirmation?(pdvStatus?'accepted:pdv:wa-request-1':'accepted:wa-request-1'):pix?(pdvStatus?'accepted:pdv:wa-request-1:pix-key':'accepted:wa-request-1:pix-key'):'reply:wamid.in'),payload:{text,stockMedia,closureInterrupted,inboundId:'wamid.in',automatic:!confirmation&&!pix&&kind!=='receipt',...(location?{location:STORE_LOCATION,text:STORE_LOCATION_MAPS_MESSAGE}:{}),...(confirmation||pix?{orderId:'wa-request-1',pixPrompt,skipConfirmation}:{})}}]:[],error:null})};return {db:db as unknown as Db,updates,claimCount:()=>claims,pause:()=>{paused=true;},closeStock:()=>{stock=true;}};
}
describe('WhatsApp guarded job processing',()=>{
 beforeEach(()=>vi.clearAllMocks());
 afterEach(()=>vi.useRealTimers());
 it('substitui prazo bloqueado por aviso de estoque, sem enviar prazo',async()=>{
   vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-28T13:36:00-03:00'));
   const {db,updates}=mockDb({stock:true,jobKey:'delivery-time:wamid.in'});
   await processJobs(db,1);
   expect(sendText).not.toHaveBeenCalled();
   expect(updates.filter(u=>String(u['dedup_key']).startsWith('stock-exhausted:'))).toHaveLength(1);
   expect(updates).toContainEqual(expect.objectContaining({state:'cancelled',processing_error:expect.any(String)}));
 });
 it('reavalia estoque ativado durante digitação',async()=>{
   vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-28T13:43:00-03:00'));
   const {db,updates,closeStock}=mockDb({jobKey:'delivery-time-menu:wamid.in'});
   vi.mocked(sendTyping).mockImplementationOnce(async()=>{closeStock()});
   const pending=processJobs(db,1);await vi.advanceTimersByTimeAsync(5000);await pending;
   expect(sendText).not.toHaveBeenCalled();
   expect(updates.filter(u=>String(u['dedup_key']).startsWith('stock-exhausted:'))).toHaveLength(1);
 });
 it.each([{paused:true},{assignedTo:'staff'},{lastInboundAge:360000},{latestInbound:'wamid.new'}])('não substitui resposta antiga ou humana %j',async options=>{
   const {db,updates}=mockDb({stock:true,jobKey:'delivery-time:wamid.in',...options});
   await processJobs(db,1);
   expect(sendText).not.toHaveBeenCalled();
   expect(updates.some(u=>String(u['dedup_key']).startsWith('stock-exhausted:'))).toBe(false);
 });
 it('não substitui trabalho com envio ambíguo preexistente',async()=>{
   const {db,updates}=mockDb({stock:true,jobKey:'delivery-time:wamid.in',previous:{wa_message_id:'',status:'sending'}});
   await processJobs(db,1);
   expect(sendText).not.toHaveBeenCalled();
   expect(updates.some(u=>String(u['dedup_key']).startsWith('stock-exhausted:'))).toBe(false);
   expect(updates).toContainEqual(expect.objectContaining({state:'unknown'}));
 });
 it('reabertura antes do envio encaminha à equipe, sem retomar mensagem comercial antiga',async()=>{
   const {db,updates}=mockDb({jobKey:'delivery-time:wamid.in',closureInterrupted:true});
   vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-28T13:36:00-03:00'));
   await processJobs(db,1);
   expect(sendText).not.toHaveBeenCalled();
   expect(updates).toContainEqual(expect.objectContaining({attendance_status:'needs_reply'}));
 });
 it('não marca envio como concluído quando o provedor não retorna ID',async()=>{
   vi.useFakeTimers();const {db,updates}=mockDb();
   vi.mocked(sendText).mockResolvedValueOnce(undefined as never);
   const pending=processJobs(db,1);await vi.advanceTimersByTimeAsync(5000);await pending;
   expect(updates).not.toContainEqual(expect.objectContaining({state:'completed'}));
   expect(updates).toContainEqual(expect.objectContaining({state:'unknown'}));
 });
 it('agenda o arquivo só depois do texto enviado',async()=>{vi.useFakeTimers();const{db,updates}=mockDb({stock:true});vi.mocked(sendText).mockResolvedValue('wamid.stock');const run=processJobs(db,1);await vi.advanceTimersByTimeAsync(5000);await run;expect(sendText).toHaveBeenCalledWith(db,'5573999999999','Encerrado',expect.anything());expect(updates.some(u=>u['dedup_key']==='stock-exhausted:shift:phone:media')).toBe(true);expect(sendMedia).not.toHaveBeenCalled();});
 it('envia o arquivo no segundo aviso sem repetir o texto',async()=>{vi.useFakeTimers();const{db}=mockDb({stock:true,stockMedia:true});vi.mocked(sendMedia).mockResolvedValue('wamid.media');const run=processJobs(db,1);await vi.advanceTimersByTimeAsync(5000);await run;expect(sendText).not.toHaveBeenCalled();expect(sendMedia).toHaveBeenCalledWith(db,'5573999999999',{kind:'image',path:'flows/abc.jpg',text:'',delay:0,typing:0},'job-1',null,'auto');});
 it.each([{paused:true},{enabled:false},{windowOpen:false},{attachment:false}])('não envia arquivo com bloqueio %j',async restriction=>{vi.useFakeTimers();const{db}=mockDb({stock:true,stockMedia:true,...restriction});const run=processJobs(db,1);await vi.advanceTimersByTimeAsync(5000);await run;expect(sendMedia).not.toHaveBeenCalled();expect(sendText).not.toHaveBeenCalled();});
 it('processes attachments even when replies are disabled and the account is blocked',async()=>{const {db}=mockDb({enabled:false,state:'blocked',paused:true,kind:'receipt'});await processJobs(db,1);expect(processReceipt).toHaveBeenCalledWith(db,'wamid.in');expect(sendText).not.toHaveBeenCalled();});
 it('does not pause the robot after receipt storage fails',async()=>{const {db,updates}=mockDb({kind:'receipt'});vi.mocked(processReceipt).mockRejectedValueOnce(new Error('Storage unavailable'));await processJobs(db,1);expect(updates.some(u=>u['automation_paused']===true)).toBe(false);expect(updates.some(u=>u['state']==='failed')).toBe(true);});
 it('does not pause the conversation when WhatsApp refuses the account currency',async()=>{const{db,updates}=mockDb();vi.mocked(sendText).mockRejectedValueOnce(new Error('WhatsApp [400]: {"code":131042}'));await processJobs(db,1);expect(updates.some(u=>u['state']==='unknown')).toBe(true);expect(updates.some(u=>u['automation_paused']===true)).toBe(false);});
 it('does not send after a human pauses the conversation',async()=>{const{db,updates}=mockDb({paused:true});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(updates).toContainEqual(expect.objectContaining({state:'cancelled'}));});
 it('does not send automation when globally disabled',async()=>{const{db}=mockDb({enabled:false});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();});
 it('closes free-form text outside the 24 hour window without sending or leaving review pending',async()=>{const{db,updates}=mockDb({windowOpen:false});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(updates.some(u=>u['state']==='cancelled'&&u['processing_error']==='Janela de 24h encerrada; modelo aprovado necessário')).toBe(true);expect(updates.some(u=>u['state']==='unknown')).toBe(false);expect(updates.some(u=>u['automation_paused']===true)).toBe(false);});
 it('does not send when the account is blocked',async()=>{const{db}=mockDb({state:'blocked'});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();});
 it('bounds sends to the requested batch size',async()=>{const{db}=mockDb();vi.mocked(sendText).mockResolvedValue('wamid.test');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);});
 it('does not repeat a response already sent by staff or automation',async()=>{const{db,updates}=mockDb({recent:[{body:'Teste',created_at:new Date().toISOString(),status:'sent'}]});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(updates.some(u=>u['state']==='cancelled')).toBe(true);});
 it('recovers completed sends without sending again after a job replay',async()=>{const{db}=mockDb({previous:{wa_message_id:'wamid.sent',status:'accepted'}});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();});
 it('checks for an operator response again immediately before sending',async()=>{const{db,updates,pause}=mockDb();vi.mocked(sendTyping).mockImplementationOnce(async()=>{pause();});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(updates.some(u=>u['state']==='cancelled')).toBe(true);});
 it('sends exactly once after the order is accepted, using the acceptance job even when intake is paused',async()=>{const{db}=mockDb({confirmation:true,paused:true,text:'Legacy message'});vi.mocked(sendText).mockResolvedValue('wamid.confirmed');await processJobs(db,2);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',orderConfirmedMessage(),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it('confirma pedido do PDV sem solicitação WhatsApp e com pagamento pendente',async()=>{const{db}=mockDb({confirmation:true,pdvStatus:'cozinha',paused:true});vi.mocked(sendText).mockResolvedValue('wamid.pdv');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',orderConfirmedMessage(),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it.each(['22:49','23:29','23:30'])('confirma pedido noturno às %s sem anunciar 11h',async time=>{vi.useFakeTimers();vi.setSystemTime(new Date(`2026-12-27T${time}:00-03:00`));const{db}=mockDb({confirmation:true,pdvStatus:'pronto'});vi.mocked(sendText).mockResolvedValue('wamid.night');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',expect.not.stringContaining('11:00'),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it('usa modelo noturno após 22:10 fora da janela do cliente',async()=>{vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-27T22:49:00-03:00'));const{db}=mockDb({confirmation:true,pdvStatus:'pronto',windowOpen:false});vi.mocked(sendTemplateMessage).mockResolvedValue('wamid.night-template');await processJobs(db,1);expect(sendTemplateMessage).toHaveBeenCalledWith(db,'5573999999999','pedido_confirmado_noite',['#12'],expect.not.stringContaining('11:00'),{orderId:'wa-request-1',replyTo:'job-1'});});
 it('usa somente modelo aprovado quando o cliente do PDV não está na janela de 24h',async()=>{const{db}=mockDb({confirmation:true,pdvStatus:'pronto',windowOpen:false});vi.mocked(sendTemplateMessage).mockResolvedValue('wamid.template-pdv');await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(sendTemplateMessage).toHaveBeenCalledWith(db,'5573999999999',expect.stringMatching(/^pedido_confirmado_/),['#12'],expect.stringContaining('Seu pedido #12 foi confirmado'),{orderId:'wa-request-1',replyTo:'job-1'});});
 it('classifica payload inválido antes do envio sem chamar o provedor',async()=>{const{db,updates}=mockDb({confirmation:true,pdvStatus:'cozinha',pixPrompt:'invalid'});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(sendTemplateMessage).not.toHaveBeenCalled();expect(updates.some(u=>u['state']==='failed'&&String(u['processing_error']).startsWith('Validação interna antes do envio'))).toBe(true);});
 it('não envia novamente quando o identificador anterior tem status de falha',async()=>{const{db,updates}=mockDb({previous:{wa_message_id:'wamid.failed',status:'failed'}});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(updates.some(u=>u['state']==='completed')).toBe(false);});
 it('não consome o próximo trabalho quando o gateway responde 503',async()=>{const{db,updates,claimCount}=mockDb({availableJobs:2});vi.mocked(sendText).mockRejectedValueOnce(new Error('WhatsApp [503]: indisponível'));await processJobs(db,2);expect(sendText).toHaveBeenCalledTimes(1);expect(claimCount()).toBe(1);expect(updates.some(u=>u['state']==='unknown')).toBe(true);});
 it('para de assumir trabalhos ao atingir o orçamento do lote, sem interromper o envio em andamento',async()=>{vi.useFakeTimers();const{db,updates,claimCount}=mockDb({availableJobs:2});vi.mocked(sendText).mockResolvedValue('wamid.ok');const processing=processJobs(db,2,1000);await vi.advanceTimersByTimeAsync(5000);await processing;expect(sendText).toHaveBeenCalledTimes(1);expect(claimCount()).toBe(1);expect(updates.some(u=>u['state']==='completed')).toBe(true);});
 it('não usa modelo novamente se envio anterior já tem aceite mesmo fora da janela',async()=>{const{db,updates}=mockDb({confirmation:true,pdvStatus:'pronto',windowOpen:false,previous:{wa_message_id:'wamid.confirmed',status:'accepted'}});await processJobs(db,1);expect(sendTemplateMessage).not.toHaveBeenCalled();expect(updates).toContainEqual(expect.objectContaining({state:'completed',provider_id:'wamid.confirmed',lease_until:null}));});
 it('não usa modelo novamente se reserva anterior é ambígua',async()=>{const{db,updates}=mockDb({confirmation:true,pdvStatus:'pronto',windowOpen:false,previous:{wa_message_id:'',status:'sending'}});await processJobs(db,1);expect(sendTemplateMessage).not.toHaveBeenCalled();expect(updates).toContainEqual(expect.objectContaining({state:'unknown'}));});
 it('mantém HTTP 503 desconhecido sem repetir dentro do lote',async()=>{const{db,updates}=mockDb();vi.mocked(sendText).mockRejectedValueOnce(new Error('WhatsApp [503]: envoy overloaded'));await processJobs(db,2);expect(sendText).toHaveBeenCalledTimes(1);expect(updates.some(u=>u['state']==='unknown')).toBe(true);});
 it('confirma PDV com indicador Pix vazio sem tratar como cobrança',async()=>{const{db,updates}=mockDb({confirmation:true,pdvStatus:'cozinha',pixPrompt:null});vi.mocked(sendText).mockResolvedValue('wamid.pdv-null');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(updates.some(u=>u['state']==='completed')).toBe(true);expect(updates.some(u=>u['state']==='unknown')).toBe(false);});
 it('envia modelo do PDV para cliente que nunca mandou mensagem com Pix vazio',async()=>{const{db,updates}=mockDb({confirmation:true,pdvStatus:'pronto',pixPrompt:null,neverContacted:true});vi.mocked(sendTemplateMessage).mockResolvedValue('wamid.pdv-first');await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(sendTemplateMessage).toHaveBeenCalledTimes(1);expect(sendTemplateMessage).toHaveBeenCalledWith(db,'5573999999999',expect.stringMatching(/^pedido_confirmado_/),['#12'],expect.stringContaining('Seu pedido #12 foi confirmado'),{orderId:'wa-request-1',replyTo:'job-1'});expect(updates.some(u=>u['state']==='completed')).toBe(true);});
 it.each(['aberta','cancelado'])('não envia confirmação do PDV em %s',async pdvStatus=>{const{db}=mockDb({confirmation:true,pdvStatus});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();});
 it('envia a chave Pix de um pedido do PDV ainda não pago',async()=>{const{db}=mockDb({pix:true,pdvStatus:'cozinha',paused:true});vi.mocked(sendText).mockResolvedValue('wamid.pdv-pix');await processJobs(db,1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',pixPaymentMessage('73982423404'),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it('usa o modelo Pix do PDV quando o cliente está fora da janela de 24h',async()=>{const{db}=mockDb({pix:true,pdvStatus:'pronto',windowOpen:false,neverContacted:true});vi.mocked(sendTemplateMessage).mockResolvedValue('wamid.pdv-pix-template');await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(sendTemplateMessage).toHaveBeenCalledWith(db,'5573999999999','pagamento_pix_pedido',['#12','73982423404'],pixPaymentMessage('73982423404'),{orderId:'wa-request-1',replyTo:'job-1'});});
 it('não cobra Pix de uma comanda do PDV que já foi paga',async()=>{const{db,updates}=mockDb({pix:true,pdvStatus:'cozinha',pdvPaid:true});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(updates.some(u=>u['state']==='cancelled')).toBe(true);});
 it('sends the agreed Pix message after confirmation even when intake is paused',async()=>{const{db}=mockDb({pix:true,paused:true,text:'Legacy Pix message'});vi.mocked(sendText).mockResolvedValue('wamid.pix');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',pixPaymentMessage('73982423404'),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it('sends confirmation for a public catalog order, including a job marked by the previous rule',async()=>{const{db}=mockDb({confirmation:true,skipConfirmation:true});vi.mocked(sendText).mockResolvedValue('wamid.catalog-confirmed');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',orderConfirmedMessage(),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it('sends the Pix key separately after accepting a public catalog order',async()=>{const{db}=mockDb({pix:true,paused:true,skipConfirmation:true});vi.mocked(sendText).mockResolvedValue('wamid.catalog-pix');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',pixPaymentMessage('73982423404'),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it('ignores old unlinked receipts from the same phone when sending a new Pix key',async()=>{const{db}=mockDb({pix:true,paused:true,receipts:[{id:'old-receipt',order_id:null}]});vi.mocked(sendText).mockResolvedValue('wamid.pix-new');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',pixPaymentMessage('73982423404'),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it('sends the Pix key even when the receipt arrived before acceptance',async()=>{const{db}=mockDb({pix:true,paused:true,receipts:[{id:'current-receipt',order_id:'wa-request-1'}]});vi.mocked(sendText).mockResolvedValue('wamid.pix-after-receipt');await processJobs(db,1);expect(sendText).toHaveBeenCalledTimes(1);expect(sendText).toHaveBeenCalledWith(db,'5573999999999',pixPaymentMessage('73982423404'),{source:'pdv',replyTo:'job-1',orderId:'wa-request-1'});});
 it.each(['awaiting_acceptance','rejected','cancelled'])('does not announce confirmation for %s orders',async requestStatus=>{const{db,updates}=mockDb({confirmation:true,requestStatus});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();expect(updates.some(u=>u['state']==='cancelled')).toBe(true);});
 it('does not repeat the confirmation if its accepted send was already persisted',async()=>{const{db}=mockDb({confirmation:true,previous:{wa_message_id:'wamid.confirmed',status:'accepted'}});await processJobs(db,1);expect(sendText).not.toHaveBeenCalled();});
 it('sends the store pin through the native location message instead of a text-only response',async()=>{
  vi.useFakeTimers();
  const{db}=mockDb({location:true});vi.mocked(sendLocation).mockResolvedValue('wamid.location');
  const processing=processJobs(db,1);await vi.advanceTimersByTimeAsync(4000);await processing;
  expect(sendLocation).toHaveBeenCalledWith(db,'5573999999999',STORE_LOCATION,{fallbackText:STORE_LOCATION_MAPS_MESSAGE,source:'auto',replyTo:'job-1'});
  expect(sendText).not.toHaveBeenCalled();
 });
});
import { brazilPhoneAlias } from '@/lib/whatsapp-automation.server';
describe('telefone do pedido do cardápio', () => {
  it('liga o celular com 9 à conversa do WhatsApp sem o 9', () => {
    expect(brazilPhoneAlias('5573981654592')).toBe('557381654592');
    expect(brazilPhoneAlias('557381654592')).toBe('5573981654592');
  });
});

