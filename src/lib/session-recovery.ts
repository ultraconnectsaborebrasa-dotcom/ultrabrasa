import { supabase } from '@/integrations/supabase/client';

// Mobile browsers suspend timers while locked. Resume SDK refresh, never sign out
// or restore a revoked token ourselves, and serialize competing resume events.
export function watchSessionRecovery() {
  let active = true;
  let running = false;
  async function resume() {
    if (!active || running || document.visibilityState !== 'visible' || !navigator.onLine) return;
    running = true;
    try {
      supabase.auth.startAutoRefresh();
      await supabase.auth.getSession();
    } catch { /* Temporary connectivity failures must not clear a session. */ }
    finally { running = false; }
  }
  const onResume = () => { void resume(); };
  window.addEventListener('focus', onResume);
  window.addEventListener('online', onResume);
  document.addEventListener('visibilitychange', onResume);
  onResume();
  return () => {
    active = false;
    window.removeEventListener('focus', onResume);
    window.removeEventListener('online', onResume);
    document.removeEventListener('visibilitychange', onResume);
  };
}