import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CourierQrScanner } from '@/components/pdv/CourierQrScanner';
const mocks = vi.hoisted(() => ({ rpc:vi.fn(), stop:vi.fn(), decode:vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({supabase:{rpc:mocks.rpc}}));
vi.mock('@zxing/browser', () => ({BrowserQRCodeReader:class {decodeFromConstraints = mocks.decode}}));
afterEach(cleanup);
beforeEach(() => {vi.clearAllMocks();mocks.decode.mockImplementation(async (_constraints,_video,callback) => {callback({getText:()=>'UBDEL1:550e8400-e29b-41d4-a716-446655440000'},null,{stop:mocks.stop});return {stop:mocks.stop};});});
describe('leitor do motoboy', () => {
  it('designa automaticamente ao ler, sem repetir a baixa ou pedir confirmação de entrega', async () => {
    mocks.rpc.mockResolvedValue({data:{number:1416,alreadyAssigned:false},error:null});const refresh=vi.fn();
    render(<CourierQrScanner onAssigned={refresh}/>);fireEvent.click(screen.getByRole('button',{name:'Ler QR code da comanda'}));
    expect(await screen.findByText('Pedido #1416 pronto e designado para você.')).toBeVisible();
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('claim_night_delivery_qr',{p_token:'550e8400-e29b-41d4-a716-446655440000'});expect(refresh).toHaveBeenCalledOnce();
  });
  it('lê duas comandas continuamente sem repetir chamadas para o mesmo código', async () => {
    let decode: (decoded: { getText: () => string }) => void = () => {};
    mocks.decode.mockImplementation(async (_c, _v, callback) => {
      decode = callback;
      return { stop: mocks.stop };
    });
    mocks.rpc.mockResolvedValueOnce({data:{number:1416,alreadyAssigned:false},error:null})
      .mockResolvedValueOnce({data:{number:1417,alreadyAssigned:true},error:null});
    const refresh = vi.fn();
    render(<CourierQrScanner onAssigned={refresh}/>);
    fireEvent.click(screen.getByRole('button',{name:'Ler QR code da comanda'}));
    await waitFor(() => expect(mocks.decode).toHaveBeenCalledOnce());
    const first = {getText: () => 'UBDEL1:550e8400-e29b-41d4-a716-446655440000'};
    const second = {getText: () => 'UBDEL1:550e8400-e29b-41d4-a716-446655440001'};
    act(() => { decode(first); decode(first); decode(second); });
    expect(await screen.findByText('Pedido #1416 pronto e designado para você.')).toBeVisible();
    act(() => { decode(first); decode(second); });
    expect(await screen.findByText('Pedido #1417 já está designado para você.')).toBeVisible();
    expect(screen.getByText('2 comandas conferidas')).toBeVisible();
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(mocks.stop).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Finalizar conferência'}));
    expect(mocks.stop).toHaveBeenCalled();
  });

  it('exige nova tentativa explícita após falha de rede', async () => {
    let decode: (decoded: { getText: () => string }) => void = () => {};
    mocks.decode.mockImplementation(async (_c, _v, callback) => {
      decode = callback;
      return { stop: mocks.stop };
    });
    mocks.rpc.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({data:{number:1416,alreadyAssigned:true},error:null});
    const refresh = vi.fn();
    render(<CourierQrScanner onAssigned={refresh}/>);
    fireEvent.click(screen.getByRole('button',{name:'Ler QR code da comanda'}));
    await waitFor(() => expect(mocks.decode).toHaveBeenCalledOnce());
    const code = {getText: () => 'UBDEL1:550e8400-e29b-41d4-a716-446655440000'};
    act(() => decode(code));
    expect(await screen.findByRole('alert')).toHaveTextContent('conexão foi interrompida');
    act(() => decode(code));
    expect(mocks.rpc).toHaveBeenCalledOnce(); expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Tentar ler novamente'}));
    act(() => decode(code));
    expect(await screen.findByText('Pedido #1416 já está designado para você.')).toBeVisible();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('mostra recusa do servidor sem designar nem encerrar entrega', async () => {
    mocks.rpc.mockResolvedValue({data:null,error:{message:'Esta entrega já está designada para outro motoboy'}});const refresh=vi.fn();
    render(<CourierQrScanner onAssigned={refresh}/>);fireEvent.click(screen.getByRole('button',{name:'Ler QR code da comanda'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('outro motoboy');expect(refresh).not.toHaveBeenCalled();
  });
  it('não envia códigos externos ao servidor', async () => {
    mocks.decode.mockImplementation(async (_c,_v,callback)=>{callback({getText:()=>'https://externo.test'},null,{stop:mocks.stop});return {stop:mocks.stop};});
    render(<CourierQrScanner onAssigned={()=>{}}/>);fireEvent.click(screen.getByRole('button',{name:'Ler QR code da comanda'}));
    await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('não é de uma comanda'));expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
