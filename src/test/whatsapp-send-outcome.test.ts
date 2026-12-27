import {describe,it,expect} from 'vitest';
import {whatsappSendOutcome} from '@/lib/whatsapp-send-outcome';
describe('Resultado do envio WhatsApp',()=>{
  it.each([408,425,429,499,500,502,503,504])('mantém HTTP %s ambíguo',code=>{
    expect(whatsappSendOutcome(new Error(`WhatsApp [${code}]: proxy`))).toBe('unknown');
  });
  it.each([400,401,403,404,422])('classifica recusa HTTP %s',code=>{
    expect(whatsappSendOutcome(new Error(`WhatsApp [${code}]: recusa`))).toBe('failed');
  });
  it('nunca infere falha de entrega a partir de uma falha após aceite',()=>{
    expect(whatsappSendOutcome(new Error('WhatsApp [400]: recusa'),true)).toBe('unknown');
    expect(whatsappSendOutcome(new Error('TimeoutError'))).toBe('unknown');
    expect(whatsappSendOutcome(new Error('Cannot parse response'))).toBe('unknown');
  });
});
