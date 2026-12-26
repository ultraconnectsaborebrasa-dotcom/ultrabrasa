import type { DeliveryAddress, Delivery } from './delivery';
export type DistrictPoint = { lat: number; lng: number };
export type DeliveryDistrict = { id: string; name: string; color: string; order: number; neighborhoods: string[]; contour: DistrictPoint[] };
// Contornos de referência aproximados, NÃO são limites oficiais. Ajustáveis pela loja.
export const DEFAULT_DISTRICTS: DeliveryDistrict[] = [
  {
    "id": "distrito-1",
    "name": "Distrito 1",
    "color": "#38bdf8",
    "order": 1,
    "neighborhoods": [
      "Rosa Neto",
      "Stela Reis",
      "Vila Olímpica",
      "Paquetá",
      "Thiago de Melo 1",
      "Thiago de Melo 2",
      "Alecrim 1",
      "Alecrim 2",
      "Arnaldão",
      "Arivaldo Reis",
      "Alegria",
      "Vista Alegre",
      "Nacional"
    ],
    "contour": [
      {
        "lat": -16.354,
        "lng": -39.59
      },
      {
        "lat": -16.354,
        "lng": -39.554
      },
      {
        "lat": -16.375,
        "lng": -39.554
      },
      {
        "lat": -16.375,
        "lng": -39.59
      }
    ]
  },
  {
    "id": "distrito-2",
    "name": "Distrito 2",
    "color": "#a78bfa",
    "order": 2,
    "neighborhoods": [
      "Juca Rosa",
      "Nova Eunápolis",
      "Sapucaeira",
      "Distrito Industrial",
      "Jardins Amendoeira",
      "Corrida de Cavalo",
      "Rede Luz"
    ],
    "contour": [
      {
        "lat": -16.326,
        "lng": -39.602
      },
      {
        "lat": -16.326,
        "lng": -39.556
      },
      {
        "lat": -16.354,
        "lng": -39.556
      },
      {
        "lat": -16.354,
        "lng": -39.602
      }
    ]
  },
  {
    "id": "distrito-3",
    "name": "Distrito 3",
    "color": "#34d399",
    "order": 3,
    "neighborhoods": [
      "Santa Lúcia",
      "Gusmão",
      "Centro",
      "Centauro",
      "Nova Esperança",
      "Parque das Flores",
      "Colonial",
      "Renovação I",
      "Renovação II",
      "Renovação III",
      "Itapoã",
      "Urbis 1",
      "Urbis 2",
      "Jardim América",
      "Vivendas Costa Azul",
      "Jardins de Eunápolis",
      "Edgar Trancoso",
      "Jardins das Acácias",
      "Talismã",
      "Alamar",
      "Antares",
      "Aldeia do Bosque",
      "Costa Rica"
    ],
    "contour": [
      {
        "lat": -16.354,
        "lng": -39.62
      },
      {
        "lat": -16.354,
        "lng": -39.59
      },
      {
        "lat": -16.399,
        "lng": -39.59
      },
      {
        "lat": -16.399,
        "lng": -39.62
      }
    ]
  },
  {
    "id": "distrito-4",
    "name": "Distrito 4",
    "color": "#f472b6",
    "order": 4,
    "neighborhoods": [
      "Pequi",
      "Minas Gerais",
      "Recanto das Árvores 1",
      "Recanto das Árvores 2",
      "Santa Isabel",
      "Moisés Reis",
      "Motor",
      "Ivan Moura",
      "Dinah Borges",
      "Alto da Boa Vista",
      "Encanto das Águas I",
      "Encanto das Águas II",
      "Cajueiro",
      "Santa Edwiges",
      "Urbis 3",
      "Niterói I",
      "Niterói II",
      "Niterói III"
    ],
    "contour": [
      {
        "lat": -16.375,
        "lng": -39.59
      },
      {
        "lat": -16.375,
        "lng": -39.55
      },
      {
        "lat": -16.408,
        "lng": -39.55
      },
      {
        "lat": -16.408,
        "lng": -39.59
      }
    ]
  }
];
export const EUNAPOLIS_SOURCE = 'https://www.eunapolis.ba.gov.br/Handler.ashx?f=f&query=fd16fe26-b167-4674-a80c-c8eb2777b531.pdf';
export const UNASSIGNED_NEIGHBORHOODS = ['Alvorada','Colônia Residence','Jequitaia','Colônia','Mundo Novo','Gabiarra','Roça do Povo','Projeto Maravilha Km 12','Delta Parque I','Delta Parque II','Loteamento América','Green Gold'];
const normalize = (name?: string) => (name??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
const aliases: Record<string,string> = {
 'estela reis':'stela reis','santa izabel':'santa isabel','dina borges':'dinah borges','dinah borges 1':'dinah borges','dinah borges 2':'dinah borges','dinah borges 3':'dinah borges',
 'niteroi':'niteroi 1','renovacao':'renovacao 1','encanto das aguas':'encanto das aguas 1','recanto das arvores':'recanto das arvores 1','recantos das arvores':'recanto das arvores 1',
 'recantos das arvores 1':'recanto das arvores 1','recantos das arvores 2':'recanto das arvores 2',
 'ariosvaldo reis':'arivaldo reis','arisvaldo reis':'arivaldo reis','alicrim':'alecrim 1','alecrim':'alecrim 1','alicrim 1':'alecrim 1','alicrim 2':'alecrim 2',
 'jardins da acacias':'jardins das acacias','alto do boa vista':'alto da boa vista','santa edwirgens':'santa edwiges','santa edwiges':'santa edwiges'
};
export function neighborhoodKey(name?: string) {
 const n=normalize(name).replace(/\s+(iii|ii|i|0[123])$/, (_, suffix:string)=>' '+(({i:'1',ii:'2',iii:'3','01':'1','02':'2','03':'3'} as Record<string,string>)[suffix]??suffix));
 return aliases[n]??n;
}
export let DELIVERY_ZONES = DEFAULT_DISTRICTS;
export let EUNAPOLIS_NEIGHBORHOODS = [...DEFAULT_DISTRICTS.flatMap(z=>z.neighborhoods),...UNASSIGNED_NEIGHBORHOODS].sort((a,b)=>a.localeCompare(b,'pt-BR'));
export function validateDistricts(zones: DeliveryDistrict[]) {
 if(!Array.isArray(zones)||zones.length!==4) throw new Error('São necessários quatro distritos.');
 const seen=new Set<string>();
 for(const [i,z] of zones.entries()){
  if(z.id!==`distrito-${i+1}`||z.order!==i+1||!z.name?.trim()||z.name.length>80||!/^#[0-9a-f]{6}$/i.test(z.color)||!Array.isArray(z.neighborhoods)||z.neighborhoods.length>150||!Array.isArray(z.contour)||z.contour.length<3||z.contour.length>200||z.contour.some(p=>!Number.isFinite(p.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lng)||Math.abs(p.lng)>180)) throw new Error('Configuração de distrito inválida.');
  for(const n of z.neighborhoods){const k=neighborhoodKey(n);if(!k||n.length>120||seen.has(k))throw new Error('Bairro duplicado ou inválido: '+n);seen.add(k);}
 }
 return zones;
}
export function setDistrictCatalog(zones: DeliveryDistrict[]) {
 DELIVERY_ZONES=validateDistricts(zones);
 const names=new Map([...UNASSIGNED_NEIGHBORHOODS,...zones.flatMap(z=>z.neighborhoods)].map(n=>[neighborhoodKey(n),n]));
 EUNAPOLIS_NEIGHBORHOODS=[...names.values()].sort((a,b)=>a.localeCompare(b,'pt-BR'));
}
export function deliveryZone(address: Pick<DeliveryAddress,'neighborhood'|'city'|'state'>) {
 if(address.city?.trim()&&normalize(address.city)!=='eunapolis')return undefined;
 if(address.state?.trim()&&normalize(address.state)!=='ba')return undefined;
 const name=neighborhoodKey(address.neighborhood);
 return DELIVERY_ZONES.find(z=>z.neighborhoods.some(n=>neighborhoodKey(n)===name));
}
export function zoneBatch(deliveries: Delivery[], zoneId: string) {
 return deliveries.filter(d=>!d.route_id&&['Aguardando preparo','Pronto para entrega'].includes(d.status)&&(deliveryZone(d.address)?.id??'unassigned')===zoneId).sort((a,b)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime()).slice(0,10);
}
export function moveNeighborhood(zones:DeliveryDistrict[],name:string,target:string) {
 const key=neighborhoodKey(name);
 if(!key)throw new Error('Informe um bairro.');
 if(target!=='unassigned'&&!zones.some(z=>z.id===target))throw new Error('Distrito inválido.');
 return validateDistricts(zones.map(z=>({...z,neighborhoods:[...z.neighborhoods.filter(n=>neighborhoodKey(n)!==key),...(z.id===target?[name.trim()]:[])]})));
}
