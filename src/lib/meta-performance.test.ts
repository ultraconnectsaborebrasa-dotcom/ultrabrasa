import {describe,expect,it,vi} from 'vitest';
import {adMetrics,readAdminMetaPerformance,metaPerformanceSchema} from './meta-performance';
const fake={start_at:'2026-01-01T03:00:00+00:00',end_at:'2026-01-08T03:00:00+00:00',rows:[{ad_id:'101',referrals:3,unique_contacts:2,associated_paid_orders:2,associated_paid_amount:50}]};
describe('Meta performance',()=>{
  it('blocks nonadmin and does not read privileged data',async()=>{
    const read=vi.fn(async()=>({data:fake,error:null}));
    await expect(readAdminMetaPerformance(async()=>({data:false,error:null}),read)).rejects.toThrow('Somente o administrador');
    expect(read).not.toHaveBeenCalled();
  });
  it('fails closed on role errors',async()=>{
    const read=vi.fn(async()=>({data:fake,error:null}));
    await expect(readAdminMetaPerformance(async()=>({data:true,error:new Error()}),read)).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });
  it('returns only parsed fields',async()=>{
    const result=await readAdminMetaPerformance(async()=>({data:true,error:null}),async()=>({data:{...fake,secret:'x'},error:null}));
    expect(result).toEqual({status:'ok',report:fake});
    expect(metaPerformanceSchema.safeParse({...fake,rows:[{...fake.rows[0],ad_id:'bad'}]}).success).toBe(false);
  });
  it('distinguishes unavailable migration and bad response',async()=>{
    const admin=async()=>({data:true,error:null});
    expect(await readAdminMetaPerformance(admin,async()=>({data:null,error:{code:'PGRST202'}}))).toEqual({status:'not_configured'});
    expect(await readAdminMetaPerformance(admin,async()=>({data:null,error:null}))).toEqual({status:'unavailable'});
  });
  it('never fabricates spend or divides by zero',()=>{
    expect(adMetrics('',2,50)).toEqual({spend:null,costPerOrder:null,returnRatio:null});
    expect(adMetrics('0',2,50)).toEqual({spend:0,costPerOrder:0,returnRatio:null});
    expect(adMetrics('10,50',2,50)).toEqual({spend:10.5,costPerOrder:5.25,returnRatio:50/10.5});
    expect(adMetrics('10',0,0)).toEqual({spend:10,costPerOrder:null,returnRatio:0});
    expect(adMetrics('-1',1,1).spend).toBeNull();
  });
});
