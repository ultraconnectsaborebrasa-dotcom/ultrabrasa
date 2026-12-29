import { describe, expect, it, vi } from 'vitest';
import { installPdvBackGuard } from '@/lib/pdv-back-guard';
describe('proteção do PDV autenticado',()=>{
  it('restaura a mesma entrada a cada Voltar e libera a navegação após sair',()=>{
    window.history.replaceState({ __TSR_index:0 },'','/');
    const notify=vi.fn(), downstream=vi.fn();
    const cleanup=installPdvBackGuard(notify);
    window.addEventListener('popstate',downstream);
    const state=window.history.state;
    for(let n=0;n<5;n++){
      window.history.replaceState({__TSR_index:0},'','/auth');
      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(window.location.pathname).toBe('/');
      expect(window.history.state).toEqual(state);
    }
    expect(notify).toHaveBeenCalledTimes(5);
    expect(downstream).not.toHaveBeenCalled();
    cleanup();
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(downstream).toHaveBeenCalledOnce();
    window.removeEventListener('popstate',downstream);
  });
});
