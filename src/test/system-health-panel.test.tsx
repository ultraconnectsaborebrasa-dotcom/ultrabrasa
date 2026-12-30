import {describe,it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {SystemHealthPanel} from '@/components/pdv/SystemHealthPanel';
import {fixture} from './operational-health-fixture';
const mocks=vi.hoisted(()=>({read:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:()=>mocks.read}));
vi.mock('@/lib/operational-health.functions',()=>({getOperationalHealth:vi.fn()}));
vi.mock('@/lib/pdv-cloud',()=>({useSyncStatus:()=> 'live',getPdvSyncMetrics:()=>({full:3,delta:2,fallback:1,saved:2,saveFailures:1,lastSaveChars:900})}));
afterEach(()=>{cleanup();mocks.read.mockReset();});
describe('painel de saúde',()=>{
 it('consulta sob demanda e mostra fila externa separada de entregas ativas',async()=>{
  mocks.read.mockResolvedValue({status:'ok',health:fixture});
  render(<SystemHealthPanel/>);
  await screen.findByText('Fila da integração externa (aptos a tentar)');
  expect(screen.getByText('Entregas ativas')).toBeTruthy();expect(screen.getByText(/2 incrementais · 3 completas · 1 retornos/)).toBeTruthy();expect(mocks.read).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Atualizar diagnóstico'}));
  await waitFor(()=>expect(mocks.read).toHaveBeenCalledTimes(2));
 });
 it('informa configuração ausente sem exibir números fabricados',async()=>{
  mocks.read.mockResolvedValue({status:'not_configured'});render(<SystemHealthPanel/>);
  expect(await screen.findByText(/configuração de diagnóstico do banco ainda não foi instalada/)).toBeTruthy();
  expect(screen.queryByText('Conexões do banco')).toBeNull();
 });
});
