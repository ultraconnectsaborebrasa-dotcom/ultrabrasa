import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LiveDeliveryMap } from '@/components/pdv/LiveDeliveryMap';

vi.mock('@/lib/delivery-district-cloud',()=>({
  useDistrictCatalog:()=>({districts:[],revision:1}),
  useSaveDistricts:()=>vi.fn(),
}));
afterEach(()=>{cleanup();delete window.google;});

it('a rodinha só chega ao mapa depois de liberar pelo botão e pode ser travada novamente',async()=>{
  const setOptions=vi.fn();
  const map={setOptions,get:()=>12,getZoom:()=>12,setZoom:vi.fn(),setCenter:vi.fn(),addListener:vi.fn(),fitBounds:vi.fn()};
  class Marker {
    addListener=vi.fn();setMap=vi.fn();
  }
  window.google={maps:{
    Map:class {constructor(_element:HTMLElement,options:unknown){setOptions(options);return map;}},
    Marker,Size:class {},Point:class {},
    Rectangle:class {setMap=vi.fn();},
    InfoWindow:class {close=vi.fn();},
    event:{clearInstanceListeners:vi.fn(),removeListener:vi.fn()},
  }};
  render(<LiveDeliveryMap base={{id:1,base_address:'Base',base_latitude:-16.36,base_longitude:-39.58,base_place_id:null}} locations={[]} deliveries={[]} couriers={[]} route={null}/>);
  const enable=screen.getByRole('button',{name:'Liberar zoom do mouse'});
  await waitFor(()=>expect(enable).toBeEnabled());
  expect(setOptions).toHaveBeenCalledWith(expect.objectContaining({scrollwheel:false}));
  const element=screen.getByLabelText('Mapa da base, entregadores e entregas');
  const wheel=vi.fn();
  element.addEventListener('wheel',wheel);
  fireEvent.wheel(element,{deltaY:-100});
  expect(wheel).not.toHaveBeenCalled();
  fireEvent.click(enable);
  expect(setOptions).toHaveBeenLastCalledWith(expect.objectContaining({scrollwheel:true,minZoom:expect.any(Number),restriction:expect.objectContaining({strictBounds:false})}));
  const minimum=setOptions.mock.lastCall?.[0].minZoom;
  expect(minimum).toBeGreaterThan(0);
  fireEvent.wheel(element,{deltaY:-100});
  expect(wheel).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Travar zoom do mouse'}));
  fireEvent.wheel(element,{deltaY:-100});
  expect(wheel).toHaveBeenCalledTimes(1);
  expect(setOptions).toHaveBeenLastCalledWith(expect.objectContaining({scrollwheel:false,minZoom:minimum}));
});