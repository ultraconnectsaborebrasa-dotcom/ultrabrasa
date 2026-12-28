import { useEffect, useState } from 'react';
import { defaultCashierShift, type CashierShift } from './cashier-session';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit',
});

export type CashierBusinessClock = { day: string; shift: CashierShift };

export function cashierBusinessClock(now = new Date()): CashierBusinessClock {
  return { day: dayFormatter.format(now), shift: defaultCashierShift(now) };
}

// Local clock only: no database reads. Reconcile after suspended/background tabs.
export function useCashierBusinessClock(): CashierBusinessClock {
  const [clock, setClock] = useState(cashierBusinessClock);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function sync() {
      clearTimeout(timer);
      const now = new Date();
      const next = cashierBusinessClock(now);
      setClock(previous => previous.day === next.day && previous.shift === next.shift ? previous : next);
      // Align to the next minute, including 16:00 and midnight.
      timer = setTimeout(sync, 60_000 - now.getTime() % 60_000);
    }
    sync();
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return clock;
}
