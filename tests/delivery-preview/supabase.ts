import {operations} from './fixture';
export const supabase={rpc:async(name:string)=>({data:name==='read_courier_operations'?operations:{orders:[],methods:[]},error:null}),channel:()=>({on:()=>({subscribe:()=>({})})}),removeChannel:()=>{}};
