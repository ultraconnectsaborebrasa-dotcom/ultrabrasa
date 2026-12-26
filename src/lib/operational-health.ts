import {z} from 'zod';
const count=z.number().int().nonnegative();
const nullableCount=count.nullable();
export const operationalHealthSchema=z.object({
  checked_at:z.string(),
  database:z.object({connections:nullableCount,max_connections:count,size_bytes:nullableCount,cache_pct:z.number().min(0).max(100).nullable(),commits:nullableCount,rollbacks:nullableCount,stats_reset:z.string().nullable()}).nullable(),
  pdv:z.object({revision:count,updated_at:z.string()}).nullable(),
  queues:z.object({
    whatsapp_due:count,whatsapp_unresolved:count,webhooks_due:count,flows_due:count,flows_unresolved:count,
    push_pending:count,push_unresolved:count,external_due:count,receipts_pending:count,deliveries_active:count,
  }),
  robot:z.object({account_state:z.string(),auto_reply_enabled:z.boolean()}).nullable(),
});
export type OperationalHealth=z.infer<typeof operationalHealthSchema>;
export type HealthResult={status:'ok';health:OperationalHealth}|{status:'not_configured'|'unavailable'};
/** The read closure can use privileged access, but is never invoked without a fresh admin check. */
export async function readAdminOperationalHealth(
  checkAdmin:()=>PromiseLike<{data:unknown;error:unknown}>,
  read:()=>PromiseLike<{data:unknown;error:unknown}>,
):Promise<HealthResult>{
  const role=await checkAdmin();
  if(role.error||role.data!==true)throw new Error('Somente o administrador');
  try {
    const result=await read();
    if(result.error){
      const code=(result.error as {code?:string}).code;
      return {status:code==='PGRST202'||code==='42883'?'not_configured':'unavailable'};
    }
    const health=operationalHealthSchema.safeParse(result.data);
    return health.success?{status:'ok',health:health.data}:{status:'unavailable'};
  }catch{return {status:'unavailable'};}
}
