import { describe, expect, it } from 'vitest';
import { confirmedThisTurn } from '@/lib/whatsapp-confirmed-turn.server';

type Row={phone:string;order_confirmed_at?:string;status?:string;updated_at?:string};
const now=new Date('2026-12-15T15:27:00Z');
function fixture(conversations:Row[]=[],requests:Row[]=[],error=false) {
  const queriedPhones:string[][]=[];
  const db={from(table:string){
    let rows=table==='whatsapp_conversations'?conversations:requests;
    const q={select:()=>q,limit:()=>q,
      in:(_key:string,phones:string[])=>{queriedPhones.push(phones);rows=rows.filter(r=>phones.includes(r.phone));return q;},
      eq:(_key:string,status:string)=>{rows=rows.filter(r=>r.status===status);return q;},
      gte:(key:'order_confirmed_at'|'updated_at',since:string)=>{rows=rows.filter(r=>Date.parse(r[key]??'')>=Date.parse(since));return q;},
      then:(resolve:(v:unknown)=>unknown)=>Promise.resolve({data:rows,error:error?{message:'Leitura indisponível'}:null}).then(resolve)};
    return q;
  }};
  return {db:db as unknown as Parameters<typeof confirmedThisTurn>[0],queriedPhones};
}
describe('Pedido confirmado no turno com telefones equivalentes',()=>{
  it.each([
    ['557381291386','5573981291386'],
    ['5573981291386','557381291386'],
  ])('bloqueia %s quando a confirmação foi registrada em %s',async(phone,other)=>{
    const f=fixture([{phone:other,order_confirmed_at:'2026-12-15T15:20:35Z'}]);
    expect(await confirmedThisTurn(f.db,phone,now)).toBe(true);
    expect(f.queriedPhones[0]).toEqual([phone,other]);
  });
  it('caso Elza C1497: confirmado com nono dígito bloqueia a mensagem sem ele no mesmo almoço',async()=>{
    const f=fixture([{phone:'5573999960702',order_confirmed_at:'2026-12-15T14:29:29Z'}]);
    expect(await confirmedThisTurn(f.db,'557399960702',new Date('2026-12-15T15:37:00Z'))).toBe(true);
  });
  it('mantém bloqueio mesmo se finalizar atendimento apagou a data da conversa',async()=>{
    const f=fixture([], [{phone:'5573981291386',status:'accepted',updated_at:'2026-12-15T15:20:44Z'}]);
    expect(await confirmedThisTurn(f.db,'557381291386',now)).toBe(true);
  });
  it('não bloqueia outro cliente',async()=>{
    const f=fixture([{phone:'5573981654592',order_confirmed_at:'2026-12-15T15:20:35Z'}]);
    expect(await confirmedThisTurn(f.db,'557381291386',now)).toBe(false);
  });
  it('permite que a proteção de turno expire no próximo expediente',async()=>{
    const f=fixture([{phone:'5573981291386',order_confirmed_at:'2026-12-15T15:20:35Z'}],[{phone:'5573981291386',status:'accepted',updated_at:'2026-12-15T15:20:44Z'}]);
    expect(await confirmedThisTurn(f.db,'557381291386',new Date('2026-12-15T19:00:00Z'))).toBe(false);
  });
  it('pedido recusado não é confirmação',async()=>{
    const f=fixture([],[{phone:'5573981291386',status:'rejected',updated_at:'2026-12-15T15:20:44Z'}]);
    expect(await confirmedThisTurn(f.db,'557381291386',now)).toBe(false);
  });
  it('falha de leitura interrompe envio em vez de assumir ausência de pedido',async()=>{
    const f=fixture([],[],true);
    await expect(confirmedThisTurn(f.db,'557381291386',now)).rejects.toThrow('Leitura indisponível');
  });
});