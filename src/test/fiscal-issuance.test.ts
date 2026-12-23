import { describe, expect, it } from 'vitest';
import { buildFiscalPayload, buildFiscalTestPayload, fiscalOrderSchema, fiscalReadiness, parseFiscalEmission, parseFiscalConsultation, validFiscalDocument } from '@/lib/fiscal-issuance';
import type { FiscalProfile } from '@/lib/fiscal';
const profile: FiscalProfile = { product_id: 'p1', product_name: 'Marmita', supply_type: 'own', ncm: '21069090', cest: null, cfop: '5101', csosn: '102', origin: '0', status: 'validated', notes: 'Conferido em cenário fictício', pis_cst: '07', cofins_cst: '07' };
const order = () => fiscalOrderSchema.parse({ id: 'test-order', number: 1, type: 'Balcão', status: 'pronto', paymentStatus: 'pago', items: [{ productId: 'p1', name: 'Marmita', qty: 1, price: 19.9 }], payments: [{ method: 'Pix', amount: 19.9 }], invoice: { requested: true } });
const authorized = { ReturnNF: { Ok: true, CodTipoAmbiente: 2, CodStatusRespostaSefaz: 100, Numero: 12, ChaveNF: '2'.repeat(44), NumeroProtocolo: '123' }, Base64Xml: 'eG1s' };
describe('NFC-e em homologação', () => {
  it('sempre envia modelo 65 e ambiente 2 sem usar o número comercial como número fiscal', () => {
    const payload = buildFiscalTestPayload(order(), [profile]);
    expect(payload.TipoAmbiente).toBe(2); expect(payload.ModeloDocumento).toBe(65);
    expect(payload.IdentificadorInterno).toBe('ultrabrasa-homolog-test-order'); expect(payload).not.toHaveProperty('Numero');
    expect(payload.Produtos[0]?.Imposto.ICMS.CodSituacaoTributaria).toBe('102');
  });
  it('bloqueia cadastro provisório mesmo com todos os códigos', () => { expect(() => buildFiscalTestPayload(order(), [{ ...profile, status: 'provisional' }])).toThrow('não validado'); });
  it('bloqueia produto sem cadastro', () => { expect(fiscalReadiness(order(), [])).toContain('Marmita: cadastro não validado pelo contador.'); });
  it('não presume PIS e COFINS nem substituição tributária', () => {
    expect(fiscalReadiness(order(), [{ ...profile, pis_cst: null }]).join()).toContain('configuração adicional');
    expect(fiscalReadiness(order(), [{ ...profile, csosn: '500' }]).join()).toContain('CSOSN 500 exige');
  });
  it.each([{ paymentStatus: 'pendente' }, { balanceDue: 1 }, { refundDue: 1 }, { status: 'cancelado' }])('bloqueia comanda ainda não regularizada %j', change => { expect(fiscalReadiness({ ...order(), ...change }, [profile]).join()).toContain('Conclua o recebimento'); });
  it('não reemite pedido marcado como já emitido', () => { expect(fiscalReadiness({ ...order(), invoice: { issued: true } }, [profile]).join()).toContain('já emitido'); });
  it('mantém duas formas e total exato, desconto, frete e adicional rateados em centavos', () => {
    const o = order(); o.items = [{ productId: 'p1', name: 'Marmita', qty: 3, price: 19.9 }, { productId: 'p1', name: 'Marmita', qty: 1, price: 19.9 }];
    o.type = 'Delivery'; o.invoice = { requested: true, document: '52998224725' }; o.delivery = { address: { street: 'Rua de teste', number: '1', neighborhood: 'Centro', city: 'Eunápolis', state: 'BA', postalCode: '45820000', complement: '' } };
    o.discount = 5.01; o.fee = 6; o.extraFee = 2; o.serviceAmount = 3; o.payments = [{ method: 'Dinheiro', amount: 40 }, { method: 'Pix', amount: 43.59 }];
    const before = JSON.stringify(o); const payload = buildFiscalTestPayload(o, [profile]);
    expect(payload.ValorTotal).toBe(83.59);
    expect(payload.Pagamentos.map(p => [p.FormaPagamento, p.VlPago])).toEqual([['01', 40], ['17', 43.59]]);
    expect(Math.round(payload.Produtos.reduce((s,p) => s + p.ValorDesconto,0)*100)).toBe(501);
    expect(payload.Produtos.reduce((s,p) => s + p.ValorFrete,0)).toBe(4);
    expect(payload.Produtos.reduce((s,p) => s + p.ValorOutrasDespesas,0)).toBe(5);
    expect(JSON.stringify(o)).toBe(before);
  });
  it('bloqueia diferença no pagamento e cartão não identificado', () => {
    expect(fiscalReadiness({ ...order(), payments: [{ method: 'Pix', amount: 19 }] }, [profile]).join()).toContain('soma dos pagamentos');
    expect(fiscalReadiness({ ...order(), payments: [{ method: 'Cartão', amount: 19.9 }] }, [profile]).join()).toContain('Crédito e Débito');
  });
  it('autoriza somente retorno comprovado da SEFAZ em homologação', () => {
    expect(parseFiscalEmission(authorized).status).toBe('authorized');
    expect(parseFiscalEmission({ ...authorized, ReturnNF: { ...authorized.ReturnNF, CodTipoAmbiente: 1 } }).status).toBe('uncertain');
    expect(parseFiscalEmission({ ...authorized, ReturnNF: { ...authorized.ReturnNF, NumeroProtocolo: undefined } }).status).toBe('uncertain');
    expect(parseFiscalEmission({ ...authorized, ReturnNF: { ...authorized.ReturnNF, ChaveNF: 'x' } }).status).toBe('uncertain');
  });
  it('não confunde HTTP 200, falha ou status de rejeição com nota emitida', () => {
    expect(parseFiscalEmission({ Error: 'falha' }).status).toBe('uncertain');
    expect(parseFiscalEmission({ ReturnNF: { Ok: false, CodTipoAmbiente: 2, CodStatusRespostaSefaz: 539 } }).status).toBe('rejected');
  });
  it('consulta usa o contrato separado e não autoriza resultado de produção', () => {
    expect(parseFiscalConsultation({ Encontrada: true, Nota: { Status: 1, CodTipoAmbiente: 2, CodStatusResposta: 100, Numero: 12, Chave: '2'.repeat(44), NumeroProtocolo: '123' } })?.status).toBe('authorized');
    expect(parseFiscalConsultation({ Encontrada: true, Nota: { Status: 1, CodTipoAmbiente: 1 } })).toBeNull();
    expect(parseFiscalConsultation({ Encontrada: false })).toBeNull();
  });
  it('exige identificação e endereço completos no Delivery, sem presumir município desconhecido', () => {
    expect(fiscalReadiness({ ...order(), type: 'Delivery' }, [profile]).join()).toContain('endereço fiscal completo');
    expect(fiscalReadiness({ ...order(), type: 'Delivery' }, [profile]).join()).toContain('CPF ou CNPJ válido');
  });
  it('não aceita CPF ou CNPJ com dígitos verificadores inválidos', () => {
    expect(validFiscalDocument('00000000000')).toBe(false); expect(validFiscalDocument('12345678900')).toBe(false);
    expect(validFiscalDocument('52998224725')).toBe(true); expect(validFiscalDocument('11222333000181')).toBe(true);
  });
});


describe('NFC-e real de produção',()=>{
  const issuer='69471123000107';
  const key='292612'+issuer+'65'+'1'.repeat(22);
  const protocol='1'.repeat(15);
  it('usa ambiente 1 e uma referência separada; não usa nome de homologação',()=>{
    const o={...order(),createdAt:Date.now()-1000,customer:'Consumidor Teste',invoice:{requested:true,document:'52998224725'}};
    const payload=buildFiscalPayload(o,[profile],1);
    expect(payload.TipoAmbiente).toBe(1);
    expect(payload.ModeloDocumento).toBe(65);
    expect(payload.IdentificadorInterno).toBe('ultrabrasa-prod-test-order');
    expect(payload.Cliente?.NmCliente).toBe('Consumidor Teste');
    expect(payload.Pagamentos[0]?.FormaPagamento).toBe('17');
  });
  it('bloqueia CNPJ, vendas anteriores e destinatário identificado sem nome',()=>{
    expect(fiscalReadiness({...order(),createdAt:Date.now()-172800000,invoice:{requested:true,document:'11222333000181'}},[profile],1).join()).toContain('venda de hoje');
    expect(fiscalReadiness({...order(),createdAt:Date.now()-1000,invoice:{requested:true,document:'11222333000181'}},[profile],1).join()).toContain('CNPJ');
    expect(fiscalReadiness({...order(),createdAt:Date.now()-1000,invoice:{requested:true,document:'52998224725'}},[profile],1).join()).toContain('nome verdadeiro');
  });
  it('só autoriza ambiente, emitente, modelo, número e protocolo corretos',()=>{
    const response={ReturnNF:{Ok:true,CodTipoAmbiente:1,CodStatusRespostaSefaz:100,Numero:12,ChaveNF:key,NumeroProtocolo:protocol}};
    expect(parseFiscalEmission(response,1,issuer).status).toBe('authorized');
    expect(parseFiscalEmission(response,2).status).toBe('uncertain');
    expect(parseFiscalEmission(response,1,'11222333000181').status).toBe('uncertain');
    expect(parseFiscalEmission({...response,ReturnNF:{...response.ReturnNF,NumeroProtocolo:'123'}},1,issuer).status).toBe('uncertain');
    expect(parseFiscalConsultation({Encontrada:true,Nota:{Status:1,CodTipoAmbiente:1,CodStatusResposta:100,Numero:12,Chave:key,NumeroProtocolo:protocol}},1,issuer)?.status).toBe('authorized');
  });
});
