import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor, fireEvent, screen } from '@testing-library/react';
import { CourierLocationSharing } from '@/components/pdv/CourierLocationSharing';
const { rpc, data, createPair }=vi.hoisted(()=>({rpc:vi.fn().mockResolvedValue({error:null}),createPair:vi.fn().mockImplementation(()=>Promise.resolve({code:'a'.repeat(32),expiresAt:Date.now()+300000})),data:{current_courier_id:'courier',locations:[],time_entries:[{courier_id:'courier',exit_at:null}]}}));
vi.mock('@tanstack/react-query',()=>({useQuery:()=>({data,error:null})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
vi.mock('@/lib/android-device.functions',()=>({createAndroidDevicePair:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:()=>createPair}));
afterEach(()=>{cleanup();localStorage.clear();vi.clearAllMocks();vi.unstubAllGlobals();data.time_entries=[{courier_id:'courier',exit_at:null}];});
function gps(){const get=vi.fn((success:(position:unknown)=>void)=>success({timestamp:Date.now(),coords:{latitude:-16,longitude:-39,accuracy:10}}));const watch=vi.fn(()=>1);Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:get,watchPosition:watch,clearWatch:vi.fn()}});return {get,watch};}
describe('Localização ao abrir o aplicativo',()=>{
 it('ativa o Android atualizado sem copiar código, mesmo antes do ponto',async()=>{
  data.time_entries=[];const {get,watch}=gps();const assign=vi.fn();
  vi.stubGlobal('navigator',{geolocation:navigator.geolocation,userAgent:'UltraconnectEntregas/1.7'});
  vi.stubGlobal('window',{...window,document,location:{assign}});
  const view=render(<CourierLocationSharing/>);
  await waitFor(()=>expect(assign).toHaveBeenCalledWith('/android-login#courier-device='+'a'.repeat(32)+'&activate=0'));
  expect(createPair).toHaveBeenCalledOnce();expect(get).not.toHaveBeenCalled();expect(watch).not.toHaveBeenCalled();
  view.rerender(<CourierLocationSharing/>);expect(createPair).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button',{name:'Copiar código'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Ativar localização'}));
  await waitFor(()=>expect(assign).toHaveBeenCalledWith('/android-login#courier-device='+'a'.repeat(32)+'&activate=1'));
  fireEvent.click(screen.getByRole('button',{name:'Desativar GPS'}));
  expect(assign).toHaveBeenCalledWith('/android-login#courier-gps=pause');
  await waitFor(()=>expect(rpc).toHaveBeenCalledWith('disable_courier_location'));
  view.unmount();expect(assign).toHaveBeenCalledWith('/android-login#courier-gps=stop');
 });
 it('permite tentar novamente após falha de conexão automática',async()=>{
  const assign=vi.fn();createPair.mockRejectedValueOnce(new Error('offline'));
  vi.stubGlobal('navigator',{userAgent:'UltraconnectEntregas/1.7'});vi.stubGlobal('window',{...window,document,location:{assign}});
  render(<CourierLocationSharing/>);
  await screen.findByText('Não foi possível conectar. Confira a internet e toque em Ativar localização.');
  expect(assign).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Ativar localização'}));
  await waitFor(()=>expect(assign).toHaveBeenCalledWith('/android-login#courier-device='+'a'.repeat(32)+'&activate=1'));
 });
 it('versões antigas orientam atualização e não enviam vínculo incompatível',async()=>{
  vi.stubGlobal('navigator',{userAgent:'UltraconnectEntregas/1.6'});render(<CourierLocationSharing/>);
  await screen.findByText('Instale a versão atualizada do aplicativo para ativar a localização automaticamente, sem copiar códigos.');
  expect(createPair).not.toHaveBeenCalled();expect(screen.queryByRole('button',{name:'Copiar código'})).not.toBeInTheDocument();
 });
 it('solicita permissão sem depender de abrir o mapa',async()=>{const {get}=gps();render(<CourierLocationSharing/>);await waitFor(()=>expect(get).toHaveBeenCalledOnce());});
 it('respeita compartilhamento desativado pelo entregador',async()=>{localStorage.setItem('courier-gps-courier','off');const {get,watch}=gps();render(<CourierLocationSharing/>);await screen.findByText('Localização desativada por você.');expect(get).not.toHaveBeenCalled();expect(watch).not.toHaveBeenCalled();});
 it('desativar remove a posição compartilhada',async()=>{gps();render(<CourierLocationSharing/>);await screen.findByRole('button',{name:'Desativar'});fireEvent.click(screen.getByRole('button',{name:'Desativar'}));await waitFor(()=>expect(rpc).toHaveBeenCalledWith('disable_courier_location'));expect(localStorage.getItem('courier-gps-courier')).toBe('off');});
 it('no Android nativo não duplica aquisição de GPS pelo navegador e permite desativar pelo servidor',async()=>{const {get,watch}=gps();vi.stubGlobal('navigator',{geolocation:navigator.geolocation,userAgent:'UltraconnectEntregas/1.2'});render(<CourierLocationSharing/>);const disable=await screen.findByRole('button',{name:'Desativar GPS'});expect(get).not.toHaveBeenCalled();expect(watch).not.toHaveBeenCalled();fireEvent.click(disable);await waitFor(()=>expect(rpc).toHaveBeenCalledWith('disable_courier_location'));});
 it('começa automaticamente quando o ponto abre, sem coletar antes',async()=>{data.time_entries=[];const {get,watch}=gps();const view=render(<CourierLocationSharing/>);await screen.findByRole('button',{name:'Desativar'});expect(get).not.toHaveBeenCalled();expect(watch).not.toHaveBeenCalled();data.time_entries=[{courier_id:'courier',exit_at:null}];view.rerender(<CourierLocationSharing/>);await waitFor(()=>expect(rpc).toHaveBeenCalledWith('update_courier_location',expect.objectContaining({p_latitude:-16})));});
 it('recupera envio com falha ao voltar a conexão e pede posição nova',async()=>{rpc.mockResolvedValueOnce({error:{message:'offline'}});const {get}=gps();render(<CourierLocationSharing/>);await screen.findByText('Sem conexão com a loja. Tentando reconectar automaticamente…');fireEvent(window,new Event('online'));await screen.findByText(/GPS compartilhado às/);expect(get).toHaveBeenCalledTimes(2);expect(rpc.mock.calls.filter(call=>call[0]==='update_courier_location')).toHaveLength(2);});
 it('não envia posições antigas como localização ao vivo',async()=>{const {get}=gps();get.mockImplementation(success=>success({timestamp:Date.now()-120000,coords:{latitude:-16,longitude:-39,accuracy:10}}));render(<CourierLocationSharing/>);await waitFor(()=>expect(get).toHaveBeenCalledOnce());expect(rpc).not.toHaveBeenCalled();});
});