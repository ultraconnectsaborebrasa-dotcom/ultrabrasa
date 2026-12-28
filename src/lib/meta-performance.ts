import {z} from 'zod';
const count=z.number().int().nonnegative();
const row=z.object({ad_id:z.string().regex(/^(?:[0-9]{1,30}|SEM_ASSOCIACAO)$/),referrals:count,unique_contacts:count,associated_paid_orders:count,associated_paid_amount:z.number().finite()});
export const metaPerformanceSchema=z.object({start_at:z.string().datetime({offset:true}),end_at:z.string().datetime({offset:true}),rows:z.array(row)});
export type MetaPerformance=z.infer<typeof metaPerformanceSchema>;
export type MetaPerformanceResult={status:'ok';report:MetaPerformance}|{status:'not_configured'|'unavailable'};
export async function readAdminMetaPerformance(
  checkAdmin:()=>PromiseLike<{data:unknown;error:unknown}>,
  read:()=>PromiseLike<{data:unknown;error:unknown}>,
):Promise<MetaPerformanceResult>{
  const role=await checkAdmin();
  if(role.error||role.data!==true)throw new Error('Somente o administrador');
  try{
    const result=await read();
    if(result.error){
      const code=(result.error as {code?:string}).code;
      return {status:code==='PGRST202'||code==='42883'?'not_configured':'unavailable'};
    }
    const parsed=metaPerformanceSchema.safeParse(result.data);
    return parsed.success?{status:'ok',report:parsed.data}:{status:'unavailable'};
  }catch{return {status:'unavailable'};}
}
export function adMetrics(spendText:string,orders:number,revenue:number){
  const normalized=spendText.trim().replace(',','.');
  const spend=/^\d+(?:\.\d{1,2})?$/.test(normalized)?Number(normalized):NaN;
  if(!Number.isFinite(spend)||spend<0)return {spend:null,costPerOrder:null,returnRatio:null};
  return {spend,costPerOrder:orders>0?spend/orders:null,returnRatio:spend>0?revenue/spend:null};
}
