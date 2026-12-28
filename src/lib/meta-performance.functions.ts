import {createServerFn} from '@tanstack/react-start';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {readAdminMetaPerformance} from './meta-performance';

export const getMetaPerformance=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>
  readAdminMetaPerformance(
    ()=>context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}),
    async()=>{const {supabaseAdmin}=await import('@/integrations/supabase/client.server');return supabaseAdmin.rpc('ultrabrasa_read_meta_performance_v1' as never);},
  )
);
