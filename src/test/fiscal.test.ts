import { describe, expect, it } from 'vitest';
import { canIssueInvoice, fiscalFieldErrors } from '@/lib/fiscal';
describe('cadastro fiscal', () => {
  it('provisório com códigos completos não libera emissão', () => {
    expect(canIssueInvoice({ status: 'provisional', ncm: '21069090', cfop: '5101', csosn: '102' })).toBe(false);
  });
  it('validado com códigos completos libera emissão', () => {
    expect(canIssueInvoice({ status: 'validated', ncm: '21069090', cfop: '5101', csosn: '102' })).toBe(true);
  });
  it('sem cadastro não libera emissão', () => { expect(canIssueInvoice(null)).toBe(false); });
  it('não deixa validar sem NCM', () => {
    expect(fiscalFieldErrors({ status: 'validated', ncm: '', cest: '', cfop: '5102', csosn: '102' }).length).toBe(1);
  });
  it('rejeita NCM com tamanho errado', () => {
    expect(fiscalFieldErrors({ status: 'provisional', ncm: '2106', cest: null, cfop: null, csosn: null })).toContain('NCM deve ter 8 dígitos.');
  });
});
