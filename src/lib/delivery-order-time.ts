const orderClock = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function deliveryOrderTime(createdAt: string, now: number) {
  const timestamp = Date.parse(createdAt);
  if (!Number.isFinite(timestamp)) return null;
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  const hours = Math.floor(minutes / 60);
  const elapsed = minutes < 1 ? 'menos de 1 min' : hours > 0 ? `${hours}h ${minutes % 60}min` : `${minutes} min`;
  return { clock: orderClock.format(timestamp), elapsed };
}