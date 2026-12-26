/** Conservative queue probe: unknown/malformed results ALWAYS run the original recovery. */
export type RecoveryWork = { webhooks: boolean; flows: boolean; push: boolean; service_returns: boolean; jobs: boolean };
const allWork: RecoveryWork = {webhooks:true,flows:true,push:true,service_returns:true,jobs:true};
export function parseRecoveryWork(value: unknown): RecoveryWork {
  if(!value||typeof value!=='object')return {...allWork};
  const row=value as Record<string,unknown>;
  if(Object.keys(allWork).some(k=>typeof row[k]!=='boolean'))return {...allWork};
  return {webhooks:row['webhooks'] as boolean,flows:row['flows'] as boolean,push:row['push'] as boolean,service_returns:row['service_returns'] as boolean,jobs:row['jobs'] as boolean};
}
export async function readRecoveryWork(probe:()=>PromiseLike<{data:unknown;error:unknown}>):Promise<RecoveryWork>{
  try { const result=await probe();return result.error?{...allWork}:parseRecoveryWork(result.data); }
  catch { return {...allWork}; }
}
type RecoveryCallbacks={recoverWebhooks:()=>Promise<unknown>; prepareReturns:()=>Promise<unknown>; processJobs:()=>Promise<unknown>; processFlows:()=>Promise<unknown>; processPush:()=>Promise<unknown>};
/** A recovered webhook or a service return can enqueue new work. Do not use
 * the preliminary probe to skip that dependent work. Existing leases still
 * decide which jobs can run; this helper is never an authorization boundary. */
export async function runRecoveryWork(work:RecoveryWork,callbacks:RecoveryCallbacks) {
  const failures:string[]=[];
  const run=async(name:string,callback:()=>Promise<unknown>)=>{try{await callback();}catch{failures.push(name);}};
  const tasks:Promise<void>[]=[];
  if(work.push||work.webhooks)tasks.push(run('courier push',callbacks.processPush));
  if(work.flows||work.webhooks)tasks.push(run('flows',callbacks.processFlows));
  if(work.webhooks||work.service_returns||work.jobs)tasks.push((async()=>{
    if(work.webhooks)await run('webhook recovery',callbacks.recoverWebhooks);
    if(work.webhooks||work.service_returns)await run('service returns',callbacks.prepareReturns);
    if(work.jobs||work.webhooks||work.service_returns)await run('WhatsApp jobs',callbacks.processJobs);
  })());
  await Promise.all(tasks);
  if(failures.length)throw new Error('Recovery tasks failed: '+failures.join(', '));
}
