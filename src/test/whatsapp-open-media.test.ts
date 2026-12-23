import { afterEach, describe, expect, it, vi } from 'vitest';
import { customerPhoneAliases, customerPhoneLabel, openCustomerWhatsApp, registerWhatsAppOpener } from '@/lib/whatsapp-open';
import { base64ToBlob, bytesToBase64, isMediaPlaceholder, whatsappMediaKind } from '@/lib/whatsapp-media';

afterEach(() => vi.unstubAllGlobals());

describe('atalho para a conversa do cliente', () => {
  it('encontra a conversa com ou sem o nono dígito', () => {
    expect(customerPhoneAliases('(73) 99904-5330')).toEqual(['5573999045330', '557399045330']);
    expect(customerPhoneAliases('557381876832')).toEqual(['557381876832', '5573981876832']);
    expect(customerPhoneAliases('')).toEqual([]);
  });
  it('mostra o número de forma legível', () => {
    expect(customerPhoneLabel('5573999045330')).toBe('(73) 99904-5330');
    expect(customerPhoneLabel('557381876832')).toBe('(73) 8187-6832');
  });
  it('abre a conversa dentro do PDV quando a tela de WhatsApp está disponível', () => {
    const open = vi.fn(); vi.stubGlobal('window', { open });
    const opened: string[] = [];
    const release = registerWhatsAppOpener(phone => opened.push(phone));
    expect(openCustomerWhatsApp('73 99904-5330')).toBe(true);
    expect(opened).toEqual(['5573999045330']);
    expect(open).not.toHaveBeenCalled();
    release();
    expect(openCustomerWhatsApp('73 99904-5330')).toBe(true);
    expect(open).toHaveBeenCalledWith('https://wa.me/5573999045330', '_blank', 'noopener,noreferrer');
  });
  it('recusa telefone inválido', () => {
    const open = vi.fn(); vi.stubGlobal('window', { open });
    expect(openCustomerWhatsApp('123')).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});

describe('fotos e áudios na conversa', () => {
  it('mostra somente foto, figurinha e áudio com arquivo recebido', () => {
    expect(whatsappMediaKind('image', '123')).toBe('image');
    expect(whatsappMediaKind('sticker', '123')).toBe('image');
    expect(whatsappMediaKind('audio', '123')).toBe('audio');
    expect(whatsappMediaKind('audio', null)).toBeNull();
    expect(whatsappMediaKind('document', '123')).toBeNull();
    expect(whatsappMediaKind('video', '123')).toBeNull();
  });
  it('esconde o texto provisório e mantém a legenda', () => {
    expect(isMediaPlaceholder('[audio]')).toBe(true);
    expect(isMediaPlaceholder('[image]')).toBe(true);
    expect(isMediaPlaceholder('Comprovante do pix')).toBe(false);
  });
  it('preserva o arquivo ao transportar', () => {
    const bytes = new Uint8Array(70000).map((_, index) => index % 251);
    const encoded = bytesToBase64(bytes);
    expect(encoded).toBe(Buffer.from(bytes).toString('base64'));
    const blob = base64ToBlob(encoded, 'audio/ogg');
    expect(blob.type).toBe('audio/ogg');
    expect(blob.size).toBe(bytes.length);
  });
});
