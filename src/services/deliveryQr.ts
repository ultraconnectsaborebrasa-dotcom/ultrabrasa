import { supabase } from '@/integrations/supabase/client';
import { isDeliveryQrEligible, type DeliveryQrOrder } from '@/lib/delivery-qr';

export async function receiptDeliveryQr(orderId: string, order: DeliveryQrOrder): Promise<string | undefined> {
  if (!isDeliveryQrEligible(order)) return undefined;
  const { data, error } = await supabase.rpc('issue_night_delivery_qr', { p_order_id: orderId });
  if (error) throw new Error(`Não foi possível preparar o QR code da entrega: ${error.message}`);
  if (!data) return undefined;
  const { default: QRCode } = await import('qrcode');
  return QRCode.toString(data, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 });
}
