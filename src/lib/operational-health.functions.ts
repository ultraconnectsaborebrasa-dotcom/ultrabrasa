import {createServerFn} from '@tanstack/react-start';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {readAdminOperationalHealth} from './operational-health';
export const getOperationalHealth=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>
  readAdminOperationalHealth(
    ()=>context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}),
    async()=>{const {supabaseAdmin}=await import('@/integrations/supabase/client.server');return supabaseAdmin.rpc('ultrabrasa_read_operational_health_v1' as never);},
  )
);
