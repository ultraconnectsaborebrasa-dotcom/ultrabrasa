import { describe,it,expect } from 'vitest';
import { courierMapColor } from '../lib/courier-map-color';
describe('cor estável do entregador',()=>{
 it('é estável por identificador independentemente da ordem',()=>{const a=courierMapColor('courier-a'),b=courierMapColor('courier-b');expect(a).not.toBe(b);expect(courierMapColor('courier-a')).toBe(a);});
});