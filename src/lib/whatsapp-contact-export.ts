export type ExportContact = { phone: string; name: string | null };
export type ContactPage = { contacts: ExportContact[]; nextCursor: string | null };

export async function collectContactPages(read: (cursor: string | null) => Promise<ContactPage>) {
  const contacts: ExportContact[] = [];
  let cursor: string | null = null;
  do {
    const page = await read(cursor);
    contacts.push(...page.contacts);
    if (page.nextCursor !== null && (cursor !== null && page.nextCursor <= cursor)) {
      throw new Error('Não foi possível concluir a lista de contatos. Tente novamente.');
    }
    cursor = page.nextCursor;
  } while (cursor !== null);
  return contacts;
}

function escapeVCard(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

function foldLine(line: string) {
  const encoder = new TextEncoder();
  let output = '', length = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 75) { output += '\r\n '; length = 1; }
    output += char;
    length += size;
  }
  return output;
}

export function buildContactExport(rows: ExportContact[]) {
  const unique = new Map<string, string>();
  let skipped = 0;
  for (const row of rows) {
    let phone = row.phone.replace(/\D/g, '');
    if (phone.length === 10 || phone.length === 11) phone = `55${phone}`;
    // Brazilian mobile numbers may arrive from Meta without the ninth digit.
    if (/^55[1-9]\d[6-9]\d{7}$/.test(phone)) phone = `${phone.slice(0, 4)}9${phone.slice(4)}`;
    const name = row.name?.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
    if (!name || !/^[1-9]\d{9,14}$/.test(phone)) { skipped++; continue; }
    if (!unique.has(phone)) unique.set(phone, name);
  }
  const content = [...unique].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([phone, name]) => [
    'BEGIN:VCARD', 'VERSION:3.0', `FN:${escapeVCard(name)}`, `N:${escapeVCard(name)};;;;`,
    `TEL;TYPE=CELL:+${phone}`, 'END:VCARD',
  ].map(foldLine).join('\r\n')).join('\r\n');
  return { content: content ? `${content}\r\n` : '', count: unique.size, skipped };
}