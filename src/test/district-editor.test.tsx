import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DistrictEditor } from '@/components/pdv/DistrictEditor';
import { DEFAULT_DISTRICTS } from '@/lib/eunapolis-delivery';
const mock=vi.hoisted(()=>({save:vi.fn(async()=>{}),revision:1}));
vi.mock('@/lib/delivery-district-cloud',async()=>{const mod=await import('@/lib/eunapolis-delivery');return {useDistrictCatalog:()=>({revision:mock.revision,districts:mod.DEFAULT_DISTRICTS}),useSaveDistricts:()=>mock.save};});
describe('Editor administrativo de distritos',()=>{
 afterEach(()=>{cleanup();mock.save.mockClear();mock.revision=1;});
 it('move e salva uma única ocorrência de bairro com revisão',async()=>{
  render(<DistrictEditor onClose={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText('Mover Stela Reis'),{target:{value:'distrito-2'}});
  fireEvent.click(screen.getByRole('button',{name:'Salvar distritos'}));
  const [zones,revision]=mock.save.mock.calls[0] as unknown as [typeof DEFAULT_DISTRICTS,number];
  expect(revision).toBe(1);expect(zones[0]?.neighborhoods).not.toContain('Stela Reis');expect(zones[1]?.neighborhoods).toContain('Stela Reis');
 });
 it('não permite salvar sem a configuração de nuvem',()=>{
  mock.revision=0;render(<DistrictEditor onClose={vi.fn()}/>);
  expect(screen.getByRole('button',{name:'Salvar distritos'})).toBeDisabled();
 });
});
