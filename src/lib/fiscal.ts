export type FiscalStatus = 'provisional' | 'pending' | 'validated';
export type FiscalProfile = {
  product_id: string; product_name: string; supply_type: 'own' | 'resale';
  ncm: string | null; cest: string | null; cfop: string | null; csosn: string | null;
  pis_cst?: string | null; cofins_cst?: string | null;
  origin: string; status: FiscalStatus; notes: string; updated_at?: string; updated_by_name?: string | null;
};
export const FISCAL_STATUS_LABELS: Record<FiscalStatus, string> = { provisional: 'Provisório', pending: 'Pendente de revisão', validated: 'Validado pelo contador' };
export type FiscalTemplate = { id: string; label: string; supply_type: 'own' | 'resale'; ncm: string; cest: string; cfop: string; csosn: string; notes: string };
// Modelos da configuração provisória enviada pela loja. Só preenchem o formulário quando o administrador escolhe; nunca são aplicados sozinhos.
export const FISCAL_TEMPLATES: FiscalTemplate[] = [
  { id: 'marmita', label: 'Marmita (fabricação própria)', supply_type: 'own', ncm: '21069090', cest: '', cfop: '5101', csosn: '102', notes: 'NCM e CSOSN provisórios.' },
  { id: 'coxinha', label: 'Coxinha (revenda)', supply_type: 'resale', ncm: '16023290', cest: '', cfop: '5102', csosn: '102', notes: 'NCM provisório; CEST pendente.' },
  { id: 'empada', label: 'Empada / Enroladinho (revenda)', supply_type: 'resale', ncm: '19059090', cest: '', cfop: '5102', csosn: '102', notes: 'NCM provisório; CEST pendente.' },
  { id: 'risole', label: 'Risole bovino (revenda)', supply_type: 'resale', ncm: '16025000', cest: '', cfop: '5102', csosn: '102', notes: 'NCM provisório, válido se recheio bovino.' },
  { id: 'salgado', label: 'Quibe / Pastel / Pizza (revenda)', supply_type: 'resale', ncm: '', cest: '', cfop: '5102', csosn: '102', notes: 'NCM pendente de validação.' },
  { id: 'pet', label: 'Refrigerante PET sem ST', supply_type: 'resale', ncm: '22021000', cest: '', cfop: '5102', csosn: '102', notes: 'CEST 03.010.01 a validar. Com ST retido: CFOP 5405 e CSOSN 500.' },
  { id: 'lata', label: 'Refrigerante lata sem ST', supply_type: 'resale', ncm: '22021000', cest: '', cfop: '5102', csosn: '102', notes: 'CEST 03.010.02 a validar. Com ST retido: CFOP 5405 e CSOSN 500.' },
  { id: 'vidro', label: 'Refrigerante vidro sem ST', supply_type: 'resale', ncm: '22021000', cest: '', cfop: '5102', csosn: '102', notes: 'CEST 03.010.00 a validar. Com ST retido: CFOP 5405 e CSOSN 500.' },
];
const digits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');
export function fiscalFieldErrors(p: Pick<FiscalProfile, 'ncm' | 'cest' | 'cfop' | 'csosn' | 'status'>): string[] {
  const e: string[] = [];
  const check = (v: string | null, n: number, name: string) => { const d = digits(v); if (d && d.length !== n) e.push(`${name} deve ter ${n} dígitos.`); };
  check(p.ncm, 8, 'NCM'); check(p.cest, 7, 'CEST'); check(p.cfop, 4, 'CFOP'); check(p.csosn, 3, 'CSOSN');
  if (p.status === 'validated' && (!digits(p.ncm) || !digits(p.cfop) || !digits(p.csosn))) e.push('Para validar, preencha NCM, CFOP e CSOSN conferidos pelo contador.');
  return e;
}
/** Só um cadastro marcado como validado pode ir para emissão; códigos preenchidos não bastam. */
export function canIssueInvoice(p: Pick<FiscalProfile, 'status' | 'ncm' | 'cfop' | 'csosn'> | null | undefined): boolean {
  return !!p && p.status === 'validated' && fiscalFieldErrors({ ...p, cest: null }).length === 0;
}
