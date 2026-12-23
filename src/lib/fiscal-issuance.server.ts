import { fiscalOrderSchema, fiscalReadiness, buildFiscalPayload, fiscalIssueSchema, parseFiscalEmission, parseFiscalConsultation, fiscalProviderReason } from './fiscal-issuance';
import type { FiscalProfile } from './fiscal';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { issuerFromFiscalKey, matchesProductionAuthorization, type FiscalEnvironment } from './fiscal-production';
import { composeFiscalOrder, type FiscalCatalogProduct } from './fiscal-combos';

export async function authorizeFiscalUser(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const [admin, cashier] = await Promise.all([context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }), context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'cashier' })]);
  if (admin.error || cashier.error || (!admin.data && !cashier.data)) throw new Error('Somente Administrador e Caixa podem acessar notas fiscais.');
}

const columns = 'id,order_id,reference,environment,status,number,access_key,protocol,sefaz_code,message,updated_at,issuer_cnpj';
type FiscalAction = 'review' | 'send' | 'consult' | 'xml' | 'document';
export async function fiscalTestAction(orderId: string, userId: string, action: FiscalAction) {
  return fiscalAction(orderId,userId,action,2);
}
export async function fiscalAction(orderId: string, userId: string, action: FiscalAction, environment: FiscalEnvironment) {
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const current = await db.from('order_fiscal_issues').select(columns).eq('order_id', orderId).eq('environment',environment).maybeSingle();
  if (current.error) throw new Error('Não foi possível consultar o registro fiscal.');
  const issue = current.data ? fiscalIssueSchema.parse(current.data) : null;
  if (action === 'xml' || action === 'document') {
    if (!issue || issue.status !== 'authorized') throw new Error('Não há nota autorizada para baixar.');
    const file = await db.from('order_fiscal_issues').select('xml_base64,document_base64').eq('id', issue.id).single();
    if (file.error) throw new Error('Não foi possível carregar o arquivo fiscal.');
    const base64 = action === 'xml' ? file.data.xml_base64 : file.data.document_base64;
    if (!base64) throw new Error('O Brasil NFe não retornou este arquivo. Consulte o resultado novamente.');
    return { issue, errors: [], tokenConfigured: !!process.env['BRASIL_NFE_TOKEN'], file: { base64, kind: action } };
  }
  const token = process.env['BRASIL_NFE_TOKEN'];
  async function syncMarker(result: ReturnType<typeof fiscalIssueSchema.parse>) {
    if (result.environment!==1 || result.status!=='authorized') return [];
    try {
      const saved=await db.rpc('sync_production_order_invoice',{p_issue_id:result.id});
      if (!saved.error && saved.data===true) return [];
    } catch { /* An authorized note must remain authorized even if the marker update fails. */ }
    return ['NFC-e autorizada. O marcador da comanda ainda não foi atualizado; consulte novamente. Não reenvie.'];
  }
  if (issue && action !== 'consult') return { issue, errors: await syncMarker(issue), tokenConfigured: !!token, file: null };
  if (!issue) {
    if (action === 'consult') throw new Error('Ainda não existe uma tentativa de emissão.');
    const prep = environment===2
      ? await db.rpc('prepare_fiscal_composed_test_order', { p_order_id: orderId, p_user_id: userId, p_claim: false })
      : await db.rpc('prepare_fiscal_composed_order', { p_order_id: orderId, p_user_id: userId, p_claim: false, p_environment:1 });
    if (prep.error) throw new Error(prep.error.message);
    const packet = prep.data as unknown as { existing: boolean; issue?: unknown; order: Json; profiles: FiscalProfile[]; catalog: FiscalCatalogProduct[] };
    if (packet.existing) return { issue: fiscalIssueSchema.parse(packet.issue), errors: [], tokenConfigured: !!token, file: null };
    const order = fiscalOrderSchema.safeParse(packet.order);
    const composition = order.success ? composeFiscalOrder(order.data, packet.profiles, packet.catalog) : null;
    const errors = composition ? [...composition.errors, ...(composition.errors.length ? [] : fiscalReadiness(composition.order, packet.profiles, environment))] : ['O pedido possui dados incompletos para emissão fiscal.'];
    let productionIssuer: string | null = null;
    let proof: ReturnType<typeof fiscalIssueSchema.parse> | null = null;
    if (environment===1) {
      const check=await db.from('order_fiscal_issues').select(columns).eq('environment',2).eq('status','authorized').order('updated_at',{ascending:false}).limit(1).maybeSingle();
      if (!check.error && check.data) {
        const parsed=fiscalIssueSchema.safeParse(check.data);
        if (parsed.success) {
          const candidate=issuerFromFiscalKey(parsed.data.access_key);
          if ([100,150].includes(parsed.data.sefaz_code??0) && matchesProductionAuthorization(parsed.data.access_key,parsed.data.protocol,parsed.data.number??undefined,candidate)) {
            productionIssuer=candidate; proof=parsed.data;
          }
        }
      }
      if (!proof || !productionIssuer) errors.push('Produção aguardando NFC-e de homologação autorizada e registrada neste PDV.');
    }
    if (action === 'review' || errors.length || !token) return { issue: null, errors: [...errors, ...(!token ? ['Token do Brasil NFe não configurado.'] : [])], tokenConfigured: !!token, file: null, orderInvoice: order.success ? order.data.invoice ?? null : null, combos: composition?.summaries ?? [], productionIssuer, hasCardPayment: order.success && order.data.payments.some(p=>['Crédito','Débito'].includes(p.method)) };
    if (!order.success || !composition) throw new Error('Pedido inválido.');
    buildFiscalPayload(composition.order, packet.profiles, environment);
    if (environment===1) {
      // Query the same authorized test with the currently configured company token.
      // This is read-only. Do not reserve or transmit a real document if the issuer cannot be confirmed.
      if (!proof || !productionIssuer) throw new Error('Homologação ainda não autorizada.');
      let verification: ReturnType<typeof parseFiscalConsultation>;
      try {
        verification=parseFiscalConsultation(await callBrasilNfe('ConsultarNotaFiscal',{TipoAmbiente:2,ModeloDocumento:65,IdentificadorInterno:proof.reference,RetornarArquivos:false},token),2);
      } catch { throw new Error('Não foi possível comprovar a homologação com o token atual do Brasil NFe. Nenhuma nota real foi enviada.'); }
      if (!verification || verification.status!=='authorized' || verification.access_key!==proof.access_key || verification.protocol!==proof.protocol)
        throw new Error('O token atual não confirmou a mesma autorização de homologação. Confira a empresa e o certificado no Brasil NFe.');
    }
    // The service-role RPC compares this snapshot against the current locked order/catalog/profiles.
    // It freezes the exact expanded fiscal items; retrying an uncertain claim cannot resend.
    const frozen = { ...(packet.order as Record<string, Json | undefined>), items: composition.order.items } as Json;
    const claim = environment===2
      ? await db.rpc('prepare_fiscal_composed_test_order', { p_order_id: orderId, p_user_id: userId, p_claim: true, p_expected: prep.data, p_frozen_order: frozen })
      : await db.rpc('prepare_fiscal_composed_order', { p_order_id: orderId, p_user_id: userId, p_claim: true, p_expected: prep.data, p_frozen_order: frozen, p_environment:1, p_expected_issuer:productionIssuer! });
    if (claim.error) throw new Error(claim.error.message);
    const claimed = claim.data as unknown as { existing: boolean; issue?: unknown; order: unknown; profiles: FiscalProfile[]; issueId: string };
    if (claimed.existing) return { issue: fiscalIssueSchema.parse(claimed.issue), errors: [], tokenConfigured: true, file: null };
    // Once claimed, every ambiguous outcome remains reserved: never resend automatically.
    let result = parseFiscalEmission(null,environment,productionIssuer);
    let reason: string | null = 'Não houve resposta legível do Brasil NFe (conexão, tempo esgotado ou resposta inválida).';
    try {
      const payload = buildFiscalPayload(fiscalOrderSchema.parse(claimed.order), claimed.profiles, environment);
      const raw = await callBrasilNfe('EnviarNotaFiscal', payload, token);
      result = parseFiscalEmission(raw,environment,productionIssuer);
      reason = fiscalProviderReason(raw, token);
    } catch (e) { if (e instanceof FiscalProviderError) reason = e.message; /* Persist uncertainty; only the allowlisted reason is kept, never bodies or credentials. */ }
    if (result.status !== 'authorized' && reason) result = { ...result, message: `${result.message} ${reason}` };
    const saved = await db.from('order_fiscal_issues').update({ ...result, updated_at: new Date().toISOString() }).eq('id', claimed.issueId).eq('status', 'sending').select(columns).single();
    if (saved.error) throw new Error('Tentativa registrada. Consulte o resultado; não envie novamente.');
    const savedIssue=fiscalIssueSchema.parse(saved.data);
    return { issue:savedIssue, errors:await syncMarker(savedIssue), tokenConfigured: true, file: null };
  }
  if (!token) throw new Error('Token do Brasil NFe não configurado.');
  let raw: unknown;
  try { raw = await callBrasilNfe('ConsultarNotaFiscal', { TipoAmbiente: environment, ModeloDocumento: 65, IdentificadorInterno: issue.reference, RetornarArquivos: true }, token); }
  catch (e) { throw new Error(`Não foi possível consultar o Brasil NFe. ${e instanceof FiscalProviderError ? `${e.message} ` : ''}A tentativa continua preservada, sem reenvio.`); }
  const result = parseFiscalConsultation(raw, environment, issue.issuer_cnpj);
  if (!result || (issue.status === 'authorized' && !['authorized', 'cancelled'].includes(result.status))) {
    const reason = fiscalProviderReason(raw, token);
    let shown = issue;
    // Record why an unconfirmed attempt has no result. Status, numbers and keys are never changed here.
    if (reason && (issue.status === 'uncertain' || issue.status === 'sending')) {
      const noted = await db.from('order_fiscal_issues').update({ message: `Resultado não confirmado. ${reason}`, updated_at: new Date().toISOString() }).eq('id', issue.id).eq('updated_at', issue.updated_at).eq('status', issue.status).select(columns).maybeSingle();
      if (!noted.error && noted.data) shown = fiscalIssueSchema.parse(noted.data);
    }
    return { issue: shown, errors: [reason ?? 'Brasil NFe ainda não confirmou um novo resultado. Consulte novamente ou confira no painel do emissor.'], tokenConfigured: true, file: null };
  }
  const { xml_base64, document_base64, ...fields } = result;
  const saved = await db.from('order_fiscal_issues').update({ ...fields, ...(xml_base64 ? { xml_base64 } : {}), ...(document_base64 ? { document_base64 } : {}), updated_at: new Date().toISOString() }).eq('id', issue.id).eq('updated_at', issue.updated_at).select(columns).maybeSingle();
  if (saved.error) throw new Error('Falha ao salvar consulta. Não reenvie a nota.');
  const savedIssue=saved.data ? fiscalIssueSchema.parse(saved.data) : issue;
  return { issue:savedIssue, errors:await syncMarker(savedIssue), tokenConfigured: true, file: null };
}
export class FiscalProviderError extends Error {}
export async function callBrasilNfe(endpoint: 'EnviarNotaFiscal' | 'ConsultarNotaFiscal', body: unknown, token: string) {
  const response = await fetch(`https://api.brasilnfe.com.br/services/fiscal/${endpoint}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Token: token }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000), redirect: 'error' });
  if (!response.ok) throw new FiscalProviderError(`O Brasil NFe respondeu com erro HTTP ${response.status}.`);
  const text = await response.text();
  if (text.length > 8_000_000) throw new Error('Resposta fiscal excedeu o limite.');
  return JSON.parse(text) as unknown;
}

