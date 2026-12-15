export type TeamSettlementKind = 'consumption' | 'debt' | 'credit' | 'shift';
export type TeamSettlementPerson = { key: string; name: string; label: string };
export type TeamSettlementRow = {
  id: string; source: 'entry' | 'shift'; person_key: string; person_name: string;
  entry_date: string; kind: TeamSettlementKind; description: string; amount: number;
  settled_amount: number; pending: number; cancelled: boolean; open_shift: boolean;
  audit: { action: string; at: string; actor_name?: string; reason?: string; settled?: number; amount?: number }[];
};
export type TeamSettlementData = {
  people: TeamSettlementPerson[]; rows: TeamSettlementRow[]; count: number;
  totals: { owed: number; receivable: number; paid: number; received: number };
};
export const TEAM_ENTRY_LABELS: Record<TeamSettlementKind, string> = {
  consumption: 'Consumo', debt: 'Outra pendência', credit: 'Valor a pagar', shift: 'Turno',
};
export function settlementAmount(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount <= 9999999999 ? amount : null;
}
export function teamEntrySignedAmount(kind: TeamSettlementKind, amount: number) {
  return kind === 'consumption' || kind === 'debt' ? -Math.abs(Number(amount)) : Number(amount);
}
export function teamEntryStatus(row: Pick<TeamSettlementRow, 'cancelled' | 'open_shift' | 'amount' | 'settled_amount'>) {
  if (row.cancelled) return 'Cancelado';
  if (row.open_shift) return 'Turno aberto';
  if (Number(row.settled_amount) >= Number(row.amount)) return 'Quitado';
  return Number(row.settled_amount) > 0 ? 'Parcial' : 'Pendente';
}