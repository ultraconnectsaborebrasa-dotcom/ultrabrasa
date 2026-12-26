import {createFileRoute} from '@tanstack/react-router';
import {authenticateCronRequest} from '@/integrations/supabase/cron-auth';
import {runAfterResponse} from '@/lib/background';
import {readRecoveryWork,runRecoveryWork} from '@/lib/operations-recovery';
export const Route=createFileRoute('/api/public/whatsapp/process')({server:{handlers:{POST:async({request})=>{
  const invalid=await authenticateCronRequest(request);if(invalid)return invalid;
  await runAfterResponse(request,'WhatsApp processing',async()=>{
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const work=await readRecoveryWork(()=>supabaseAdmin.rpc('ultrabrasa_read_recovery_work_v1' as never));
    await runRecoveryWork(work,{
      recoverWebhooks:async()=>{const {recoverPending}=await import('@/lib/whatsapp.server');await recoverPending(supabaseAdmin,2);},
      prepareReturns:async()=>{const {prepareServiceReturns}=await import('@/lib/whatsapp-automation.server');await prepareServiceReturns(supabaseAdmin);},
      processJobs:async()=>{const {processJobs}=await import('@/lib/whatsapp-automation.server');await processJobs(supabaseAdmin,8);},
      processFlows:async()=>{const {processFlowRuns}=await import('@/lib/whatsapp-flows.server');await processFlowRuns(supabaseAdmin,2);},
      processPush:async()=>{const {processCourierPush}=await import('@/lib/courier-push.server');await processCourierPush();},
    });
  });
  return Response.json({accepted:true},{status:202});
}}}});
