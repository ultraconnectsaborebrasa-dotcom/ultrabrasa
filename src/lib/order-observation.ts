/** Catalog checkout stores a legacy ordered prefix in note. Separate it for
 * display/editing without changing the persisted contract or payment parsing. */
export function splitCatalogOrderNote(note: string | null | undefined): { metadata: string[]; observation: string } {
  const raw = note ?? '';
  const parts = raw.trimStart().split(' · ');
  const origin = parts[0]?.trim() ?? '';
  if (!/^(?:Catálogo digital|Marmita do Dia\s*[—–-]\s*card[áa]pio p[úu]blico)\s*[—–-]\s*pedido\s+C\d+$/i.test(origin)) {
    return { metadata: [], observation: raw };
  }
  const metadata = [origin];
  let next = 1;
  if (/^Hor[áa]rio solicitado:\s*\S/i.test(parts[next] ?? '')) metadata.push(parts[next++]!);
  const payment = /^Pagamento na (entrega|retirada) \(pendente\): (Pix|Cr[eé]dito|D[eé]bito|Dinheiro|Cart[ãa]o)$/i.exec(parts[next]?.trim() ?? '');
  if (payment) {
    metadata.push(parts[next++]!);
    if (payment[1]?.toLowerCase() === 'entrega' && /^(?:Cr[eé]dito|D[eé]bito|Cart[ãa]o)$/i.test(payment[2] ?? '') && /^Levar (?:a )?maquininha$/i.test(parts[next]?.trim() ?? '')) metadata.push(parts[next++]!);
    if (payment[2]?.toLowerCase() === 'dinheiro' && /^Troco para R\$\s*\d+(?:[.,]\d{2})?$/i.test(parts[next]?.trim() ?? '')) metadata.push(parts[next++]!);
  }
  // All text after the generated prefix belongs to the customer, even if it
  // mentions a payment, a time or a separator. Do not discard those words.
  return { metadata, observation: parts.slice(next).join(' · ') };
}

/** Preserve the original metadata when editing only customer instructions. */
export function replaceCatalogObservation(original: string | null | undefined, observation: string): string {
  const parsed = splitCatalogOrderNote(original);
  if (parsed.metadata.length && observation === parsed.observation) return original ?? '';
  return [...parsed.metadata, observation.trim()].filter(Boolean).join(' · ');
}

/** Presentation only: never changes the saved note or payment parsing. */
export function customerObservation(note: string | null | undefined): string {
  const catalog = splitCatalogOrderNote(note);
  if (catalog.metadata.length) return catalog.observation.trim();
  return (note ?? '').split(/\s*[·|]\s*|\r?\n/).map(part => part.trim()).filter(part => part &&
    !/^(?:Origem:\s*)?BOT AUTOM[ÁA]TICO[.!]?\s*$/i.test(part) &&
    !/^Pagamento(?: na entrega| na retirada)?\s*(?:\([^)]*\))?\s*:/i.test(part) &&
    !/^Levar (?:a )?maquininha(?:\s+de\s+cart[ãa]o)?[.!]?$/i.test(part) &&
    !/^Marmita do Dia\s*[—–-]\s*card[áa]pio p[úu]blico\s*[—–-]\s*pedido\s+C\d+$/i.test(part)
  ).join(' · ');
}
