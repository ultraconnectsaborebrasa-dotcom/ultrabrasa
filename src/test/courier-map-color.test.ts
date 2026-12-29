import { describe,it,expect } from 'vitest';
import { courierMapColor } from '../lib/courier-map-color';
describe('cor estável do entregador',()=>{
 it('é estável por identificador independentemente da ordem',()=>{const a=courierMapColor('courier-a'),b=courierMapColor('courier-b');expect(a).not.toBe(b);expect(courierMapColor('courier-a')).toBe(a);});
});it('respeita uma cor configurada e volta à automática quando removida ou inválida',()=>{
 expect(courierMapColor('courier-a','#AA2200')).toBe('#aa2200');
 expect(courierMapColor('courier-a',null)).toBe(courierMapColor('courier-a'));
 expect(courierMapColor('courier-a','red')).toBe(courierMapColor('courier-a'));
});
