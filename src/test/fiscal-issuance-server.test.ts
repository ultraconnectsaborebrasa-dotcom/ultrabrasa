import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
const db = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: db }));
import { authorizeFiscalUser, fiscalAction, fiscalTestAction } from '@/lib/fiscal-issuance.server';
const issue = { id: 'i1', order_id: 'o1', reference: 'ultrabrasa-homolog-o1', environment: 2, status: 'uncertain', number: null, access_key: null, protocol: null, sefaz_code: null, message: 'Consultar', updated_at: '2026-12-13T00:00:00Z' };
const readChain = (data: unknown) => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data, error: null }) }) }) }) });
beforeEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });
describe('segurança e duplicidade fiscal', () => {
  it('operador e entregador não alcançam o emissor', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    await expect(authorizeFiscalUser({ supabase: { rpc } as unknown as SupabaseClient<Database>, userId: 'user' })).rejects.toThrow('Administrador e Caixa');
    expect(db.from).not.toHaveBeenCalled();
  });
  it.each(['admin', 'cashier'])('permite papel %s verificado pelo usuário', async role => {
    const rpc = vi.fn().mockImplementation((_fn, args: { _role: string }) => Promise.resolve({ data: args._role === role, error: null }));
    await expect(authorizeFiscalUser({ supabase: { rpc } as unknown as SupabaseClient<Database>, userId: 'user' })).resolves.toBeUndefined();
  });
  it('reenvio de tentativa incerta retorna a mesma referência sem chamar Brasil NFe', async () => {
    db.from.mockReturnValue(readChain(issue)); const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'send'); expect(r.issue?.id).toBe('i1'); expect(fetch).not.toHaveBeenCalled(); expect(db.rpc).not.toHaveBeenCalled();
  });
  it('pedido sem fiscal validado não reserva tentativa nem chama Brasil NFe', async () => {
    db.from.mockReturnValue(readChain(null));
    db.rpc.mockResolvedValue({ data: { existing: false, order: { id: 'o1', number: 1, type: 'Balcão', status: 'pronto', paymentStatus: 'pago', items: [{ productId: 'p1', name: 'Marmita', qty: 1, price: 19.9 }], payments: [{ method: 'Pix', amount: 19.9 }] }, profiles: [], catalog: [] }, error: null });
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'send'); expect(r.errors.join()).toContain('não validado'); expect(fetch).not.toHaveBeenCalled();
    expect(db.rpc).toHaveBeenCalledTimes(1); expect(db.rpc).toHaveBeenCalledWith('prepare_fiscal_composed_test_order', { p_order_id: 'o1', p_user_id: 'admin', p_claim: false });
  });
});

const validPacket = () => ({ existing: false, issueId: 'i1', order: { id: 'o1', number: 1, type: 'Balcão', status: 'pronto', paymentStatus: 'pago', items: [{ productId: 'p1', name: 'Marmita', qty: 1, price: 19.9 }], payments: [{ method: 'Pix', amount: 19.9 }], invoice: { requested: true } }, catalog: [], profiles: [{ product_id: 'p1', product_name: 'Marmita', supply_type: 'own', status: 'validated', ncm: '21069090', cfop: '5101', csosn: '102', cest: null, origin: '0', pis_cst: '07', cofins_cst: '07', notes: 'Fixture de teste' }] });
describe('transmissão fiscal simulada', () => {
  beforeEach(() => vi.stubEnv('BRASIL_NFE_TOKEN', 'fixture-only-not-a-real-key'));
  it('envia apenas uma vez em homologação, persiste autorização sem escrever no PDV', async () => {
    const update = vi.fn().mockImplementation((patch: object) => ({ eq: () => ({ eq: () => ({ select: () => ({ single: () => Promise.resolve({ data: { ...issue, ...patch }, error: null }) }) }) }) }));
    db.from.mockReturnValueOnce(readChain(null)).mockReturnValue({ update });
    db.rpc.mockResolvedValue({ data: validPacket(), error: null });
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ReturnNF: { Ok: true, CodTipoAmbiente: 2, CodStatusRespostaSefaz: 100, Numero: 12, ChaveNF: '2'.repeat(44), NumeroProtocolo: '123' }, Base64Xml: 'eG1s' })));
    vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'send');
    expect(r.issue?.status).toBe('authorized'); expect(fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetch.mock.calls[0]?.[1].body as string) as { TipoAmbiente: number; ModeloDocumento: number; IdentificadorInterno: string };
    expect(body.TipoAmbiente).toBe(2); expect(body.ModeloDocumento).toBe(65); expect(body.IdentificadorInterno).toBe('ultrabrasa-homolog-o1');
    expect(db.rpc).toHaveBeenLastCalledWith('prepare_fiscal_composed_test_order', expect.objectContaining({ p_order_id: 'o1', p_user_id: 'admin', p_claim: true, p_expected: validPacket(), p_frozen_order: validPacket().order }));
    expect(db.from.mock.calls.every(([table]) => table === 'order_fiscal_issues')).toBe(true);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'authorized', protocol: '123', xml_base64: 'eG1s' }));
  });
  it('falha de rede depois da reserva não repete envio e preserva resultado incerto', async () => {
    const update = vi.fn().mockImplementation((patch: object) => ({ eq: () => ({ eq: () => ({ select: () => ({ single: () => Promise.resolve({ data: { ...issue, ...patch }, error: null }) }) }) }) }));
    db.from.mockReturnValueOnce(readChain(null)).mockReturnValue({ update }); db.rpc.mockResolvedValue({ data: validPacket(), error: null });
    const fetch = vi.fn().mockRejectedValue(new Error('network failure')); vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'send');
    expect(r.issue?.status).toBe('uncertain'); expect(fetch).toHaveBeenCalledTimes(1); expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: 'uncertain' }));
  });
  it('duas solicitações simultâneas reutilizam a reserva vencedora sem transmitir novamente', async () => {
    db.from.mockReturnValue(readChain(null));
    db.rpc.mockResolvedValueOnce({ data: validPacket(), error: null }).mockResolvedValueOnce({ data: { existing: true, issue: { ...issue, status: 'sending' } }, error: null });
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'send'); expect(r.issue?.status).toBe('sending'); expect(fetch).not.toHaveBeenCalled();
  });
  it('consulta não localizada preserva reserva sem reenvio', async () => {
    db.from.mockReturnValue(readChain(issue)); const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ Encontrada: false }))); vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'consult'); expect(r.issue?.id).toBe('i1'); expect(r.errors.length).toBe(1);
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.brasilnfe.com.br/services/fiscal/ConsultarNotaFiscal'); expect(db.rpc).not.toHaveBeenCalled();
  });
});


describe('produção protegida',()=>{
  beforeEach(()=>vi.stubEnv('BRASIL_NFE_TOKEN','fixture-only-not-a-real-key'));
  const issuer='69471123000107';
  const key='292612'+issuer+'65'+'1'.repeat(22);
  const protocol='1'.repeat(15);
  const proof={...issue,id:'test-proof',reference:'ultrabrasa-homolog-other',status:'authorized',number:'12',access_key:key,protocol,sefaz_code:100};
  const proofChain=(data:unknown)=>({select:()=>({eq:()=>({eq:()=>({order:()=>({limit:()=>({maybeSingle:()=>Promise.resolve({data,error:null})})})})})})});
  const packet=()=>{const p=validPacket(); return {...p,order:{...p.order,createdAt:Date.now()-1000}}};
  it('sem autorização de teste não reserva nem transmite produção',async()=>{
    db.from.mockReturnValueOnce(readChain(null)).mockReturnValueOnce(proofChain(null));
    db.rpc.mockResolvedValue({data:packet(),error:null});
    const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
    const r=await fiscalAction('o1','admin','send',1);
    expect(r.errors.join()).toContain('homologação autorizada');expect(fetch).not.toHaveBeenCalled();expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it('token sem comprovação de homologação não transmite produção',async()=>{
    db.from.mockReturnValueOnce(readChain(null)).mockReturnValueOnce(proofChain(proof));
    db.rpc.mockResolvedValue({data:packet(),error:null});
    const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({Encontrada:false})));vi.stubGlobal('fetch',fetch);
    await expect(fiscalAction('o1','admin','send',1)).rejects.toThrow('não confirmou');
    expect(fetch).toHaveBeenCalledTimes(1);expect(db.rpc).toHaveBeenCalledTimes(1);
  });
  it('consulta homologação, reserva ambiente 1, envia uma única vez e sincroniza só após autorização',async()=>{
    const realKey='292612'+issuer+'65'+'2'.repeat(22);
    const update=vi.fn().mockImplementation((patch:object)=>({eq:()=>({eq:()=>({select:()=>({single:()=>Promise.resolve({data:{...issue,...patch,reference:'ultrabrasa-prod-o1',environment:1,issuer_cnpj:issuer},error:null})})})})}));
    db.from.mockReturnValueOnce(readChain(null)).mockReturnValueOnce(proofChain(proof)).mockReturnValue({update});
    const p=packet();db.rpc.mockResolvedValueOnce({data:p,error:null}).mockResolvedValueOnce({data:p,error:null}).mockResolvedValueOnce({data:true,error:null});
    const fetch=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({Encontrada:true,Nota:{Status:1,CodTipoAmbiente:2,CodStatusResposta:100,Numero:12,Chave:key,NumeroProtocolo:protocol}}))).mockResolvedValueOnce(new Response(JSON.stringify({ReturnNF:{Ok:true,CodTipoAmbiente:1,CodStatusRespostaSefaz:100,Numero:13,ChaveNF:realKey,NumeroProtocolo:protocol}})));
    vi.stubGlobal('fetch',fetch);
    const r=await fiscalAction('o1','admin','send',1);expect(r.issue?.status).toBe('authorized');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body).TipoAmbiente).toBe(2);
    const payload=JSON.parse(fetch.mock.calls[1]?.[1].body);
    expect(payload.TipoAmbiente).toBe(1);expect(payload.IdentificadorInterno).toBe('ultrabrasa-prod-o1');
    expect(db.rpc).toHaveBeenCalledWith('prepare_fiscal_composed_order',expect.objectContaining({p_claim:true,p_environment:1,p_expected_issuer:issuer}));
    expect(db.rpc).toHaveBeenLastCalledWith('sync_production_order_invoice',{p_issue_id:'i1'});
  });
});

describe('motivo informado pelo Brasil NFe', () => {
  const refused = { erros: [{ codigo: 'BR0001', descricao: 'Token inválido, empresa não foi identificada!', correcao: '' }], avisos: [], status: 2 };
  beforeEach(() => vi.stubEnv('BRASIL_NFE_TOKEN', 'fixture-only-not-a-real-key'));
  it('guarda o motivo da recusa no envio sem mudar a situação incerta', async () => {
    const update = vi.fn().mockImplementation((patch: object) => ({ eq: () => ({ eq: () => ({ select: () => ({ single: () => Promise.resolve({ data: { ...issue, ...patch }, error: null }) }) }) }) }));
    db.from.mockReturnValueOnce(readChain(null)).mockReturnValue({ update }); db.rpc.mockResolvedValue({ data: validPacket(), error: null });
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(refused))); vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'send');
    expect(r.issue?.status).toBe('uncertain'); expect(fetch).toHaveBeenCalledTimes(1);
    expect(r.issue?.message).toContain('BR0001 — Token inválido, empresa não foi identificada!');
  });
  it('consulta mostra o motivo, registra na tentativa e não reenvia', async () => {
    const update = vi.fn().mockImplementation((patch: object) => ({ eq: () => ({ eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: () => Promise.resolve({ data: { ...issue, ...patch }, error: null }) }) }) }) }) }));
    db.from.mockReturnValueOnce(readChain(issue)).mockReturnValue({ update });
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(refused))); vi.stubGlobal('fetch', fetch);
    const r = await fiscalTestAction('o1', 'admin', 'consult');
    expect(r.errors).toEqual(['Motivo informado pelo Brasil NFe: BR0001 — Token inválido, empresa não foi identificada!']);
    expect(r.issue?.status).toBe('uncertain'); expect(r.issue?.message).toContain('BR0001');
    expect(fetch).toHaveBeenCalledTimes(1); expect(String(fetch.mock.calls[0]?.[0])).toContain('ConsultarNotaFiscal');
    expect(update).toHaveBeenCalledWith(expect.not.objectContaining({ status: expect.anything() })); expect(db.rpc).not.toHaveBeenCalled();
  });
  it('nunca devolve a chave de acesso do emissor dentro do motivo', async () => {
    db.from.mockReturnValueOnce(readChain({ ...issue, status: 'rejected' }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ erros: [{ codigo: 'X', descricao: 'chave fixture-only-not-a-real-key recusada' }] }))));
    const r = await fiscalTestAction('o1', 'admin', 'consult');
    expect(r.errors.join()).not.toContain('fixture-only-not-a-real-key'); expect(r.errors.join()).toContain('[oculto]');
  });
});
