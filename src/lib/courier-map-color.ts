// Derivação determinística do identificador; não depende do nome nem do ordenamento.
export function courierMapColor(id:string){
 let hash=2166136261;
 for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619);
 const hue=(hash>>>0)%360;
 return `hsl(${hue}, 78%, 57%)`;
}
