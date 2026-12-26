import type { DeliveryDistrict, DistrictPoint } from './eunapolis-delivery';
export function changeDistrictContour(zones: DeliveryDistrict[], id: string, change: (zone: DeliveryDistrict) => Partial<Pick<DeliveryDistrict,'color'|'contour'>>): DeliveryDistrict[] {
 return zones.map(z=>z.id===id?{...z,...change(z)}:z);
}
export function appendContourPoint(points: DistrictPoint[], point: DistrictPoint): DistrictPoint[] {
 if(points.length>=200)throw new Error('Limite de 200 pontos por distrito.');
 if(!Number.isFinite(point.lat)||Math.abs(point.lat)>90||!Number.isFinite(point.lng)||Math.abs(point.lng)>180)throw new Error('Ponto inválido.');
 return [...points,point];
}
export const undoContourPoint=(points:DistrictPoint[])=>points.slice(0,-1);
export const canSaveContours=(zones:DeliveryDistrict[])=>zones.every(z=>z.contour.length>=3&&z.contour.length<=200);
