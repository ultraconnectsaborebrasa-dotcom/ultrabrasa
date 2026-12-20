export const STOCK_EXHAUSTED_MESSAGE = 'Infelizmente, hoje já encerramos nossos atendimentos! ❤️ Nossa demanda foi muito alta e todos os pedidos foram atendidos.\n\nAmanhã estaremos funcionando normalmente. Então, já garanta o seu pedido mais cedo para não ficar sem! 😋\n\nAgradecemos pela compreensão e preferência. Deus abençoe! 🙏';

export const SABBATH_STOCK_EXHAUSTED_MESSAGE = 'Olá! 😊 Estamos fora do horário de atendimento, pois dedicamos o sábado ao descanso e à comunhão com Deus, conforme as Escrituras Sagradas (Êxodo 20:8-11).\n\n**Voltamos sábado à noite** com hambúrgueres, espetinhos e porções. **Domingo teremos nossas deliciosas marmitas com churrasco e entrega grátis!**\n\nAgradecemos a compreensão e desejamos um sábado abençoado! 🙏';

export function stockExhaustedMessage(now = new Date(), regularMessage = STOCK_EXHAUSTED_MESSAGE): string {
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short' }).format(now);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  return weekday === 'Fri' || (weekday === 'Sat' && time < '16:00') ? SABBATH_STOCK_EXHAUSTED_MESSAGE : regularMessage;
}

export function isStockExhaustedJob(key: string): boolean {
  return key.startsWith('stock-exhausted:');
}
