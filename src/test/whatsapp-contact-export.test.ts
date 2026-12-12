import { describe, expect, it, vi } from 'vitest';
import { buildContactExport, collectContactPages } from '@/lib/whatsapp-contact-export';
import { readWhatsAppContactPage } from '@/lib/whatsapp-contact-export.functions';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

describe('exportação de contatos do WhatsApp', () => {
  it('preserva o nome recebido do perfil e exporta o telefone internacional', () => {
    const result = buildContactExport([{ name: 'João Silva 😊', phone: '73998480128' }]);
    expect(result.count).toBe(1);
    expect(result.content).toContain('FN:João Silva 😊\r\n');
    expect(result.content).toContain('TEL;TYPE=CELL:+5573998480128\r\n');
  });
  it('não repete o mesmo telefone, incluindo números brasileiros sem o nono dígito', () => {
    const result = buildContactExport([{ name: 'Ana', phone: '557381840660' }, { name: 'Ana', phone: '+55 73 98184-0660' }]);
    expect(result.count).toBe(1);
    expect(result.content.match(/BEGIN:VCARD/g)).toHaveLength(1);
  });
  it('não inventa nomes para registros incompletos', () => {
    expect(buildContactExport([{ name: null, phone: '5573998480128' }, { name: 'Maria', phone: '123' }])).toEqual({ count: 0, skipped: 2, content: '' });
  });
  it('escapa caracteres que poderiam injetar propriedades no arquivo', () => {
    const result = buildContactExport([{ name: 'Ana; Silva,\\\nTEL:999', phone: '5573998480128' }]);
    expect(result.content).toContain('FN:Ana\\; Silva\\,\\\\\\nTEL:999');
    expect(result.content.match(/\r\nTEL;/g)).toHaveLength(1);
  });
  it('dobra linhas UTF-8 longas sem quebrar caracteres', () => {
    const result = buildContactExport([{ name: 'Á'.repeat(80), phone: '5573998480128' }]);
    expect(result.content.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(result.content.replace(/\r\n /g, '')).toContain(`FN:${'Á'.repeat(80)}`);
  });
  it('coleta todas as páginas, inclusive mais de mil pessoas', async () => {
    const rows = Array.from({ length: 1201 }, (_, i) => ({ phone: `5573${String(900000000 + i)}`, name: `Pessoa ${i}` }));
    const read = vi.fn(async (cursor: string | null) => {
      const start = cursor === null ? 0 : rows.findIndex(row => row.phone === cursor) + 1;
      const contacts = rows.slice(start, start + 500);
      return { contacts, nextCursor: contacts.length === 500 ? contacts.at(-1)?.phone ?? null : null };
    });
    expect(await collectContactPages(read)).toHaveLength(1201);
    expect(read).toHaveBeenCalledTimes(3);
  });
  it('falha em vez de baixar uma lista parcial quando uma página falha', async () => {
    const read = vi.fn().mockResolvedValueOnce({ contacts: [{ name: 'Ana', phone: '5573998480128' }], nextCursor: '5573998480128' }).mockRejectedValueOnce(new Error('Falha'));
    await expect(collectContactPages(read)).rejects.toThrow('Falha');
  });
  it('bloqueia a leitura para quem não é administrador antes de consultar contatos', async () => {
    const from = vi.fn();
    const rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    const context = { supabase: { rpc, from } as unknown as SupabaseClient<Database>, userId: 'test-user' };
    await expect(readWhatsAppContactPage(context, null)).rejects.toThrow('Somente o administrador');
    expect(rpc).toHaveBeenCalledWith('has_role', { _user_id: 'test-user', _role: 'admin' });
    expect(from).not.toHaveBeenCalled();
  });
  it('usa o nome do perfil predefinido na exportação sem alterar o nome confirmado', async () => {
    const conversationRead = { data: [{ phone: '5573998480128', name: 'Nome confirmado', customer_id: 'customer-1' }], error: null };
    const customerRead = { data: [{ id: 'customer-1', profile_name: 'Nome do WhatsApp' }], error: null };
    const limit = vi.fn().mockResolvedValue(conversationRead);
    const inFilter = vi.fn().mockResolvedValue(customerRead);
    const from = vi.fn().mockImplementation((table: string) => table === 'whatsapp_conversations'
      ? { select: () => ({ order: () => ({ limit }) }) }
      : { select: () => ({ in: inFilter }) });
    const context = { supabase: { rpc: vi.fn().mockResolvedValue({ data: true, error: null }), from } as unknown as SupabaseClient<Database>, userId: 'admin-user' };
    await expect(readWhatsAppContactPage(context, null)).resolves.toEqual({ contacts: [{ phone: '5573998480128', name: 'Nome do WhatsApp' }], nextCursor: null });
    expect(limit).toHaveBeenCalledWith(500);
    expect(inFilter).toHaveBeenCalledWith('id', ['customer-1']);
  });
});