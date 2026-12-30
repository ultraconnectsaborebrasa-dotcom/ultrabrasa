/** Single-flight for public, identical reads. Failed reads are never cached. */
export function createShortReadCache<T>(load:()=>Promise<T>,ttlMs:number,now=Date.now){
  let cached:{value:T;expires:number}|undefined;
  let inFlight:Promise<T>|undefined;
  return function read():Promise<T>{
    if(cached&&now()<cached.expires)return Promise.resolve(cached.value);
    if(inFlight)return inFlight;
    inFlight=Promise.resolve().then(load).then(value=>{
      cached={value,expires:now()+ttlMs};return value;
    }).finally(()=>{inFlight=undefined;});
    return inFlight;
  };
}
