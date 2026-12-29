// Derivação determinística do identificador; não depende do nome nem do ordenamento.
export function courierMapColor(id:string, configured?:string|null){
 if(configured && /^#[0-9a-f]{6}$/i.test(configured)) return configured.toLowerCase();
 let hash=2166136261;
 for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619);
 const hue=(hash>>>0)%360;
 return `hsl(${hue}, 78%, 57%)`;
}


// Keep initials readable for both dark and light custom colors.
export function courierColorText(color:string) {
 if (!/^#[0-9a-f]{6}$/i.test(color)) return '#101316';
 const channels = [1,3,5].map(i => parseInt(color.slice(i,i+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
 const luminance = channels[0]!*0.2126+channels[1]!*0.7152+channels[2]!*0.0722;
 return luminance > .179 ? '#000000' : '#ffffff';
}
