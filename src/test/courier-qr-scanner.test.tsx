import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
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
