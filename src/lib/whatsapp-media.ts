export type WhatsAppMediaKind = 'image' | 'audio';

/** Only photos, stickers and audio are shown inside the conversation. */
export function whatsappMediaKind(kind: string, mediaId: string | null | undefined): WhatsAppMediaKind | null {
  if (!mediaId) return null;
  if (kind === 'image' || kind === 'sticker') return 'image';
  if (kind === 'audio') return 'audio';
  return null;
}

/** A body such as "[audio]" only stands in for a file without caption. */
export function isMediaPlaceholder(body: string | null | undefined): boolean {
  return !body || /^\[(image|audio|sticker)\]$/.test(body.trim());
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

export function base64ToBlob(data: string, mime: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}
