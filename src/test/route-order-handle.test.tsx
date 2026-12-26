import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moveRouteStop, RouteOrderHandle } from '@/components/pdv/RouteOrderHandle';

describe('shared route drag handle', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  it('moves by position without changing the other stops', () => {
    expect(moveRouteStop(['a','b','c','d'], 'a', 'c')).toEqual(['b','c','a','d']);
    expect(moveRouteStop(['a','b','c','d'], 'd', 'a')).toEqual(['d','a','b','c']);
    expect(moveRouteStop(['a','b'], 'a', 'other')).toBeNull();
  });
  it('saves once on pointer release, not on move, and keeps the original expected order', () => {
    const onReorder = vi.fn(async () => true);
    render(<div><div data-order-scope="r" data-route-stop="a"><RouteOrderHandle id="a" number={1} scope="r" ids={['a','b']} disabled={false} onReorder={onReorder}/></div><div data-order-scope="r" data-route-stop="b">Destino</div></div>);
    const button = screen.getByRole('button', {name:'Reordenar pedido #1'});
    const target = screen.getByText('Destino');
    Object.defineProperty(button,'setPointerCapture',{configurable:true,value:vi.fn()});
    const original=Object.getOwnPropertyDescriptor(document,'elementFromPoint');
    Object.defineProperty(document,'elementFromPoint',{configurable:true,value:()=>target});
    const pointer=(type:string,y:number)=>{
      const event=new MouseEvent(type,{bubbles:true,clientX:10,clientY:y,button:0});
      Object.defineProperties(event,{pointerId:{value:1},isPrimary:{value:true}});
      fireEvent(button,event);
    };
    try {
      pointer('pointerdown',10); pointer('pointermove',100);
      expect(onReorder).not.toHaveBeenCalled();
      pointer('pointerup',100);
      expect(onReorder).toHaveBeenCalledOnce();
      expect(onReorder).toHaveBeenCalledWith('r',['a','b'],['b','a']);
      pointer('pointerdown',10); pointer('pointermove',100); pointer('pointercancel',100); pointer('pointerup',100);
      expect(onReorder).toHaveBeenCalledOnce();
    } finally {
      if(original)Object.defineProperty(document,'elementFromPoint',original);
      else Reflect.deleteProperty(document,'elementFromPoint');
    }
  });
});
