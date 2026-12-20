import { validCustomerName } from './whatsapp-business';

const token = '{{primeiro_nome}}';

export function robotFirstName(name?: string | null): string {
  const cleaned = (name ?? '').replace(/[^\p{L}\p{M}\s'-]/gu, ' ').trim().replace(/\s+/g, ' ');
  const first = cleaned.split(' ')[0] ?? '';
  return !/\d/.test(name ?? '') && validCustomerName(cleaned) && validCustomerName(first)
    && !/^(cliente|contato|desconhecido|unknown|whatsapp|sem nome)\b/i.test(cleaned) ? first : '';
}

/** Keep the original copy when no valid name is available. */
export function robotMessageTemplate(text: string): string {
  if (!text.trim() || text.includes(token)) return text;
  const greeting = /^(Olá|Oi|Bom dia|Boa tarde|Boa noite)(?=[!,\s])/i;
  if (greeting.test(text)) return text.replace(greeting, `$1, ${token}`);
  return `${token}, ${text.charAt(0).toLocaleLowerCase('pt-BR')}${text.slice(1)}`;
}

export function personalizeRobotMessage(text: string, name?: string | null, automatic = true): string {
  const first = robotFirstName(name);
  if (!text.includes(token)) {
    if (!automatic || !first || !text.trim()) return text;
    // The job processor may already have resolved the name in a native message.
    if (text.startsWith(`${first},`) || new RegExp(`^(Olá|Oi|Bom dia|Boa tarde|Boa noite), ${first}[!,\\s]`, 'i').test(text)) return text;
    return robotMessageTemplate(text).replaceAll(token, first);
  }
  if (first) return text.replaceAll(token, first);
  const result = text.replace(/,\s*\{\{primeiro_nome\}\}/g, '')
    .replace(/^\{\{primeiro_nome\}\}[,!:]?\s*/, '')
    .replace(/\{\{primeiro_nome\}\}[,]?\s*/g, '')
    .replace(/ +([!?,.])/g, '$1').trim();
  return result.charAt(0).toLocaleUpperCase('pt-BR') + result.slice(1);
}