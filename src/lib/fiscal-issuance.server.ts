import { fiscalOrderSchema, fiscalReadiness, buildFiscalTestPayload, fiscalIssueSchema, parseFiscalEmission, parseFiscalConsultation } from './fiscal-issuance';
import type { FiscalProfile } from './fiscal';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { composeFiscalOrder, type FiscalCatalogProduct } from './fiscal-combos';

export async function authorizeFiscalUser(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const [admin, cashier] = await Promise.all([context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }), context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'cashier' })]);
  if (admin.error || cashier.error || (!admin.data && !cashier.data)) throw new Error('Somente Administrador e Caixa podem acessar notas fiscais.');
}

const columns = 'id,order_id,reference,environment,status,number,access_key,protocol,sefaz_code,message,updated_at';
export async function fiscalTestAction(orderId: string, userId: string, action: 'review' | 'send' | 'consult' | 'xml' | 'document') {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const current = await db.from('order_fiscal_issues').select(columns).eq('order_id', orderId).maybeSingle();
  if (current.error) throw new Error('Não foi possível consultar o registro fiscal.');
  const issue = current.data ? fiscalIssueSchema.parse(current.data) : null;
  if (action === 'xml' || action === 'document') {
    if (!issue || issue.status !== 'authorized') throw new Error('Não há nota de teste autorizada para baixar.');
    const file = await db.from('order_fiscal_issues').select('xml_base64,document_base64').eq('id', issue.id).single();
    if (file.error) throw new Error('Não foi possível carregar o arquivo fiscal.');
    const base64 = action === 'xml' ? file.data.xml_base64 : file.data.document_base64;
    if (!base64) throw new Error('O Brasil NFe não retornou este arquivo. Consulte o resultado novamente.');
    return { issue, errors: [], tokenConfigured: !!process.env['BRASIL_NFE_TOKEN'], file: { base64, kind: action } };
  }
  const token = process.env['BRASIL_NFE_TOKEN'];
  if (issue && action !== 'consult') return { issue, errors: [], tokenConfigured: !!token, file: null };
  if (!issue) {
    if (action === 'consult') throw new Error('Ainda não existe uma tentativa de emissão.');
    const prep = await db.rpc('prepare_fiscal_composed_test_order', { p_order_id: orderId, p_user_id: userId, p_claim: false });
    if (prep.error) throw new Error(prep.error.message);
    const packet = prep.data as unknown as { existing: boolean; issue?: unknown; order: Json; profiles: FiscalProfile[]; catalog: FiscalCatalogProduct[] };
    if (packet.existing) return { issue: fiscalIssueSchema.parse(packet.issue), errors: [], tokenConfigured: !!token, file: null };
    const order = fiscalOrderSchema.safeParse(packet.order);
    const composition = order.success ? composeFiscalOrder(order.data, packet.profiles, packet.catalog) : null;
    const errors = composition ? [...composition.errors, ...(composition.errors.length ? [] : fiscalReadiness(composition.order, packet.profiles))] : ['O pedido possui dados incompletos para emissão fiscal.'];
    if (action === 'review' || errors.length || !token) return { issue: null, errors: [...errors, ...(!token ? ['Token do Brasil NFe não configurado.'] : [])], tokenConfigured: !!token, file: null, orderInvoice: order.success ? order.data.invoice ?? null : null, combos: composition?.summaries ?? [] };
    if (!order.success || !composition) throw new Error('Pedido inválido.');
    buildFiscalTestPayload(composition.order, packet.profiles);
    // The service-role RPC compares this snapshot against the current locked order/catalog/profiles.
    // It freezes the exact expanded fiscal items; retrying an uncertain claim cannot resend.
    const frozen = { ...(packet.order as Record<string, Json | undefined>), items: composition.order.items } as Json;
    const claim = await db.rpc('prepare_fiscal_composed_test_order', { p_order_id: orderId, p_user_id: userId, p_claim: true, p_expected: prep.data, p_frozen_order: frozen });
    if (claim.error) throw new Error(claim.error.message);
    const claimed = claim.data as unknown as { existing: boolean; issue?: unknown; order: unknown; profiles: FiscalProfile[]; issueId: string };
    if (claimed.existing) return { issue: fiscalIssueSchema.parse(claimed.issue), errors: [], tokenConfigured: true, file: null };
    // Once claimed, every ambiguous outcome remains reserved: never resend automatically.
    let result = parseFiscalEmission(null);
    try {
      const payload = buildFiscalTestPayload(fiscalOrderSchema.parse(claimed.order), claimed.profiles);
      result = parseFiscalEmission(await callBrasilNfe('EnviarNotaFiscal', payload, token));
    } catch { /* Persist uncertainty without exposing provider bodies or credentials. */ }
    const saved = await db.from('order_fiscal_issues').update({ ...result, updated_at: new Date().toISOString() }).eq('id', claimed.issueId).eq('status', 'sending').select(columns).single();
    if (saved.error) throw new Error('Tentativa registrada. Consulte o resultado; não envie novamente.');
    return { issue: fiscalIssueSchema.parse(saved.data), errors: [], tokenConfigured: true, file: null };
  }
  if (!token) throw new Error('Token do Brasil NFe não configurado.');
  let result: ReturnType<typeof parseFiscalConsultation> = null;
  try { result = parseFiscalConsultation(await callBrasilNfe('ConsultarNotaFiscal', { TipoAmbiente: 2, ModeloDocumento: 65, IdentificadorInterno: issue.reference, RetornarArquivos: true }, token)); }
  catch { throw new Error('Não foi possível consultar o Brasil NFe. A tentativa continua preservada, sem reenvio.'); }
  if (!result || (issue.status === 'authorized' && !['authorized', 'cancelled'].includes(result.status))) return { issue, errors: ['Brasil NFe ainda não confirmou um novo resultado. Consulte novamente ou confira no painel do emissor.'], tokenConfigured: true, file: null };
  const { xml_base64, document_base64, ...fields } = result;
  const saved = await db.from('order_fiscal_issues').update({ ...fields, ...(xml_base64 ? { xml_base64 } : {}), ...(document_base64 ? { document_base64 } : {}), updated_at: new Date().toISOString() }).eq('id', issue.id).eq('updated_at', issue.updated_at).select(columns).maybeSingle();
  if (saved.error) throw new Error('Falha ao salvar consulta. Não reenvie a nota.');
  return { issue: saved.data ? fiscalIssueSchema.parse(saved.data) : issue, errors: [], tokenConfigured: true, file: null };
}
export async function callBrasilNfe(endpoint: 'EnviarNotaFiscal' | 'ConsultarNotaFiscal', body: unknown, token: string) {
  const response = await fetch(`https://api.brasilnfe.com.br/services/fiscal/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Token: token }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000), redirect: 'error' });
  if (!response.ok) throw new Error('Brasil NFe indisponível.');
  const text = await response.text();
  if (text.length > 8_000_000) throw new Error('Resposta fiscal excedeu o limite.');
  return JSON.parse(text) as unknown;
}
