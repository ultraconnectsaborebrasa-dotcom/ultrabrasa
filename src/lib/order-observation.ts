/** Presentation only: never changes the saved note or payment parsing. */
export function customerObservation(note: string | null | undefined): string {
  return (note ?? '').split(/\s*[·|]\s*|\r?\n/).map(part => part.trim()).filter(part => part &&
    !/^(?:Origem:\s*)?BOT AUTOM[ÁA]TICO[.!]?\s*$/i.test(part) &&
    !/^Pagamento(?: na entrega)?\s*(?:\([^)]*\))?\s*:/i.test(part) &&
    !/^Levar (?:a )?maquininha(?:\s+de\s+cart[ãa]o)?[.!]?$/i.test(part) &&
    !/^Marmita do Dia\s*[—–-]\s*card[áa]pio p[úu]blico\s*[—–-]\s*pedido\s+C\d+$/i.test(part)
  ).join(' · ');
}