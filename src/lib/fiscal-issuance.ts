import { z } from 'zod';
import { canIssueInvoice, type FiscalProfile } from './fiscal';
import { allocateCents, isFiscalCombo } from './fiscal-combos';

export const fiscalOrderSchema = z.object({
  id: z.string(), number: z.number(), customer: z.string().default(''), type: z.string(),
  status: z.string(), paymentStatus: z.string().optional(), balanceDue: z.number().nullable().optional(), refundDue: z.number().nullable().optional(),
  discount: z.number().default(0), fee: z.number().default(0), extraFee: z.number().default(0), serviceAmount: z.number().default(0),
  items: z.array(z.object({ productId: z.string(), name: z.string(), qty: z.number().positive(), price: z.number().positive() })).min(1),
  payments: z.array(z.object({ method: z.string(), amount: z.number().nonnegative() })).min(1),
  delivery: z.object({ address: z.object({ street: z.string().default(''), number: z.string().default(''), neighborhood: z.string().default(''), city: z.string().default(''), state: z.string().default(''), postalCode: z.string().default(''), complement: z.string().default('') }) }).optional(),
  invoice: z.object({ requested: z.boolean().optional(), document: z.string().optional(), issued: z.boolean().optional() }).optional(),
});
export type FiscalOrder = z.infer<typeof fiscalOrderSchema>;
export const fiscalIssueSchema = z.object({
  id: z.string(), order_id: z.string(), reference: z.string(), environment: z.literal(2),
  status: z.enum(['sending', 'authorized', 'rejected', 'uncertain', 'cancelled', 'denied']),
  number: z.string().nullable(), access_key: z.string().nullable(), protocol: z.string().nullable(),
  sefaz_code: z.number().nullable(), message: z.string(), updated_at: z.string(),
});
export type FiscalIssue = z.infer<typeof fiscalIssueSchema>;
export const fiscalCandidateSchema = z.object({ id: z.string(), number: z.number(), customer: z.string().nullable(), createdAt: z.number(), requested: z.boolean() });
export type FiscalCandidate = z.infer<typeof fiscalCandidateSchema>;
export const issueLabels: Record<FiscalIssue['status'], string> = {
  sending: 'Enviada · consultar resultado', authorized: 'Autorizada em teste', rejected: 'Rejeitada em teste', uncertain: 'Resultado não confirmado · consultar', cancelled: 'Cancelada em teste', denied: 'Uso denegado em teste',
};
// CST 99 is other operations, not exemption. For the approved CRT 1 context,
// send zero base/rate (Portal NF-e, Orientação de Preenchimento v2.02, p.20).
const supportedPisCofinsCodes = ['04', '06', '07', '08', '09', '99'];
export function fiscalReadiness(order: FiscalOrder, profiles: FiscalProfile[]): string[] {
  const errors: string[] = [];
  if (order.status === 'cancelado' || order.paymentStatus !== 'pago' || (order.balanceDue ?? 0) > 0 || (order.refundDue ?? 0) > 0) errors.push('Conclua o recebimento e as diferenças do pedido antes de emitir.');
  if (order.invoice?.issued) errors.push('Pedido marcado como já emitido. Confira a nota existente.');
  for (const item of order.items) {
    const p = profiles.find(f => f.product_id === item.productId);
    if (!p || !canIssueInvoice(p)) errors.push(`${item.name}: cadastro não validado pelo contador.`);
    else if (isFiscalCombo(item.name)) errors.push(`${item.name}: combo precisa ser desmembrado antes de emitir.`);
    else if (!['102', '103', '300', '400', '500'].includes(p.csosn ?? '') || !supportedPisCofinsCodes.includes(p.pis_cst ?? '') || !supportedPisCofinsCodes.includes(p.cofins_cst ?? '') || !/^5\d{3}$/.test(p.cfop ?? '') || !/^\d{8}$/.test(p.ncm ?? '') || !/^[0-8]$/.test(p.origin) || (p.cest && !/^\d{7}$/.test(p.cest))) errors.push(`${item.name}: confira PIS/COFINS; tributação com crédito, alíquotas ou ST exige configuração adicional.`);
    else if (p.csosn === '500' && (p.cfop !== '5405' || p.supply_type !== 'resale' || !/^\d{7}$/.test(p.cest ?? ''))) errors.push(`${item.name}: CSOSN 500 exige revenda, CFOP 5405 e CEST válido neste fluxo.`);
    else if (p.cfop === '5405' && p.csosn !== '500') errors.push(`${item.name}: CFOP 5405 exige CSOSN 500 neste fluxo.`);
  }
  const cents = (v: number) => Math.round(v * 100);
  const subtotal = order.items.reduce((s, i) => s + cents(i.price * i.qty), 0);
  if (order.items.some(i => !Number.isSafeInteger(cents(i.price * i.qty)) || cents(i.price * i.qty) <= 0)) errors.push('Item com valor inválido para emissão fiscal.');
  const total = subtotal - cents(order.discount) + cents(order.fee) + cents(order.serviceAmount);
  if (order.discount < 0 || cents(order.discount) >= subtotal || order.fee < 0 || order.extraFee < 0 || order.extraFee > order.fee || order.serviceAmount < 0 || total <= 0) errors.push('Valores do pedido incompatíveis com a emissão.');
  if (Math.abs(order.payments.reduce((s, p) => s + cents(p.amount), 0) - total) > 0) errors.push('A soma dos pagamentos difere do total do pedido. Confira antes de emitir.');
  if (order.payments.some(p => !paymentCodes[p.method])) errors.push('Forma de pagamento sem código fiscal. Crédito e Débito precisam estar identificados.');
  if (order.invoice?.document && !validFiscalDocument(order.invoice.document)) errors.push('CPF ou CNPJ inválido. Corrija na comanda.');
  if (order.type === 'Delivery') {
    const a = order.delivery?.address;
    if (!order.invoice?.document || !validFiscalDocument(order.invoice.document)) errors.push('Delivery exige CPF ou CNPJ válido para identificar o destinatário da nota.');
    if (!a || !a.street.trim() || !a.number.trim() || !a.neighborhood.trim() || a.city.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase() !== 'eunapolis' || a.state !== 'BA' || !/^\d{8}$/.test(a.postalCode.replace(/\D/g, ''))) errors.push('Delivery exige endereço fiscal completo em Eunápolis/BA, incluindo número e CEP. Corrija na comanda antes de emitir.');
  }
  return [...new Set(errors)];
}
export function validFiscalDocument(value: string): boolean {
  const d = value.replace(/\D/g, '');
  if (!/^(\d{11}|\d{14})$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const digits = [...d].map(Number);
  if (d.length === 11) return [9, 10].every(n => ((digits.slice(0, n).reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11) % 10 === digits[n]);
  return [12, 13].every(n => { const rem = digits.slice(0, n).reduce((s, v, i) => s + v * ((n - i - 1) % 8 + 2), 0) % 11; return (rem < 2 ? 0 : 11 - rem) === digits[n]; });
}
const paymentCodes: Record<string, string> = { Dinheiro: '01', Crédito: '03', Débito: '04', Pix: '17', 'Vale-refeição': '11', 'Descontar de funcionário': '99' };
export function buildFiscalTestPayload(order: FiscalOrder, profiles: FiscalProfile[]) {
  const errors = fiscalReadiness(order, profiles);
  if (errors.length) throw new Error(errors.join('\n'));
  const gross = order.items.map(i => Math.round(i.price * i.qty * 100));
  const subtotal = gross.reduce((s, v) => s + v, 0);
  function allocate(amount: number) { return allocateCents(Math.round(amount * 100), gross).map(c => c / 100); }
  const discount = allocate(order.discount);
  const freight = allocate(order.type === 'Delivery' ? order.fee - order.extraFee : 0);
  const expenses = allocate(order.serviceAmount + (order.type === 'Delivery' ? order.extraFee : order.fee));
  // Municipality source: https://cidades.ibge.gov.br/brasil/ba/eunapolis (2910727).
  const address = order.type === 'Delivery' && order.delivery ? { Cep: order.delivery.address.postalCode.replace(/\D/g, ''), Logradouro: order.delivery.address.street, Numero: order.delivery.address.number, Bairro: order.delivery.address.neighborhood, Complemento: order.delivery.address.complement, CodMunicipio: '2910727', Municipio: 'Eunápolis', Uf: 'BA', CodPais: 1058, Pais: 'BRASIL' } : null;
  return {
    TipoAmbiente: 2, ModeloDocumento: 65, Finalidade: 1, NaturezaOperacao: 'Venda ao consumidor',
    ConsumidorFinal: true, IndicadorPresenca: order.type === 'Delivery' ? 4 : 1,
    IdentificadorInterno: `ultrabrasa-homolog-${order.id}`,
    ...(order.invoice?.document ? { Cliente: { CpfCnpj: order.invoice.document.replace(/\D/g, ''), NmCliente: 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL', IndicadorIe: 9, ...(address ? { Endereco: address } : {}) } } : {}),
    ...(address ? { Entrega: { CpfCnpj: order.invoice!.document!.replace(/\D/g, ''), Nome: order.customer || 'Consumidor', Endereco: address } } : {}),
    Produtos: order.items.map((i, index) => {
      const p = profiles.find(f => f.product_id === i.productId)!;
      return { CodProdutoServico: i.productId, NmProduto: i.name, NCM: p.ncm, ...(p.cest ? { CEST: p.cest } : {}), CFOP: Number(p.cfop),
        UnidadeComercial: 'UN', UnidadeComercialTributavel: 'UN', Quantidade: i.qty, QuantidadeTributavel: i.qty, ValorUnitario: i.price, ValorUnitarioTributavel: i.price,
        ValorTotal: (gross[index] ?? 0) / 100, ValorDesconto: discount[index] ?? 0, ValorFrete: freight[index] ?? 0, ValorOutrasDespesas: expenses[index] ?? 0,
        OrigemProduto: Number(p.origin), Imposto: { ICMS: { CodSituacaoTributaria: p.csosn }, PIS: { CodSituacaoTributaria: p.pis_cst, ...(p.pis_cst === '99' ? { BaseCalculo: 0, Aliquota: 0 } : {}) }, COFINS: { CodSituacaoTributaria: p.cofins_cst, ...(p.cofins_cst === '99' ? { BaseCalculo: 0, Aliquota: 0 } : {}) } } };
    }),
    Pagamentos: order.payments.map(p => ({ IndicadorPagamento: 0, FormaPagamento: paymentCodes[p.method], VlPago: p.amount, VlTroco: 0, ...(['Crédito', 'Débito'].includes(p.method) ? { TipoIntegracao: false } : {}) })),
    ValorTotal: (subtotal - Math.round(order.discount * 100) + Math.round(order.fee * 100) + Math.round(order.serviceAmount * 100)) / 100,
  };
}
const emissionResponse = z.object({ ReturnNF: z.object({ Ok: z.boolean().optional(), CodTipoAmbiente: z.number().optional(), CodStatusRespostaSefaz: z.number().optional(), Numero: z.union([z.string(), z.number()]).optional(), ChaveNF: z.string().optional(), NumeroProtocolo: z.string().optional() }).optional(), Base64Xml: z.string().optional(), Base64File: z.string().optional() });
export function parseFiscalEmission(value: unknown) {
  const parsed = emissionResponse.safeParse(value);
  const nf = parsed.success ? parsed.data.ReturnNF : undefined;
  const authorized = nf?.Ok === true && nf.CodTipoAmbiente === 2 && [100, 150].includes(nf.CodStatusRespostaSefaz ?? 0) && /^\d{44}$/.test(nf.ChaveNF ?? '') && !!nf.NumeroProtocolo;
  const rejected = !authorized && nf?.Ok === false && nf.CodTipoAmbiente === 2 && (nf.CodStatusRespostaSefaz ?? 0) > 0 && ![100, 150].includes(nf.CodStatusRespostaSefaz ?? 0);
  return { status: authorized ? 'authorized' as const : rejected ? 'rejected' as const : 'uncertain' as const,
    number: authorized ? String(nf?.Numero ?? '') : null, access_key: authorized ? nf?.ChaveNF ?? null : null, protocol: authorized ? nf?.NumeroProtocolo ?? null : null,
    sefaz_code: nf?.CodStatusRespostaSefaz ?? null,
    message: authorized ? 'NFC-e autorizada em homologação. Sem valor fiscal.' : rejected ? `SEFAZ rejeitou a nota de teste (código ${nf?.CodStatusRespostaSefaz}). Confira os detalhes no Brasil NFe.` : 'Resultado não confirmado. Consulte antes de qualquer novo envio.',
    xml_base64: authorized && parsed.success ? parsed.data.Base64Xml ?? null : null, document_base64: authorized && parsed.success ? parsed.data.Base64File ?? null : null };
}
export function parseFiscalConsultation(value: unknown) {
  const parsed = z.object({ Encontrada: z.boolean().optional(), Nota: z.object({ Status: z.number().optional(), CodTipoAmbiente: z.number().optional(), Numero: z.union([z.string(), z.number()]).optional(), Chave: z.string().optional(), NumeroProtocolo: z.string().optional(), CodStatusResposta: z.number().optional(), Base64Xml: z.string().optional(), Base64File: z.string().optional() }).optional() }).safeParse(value);
  const note = parsed.success && parsed.data.Encontrada ? parsed.data.Nota : undefined;
  if (!note || note.CodTipoAmbiente !== 2) return null;
  if (note.Status === 1) return parseFiscalEmission({ ReturnNF: { Ok: true, CodTipoAmbiente: 2, CodStatusRespostaSefaz: note.CodStatusResposta, Numero: note.Numero, ChaveNF: note.Chave, NumeroProtocolo: note.NumeroProtocolo }, Base64Xml: note.Base64Xml, Base64File: note.Base64File });
  if (![2, 3, 4].includes(note.Status ?? 0)) return null;
  return { status: note.Status === 2 ? 'cancelled' as const : note.Status === 4 ? 'denied' as const : 'rejected' as const, number: String(note.Numero ?? ''), access_key: note.Chave ?? null, protocol: note.NumeroProtocolo ?? null, sefaz_code: note.CodStatusResposta ?? null, message: 'Situação de teste atualizada. Confira os detalhes no Brasil NFe.', xml_base64: null, document_base64: null };
}
