// The production gate is intentionally independent from payment/stock operations.
export type FiscalEnvironment = 1 | 2;
export function fiscalReference(orderId: string, environment: FiscalEnvironment) {
  return `ultrabrasa-${environment === 1 ? 'prod' : 'homolog'}-${orderId}`;
}
// NFC-e access key: cUF (2), AAMM (4), CNPJ (14), model (2).
// Only the local BA NFC-e flow is supported. Do not accept a 55 or another UF.
export function issuerFromFiscalKey(key: string | null | undefined): string | null {
  if (!key || !/^\d{44}$/.test(key) || key.slice(0,2)!=='29' || key.slice(20,22)!=='65') return null;
  return key.slice(6,20);
}
export function matchesProductionAuthorization(key: string | null | undefined, protocol: string | null | undefined, number: number | string | undefined, expectedIssuer: string | null | undefined): boolean {
  return !!expectedIssuer && /^\d{14}$/.test(expectedIssuer) && issuerFromFiscalKey(key)===expectedIssuer && /^\d{15}$/.test(protocol??'') && /^\d+$/.test(String(number??'')) && Number(number)>0;
}
export function currentFiscalDay(createdAt: number | undefined, now=Date.now()) {
  if (!createdAt || !Number.isFinite(createdAt) || createdAt>now) return false;
  const f=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bahia',year:'numeric',month:'2-digit',day:'2-digit'});
  return f.format(createdAt)===f.format(now);
}
