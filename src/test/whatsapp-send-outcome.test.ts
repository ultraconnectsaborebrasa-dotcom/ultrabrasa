import {describe,it,expect} from 'vitest';
import {whatsappSendOutcome,whatsappGatewayUnavailable} from '@/lib/whatsapp-send-outcome';
describe('Resultado do envio WhatsApp',()=>{
  it.each([408,425,429,499,500,502,503,504])('mantém HTTP %s ambíguo',code=>{
    expect(whatsappSendOutcome(new Error(`WhatsApp [${code}]: proxy`))).toBe('unknown');
    expect(whatsappGatewayUnavailable(new Error(`WhatsApp [${code}]: proxy`))).toBe(true);
  });
  it.each([400,401,403,404,422])('classifica recusa HTTP %s',code=>{
    expect(whatsappSendOutcome(new Error(`WhatsApp [${code}]: recusa`))).toBe('failed');
    expect(whatsappGatewayUnavailable(new Error(`WhatsApp [${code}]: recusa`))).toBe(false);
  });
  it('nunca infere falha de entrega a partir de uma falha após aceite',()=>{
    expect(whatsappSendOutcome(new Error('WhatsApp [400]: recusa'),true)).toBe('unknown');
    expect(whatsappSendOutcome(new Error('TimeoutError'))).toBe('unknown');
    expect(whatsappSendOutcome(new Error('Cannot parse response'))).toBe('unknown');
  });
});
