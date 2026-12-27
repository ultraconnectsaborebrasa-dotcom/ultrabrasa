// Preference is local to this browser. No database or account configuration is written.
const KEY='ultrabrasa-pdv-delta-v1';
export function pdvDeltaEnabled():boolean {
 try {return typeof window!=='undefined'&&window.localStorage.getItem(KEY)==='1';} catch{return false;}
}
export function setPdvDeltaEnabled(enabled:boolean):boolean {
 try {
  if(typeof window==='undefined')return false;
  if(enabled)window.localStorage.setItem(KEY,'1');else window.localStorage.removeItem(KEY);
  return pdvDeltaEnabled()===enabled;
 }catch{return false;}
}
