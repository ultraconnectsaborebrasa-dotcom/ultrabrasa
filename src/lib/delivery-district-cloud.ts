import { useEffect, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { DEFAULT_DISTRICTS, setDistrictCatalog, validateDistricts, type DeliveryDistrict } from './eunapolis-delivery';
type Config = { revision: number; districts: DeliveryDistrict[] };
const listeners=new Set<()=>void>();
let current: Config={revision:0,districts:DEFAULT_DISTRICTS};
function apply(config:Config){if(current===config)return;setDistrictCatalog(config.districts);current=config;listeners.forEach(fn=>fn());}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
const fallback=current;
export function useDistrictCatalog(){return useSyncExternalStore(subscribe,()=>current,()=>fallback);}
export function useDistrictSync(enabled=true){
 const q=useQuery({queryKey:['delivery-district-config'],enabled,queryFn:async()=>{
  const {data,error}=await supabase.rpc('read_delivery_district_config' as never);
  if(error)throw new Error(error.message);
  const config=data as unknown as Config;
  if(!config||!Number.isSafeInteger(config.revision))throw new Error('Configuração indisponível');
  validateDistricts(config.districts);return config;
 },staleTime:60000,refetchInterval:60000,refetchIntervalInBackground:false,retry:false});
 useEffect(()=>{if(enabled&&q.data)apply(q.data);},[enabled,q.data]);
 return q;
}
export function useSaveDistricts(){
 const client=useQueryClient();
 return async (districts:DeliveryDistrict[],revision:number)=>{
  validateDistricts(districts);
  if(!revision)throw new Error('A configuração na nuvem ainda não está disponível.');
  const {data,error}=await supabase.rpc('save_delivery_district_config' as never,{p_revision:revision,p_districts:districts} as never);
  if(error)throw new Error(error.message);
  const config=data as unknown as Config;
  apply(config);client.setQueryData(['delivery-district-config'],config);
 };
}
export function resetDistrictCatalog(){apply(fallback);}
