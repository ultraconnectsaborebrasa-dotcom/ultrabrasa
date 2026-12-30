import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DeliveryAddressEditor, parseCustomerLocation } from '@/components/pdv/DeliveryAddressEditor';
import { emptyAddress, emptyDelivery, googleMapsLink, validateDelivery, type DeliveryAddress } from '@/lib/delivery';

const point={latitude:'-16.37',longitude:'-39.58'};
const initial={...emptyAddress(),street:'Rua A',number:'10',neighborhood:'Centro',...point};
function Form(){
 const [address,setAddress]=useState<DeliveryAddress>(initial);
 const [pending,setPending]=useState(false);
 return <><DeliveryAddressEditor address={address} onChange={setAddress} onLocationPendingChange={setPending}/><button disabled={pending||Boolean(validateDelivery({...emptyDelivery(),address}))}>Salvar endereço</button><output data-testid="address">{JSON.stringify(address)}</output></>;
}
const value=()=>JSON.parse(screen.getByTestId('address').textContent??'{}') as DeliveryAddress;

describe('localização explícita do cliente',()=>{
 afterEach(cleanup);
 it.each([
  '-16.37, -39.58',
  'geo:-16.37,-39.58',
  'https://maps.google.com/maps?q=-16.37%2C-39.58',
  'https://www.google.com/maps/search/?api=1&query=-16.37%2C-39.58',
  'https://www.google.com/maps/place/-16.37,-39.58',
  'https://www.google.com/maps/place/Cliente/@-16.1,-39.1,15z/data=!3d-16.37!4d-39.58',
  'https://www.google.com/maps/dir/?api=1&destination=-16.37%2C-39.58',
 ])('lê %s sem consultar serviço externo',input=>expect(parseCustomerLocation(input)).toEqual(point));
 it.each([
  'https://maps.app.goo.gl/abc',
  'https://www.google.com/maps/@-16.37,-39.58,14z',
  'https://www.google.com/maps/place/Cliente/@-16.37,-39.58,14z',
  'https://example.com/maps?q=-16.37,-39.58',
  'https://www.google.com/maps?q=-16.37,-39.58&query=-16.2,-39.1',
  '91,-39.58',
  '-16.37,181',
  '-16.37',
 ])('não adivinha coordenadas de %s',input=>expect(parseCustomerLocation(input)).toBeNull());
 it('corrige endereço e localização na mesma edição e usa o ponto exato na navegação',()=>{
  render(<Form/>);
  fireEvent.change(screen.getByRole('textbox',{name:'Rua'}),{target:{value:'Rua B'}});
  expect(value().latitude).toBe('');
  expect(value().longitude).toBe('');
  fireEvent.change(screen.getByRole('textbox',{name:'Link do Google Maps ou coordenadas'}),{target:{value:'https://maps.google.com/maps?q=-16.38,-39.59'}});
  expect(screen.getByRole('button',{name:'Salvar endereço'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Usar localização'}));
  expect(value()).toEqual({...initial,street:'Rua B',latitude:'-16.38',longitude:'-39.59'});
  expect(new URL(googleMapsLink(value())).searchParams.get('destination')).toBe('-16.38,-39.59');
  expect(screen.getByRole('button',{name:'Salvar endereço'})).not.toBeDisabled();
 });
 it('não sobrescreve um ponto existente com link curto e exige aplicar ou descartar',()=>{
  render(<Form/>);
  fireEvent.change(screen.getByRole('textbox',{name:'Link do Google Maps ou coordenadas'}),{target:{value:'https://maps.app.goo.gl/abc'}});
  fireEvent.click(screen.getByRole('button',{name:'Usar localização'}));
  expect(screen.getByRole('alert')).toHaveTextContent('ponto exato');
  expect(value()).toEqual(initial);
  expect(screen.getByRole('button',{name:'Salvar endereço'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Descartar link'}));
  expect(screen.getByRole('button',{name:'Salvar endereço'})).not.toBeDisabled();
 });
 it('aceita preencher manualmente, rejeita par incompleto e permite remover',()=>{
  render(<Form/>);
  fireEvent.click(screen.getByRole('button',{name:'Remover localização'}));
  fireEvent.change(screen.getByRole('textbox',{name:'Latitude'}),{target:{value:'-16.38'}});
  expect(screen.getByRole('button',{name:'Salvar endereço'})).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox',{name:'Longitude'}),{target:{value:'-39.59'}});
  expect(screen.getByRole('button',{name:'Salvar endereço'})).not.toBeDisabled();
  fireEvent.change(screen.getByRole('textbox',{name:'Complemento'}),{target:{value:'Casa azul'}});
  expect(value()).toMatchObject({complement:'Casa azul',latitude:'-16.38',longitude:'-39.59'});
 });
});
