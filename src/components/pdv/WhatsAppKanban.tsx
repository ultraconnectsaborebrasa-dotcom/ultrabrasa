import { Fragment, useState, type DragEvent } from 'react';
import { Archive, ArrowRight, Bot, Clock3, Inbox, MessageCircle, UserRound, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { brl } from '@/lib/pdv-store';
import { isStoreToday } from '@/lib/daily-inbox';
import { needsStaffReply } from '@/lib/whatsapp-queue';
import { cn } from '@/lib/utils';

export type WhatsAppColumnKey = 'new' | 'in_service' | 'ordered' | 'paid' | 'archived';
export type KanbanConversation = {
  phone: string;
  name: string | null;
  last_message: string | null;
  last_message_at: string;
  unread: number;
  last_inbound_at: string | null;
  attendance_status: string;
  assigned_name: string | null;
  automation_paused: boolean;
  awaiting_since: string | null;
};
export type KanbanColumn = {
  key: WhatsAppColumnKey;
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: string;
  badge: string;
  items: KanbanConversation[];
};

type Props = {
  columns: KanbanColumn[];
  loading: boolean;
  searching: boolean;
  activePhone: string | null;
  busyPhone: string | null;
  period: 'today' | 'history';
  pendingTotals: Record<string, number>;
  onOpen: (phone: string) => void;
  onTake: (phone: string) => void;
  onArchive: (phone: string) => void;
  onMove: (phone: string, target: WhatsAppColumnKey) => void;
};

const messageTime = (value: string) => new Date(value).toLocaleString('pt-BR', isStoreToday(value)
  ? { hour: '2-digit', minute: '2-digit' }
  : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function WhatsAppKanban({ columns, loading, searching, activePhone, busyPhone, period, pendingTotals, onOpen, onTake, onArchive, onMove }: Props) {
  const [dragPhone, setDragPhone] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<WhatsAppColumnKey | null>(null);

  function sourceOf(phone: string) {
    return columns.find(column => column.items.some(item => item.phone === phone))?.key;
  }
  function canDrop(phone: string, target: WhatsAppColumnKey) {
    const source = sourceOf(phone);
    if (!source || source === target) return false;
    if (target === 'archived') return source !== 'archived';
    return target === 'in_service' && source === 'new';
  }
  function drop(event: DragEvent, target: WhatsAppColumnKey) {
    event.preventDefault();
    const phone = dragPhone || event.dataTransfer.getData('text/plain');
    setDragPhone(null);
    setDropTarget(null);
    if (!phone) return;
    if (!canDrop(phone, target)) {
      toast.message('Essa etapa muda automaticamente com o pedido ou pagamento');
      return;
    }
    onMove(phone, target);
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-wa-surface/25 p-3" aria-label="Quadro de atendimento">
      <div className="grid h-full min-h-0 min-w-[1120px] grid-flow-col auto-cols-[minmax(270px,1fr)] gap-3">
        {columns.map(column => {
          const Icon = column.icon || Inbox;
          const highlighted = dropTarget === column.key;
          return (
            <section
              key={column.key}
              aria-label={`${column.label}: ${column.items.length} conversas`}
              onDragOver={event => {
                if (dragPhone && canDrop(dragPhone, column.key)) {
                  event.preventDefault();
                  setDropTarget(column.key);
                }
              }}
              onDragLeave={event => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropTarget(null);
              }}
              onDrop={event => drop(event, column.key)}
              className={cn(
                'flex min-h-0 flex-col overflow-hidden rounded-xl border bg-wa-panel/70 shadow-sm transition-colors',
                highlighted && 'border-wa-accent bg-wa-active ring-2 ring-inset ring-wa-accent',
              )}
            >
              <header className={cn('shrink-0 border-t-2 px-4 py-3', column.tone)}>
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-wa-surface text-wa-accent"><Icon size={17} /></span>
                  <h2 className="text-sm font-bold">{column.label}</h2>
                  <span className={cn('ml-auto grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[11px] font-bold', column.badge)}>{column.items.length}</span>
                </div>
                <p className="mt-2 text-[11px] leading-4 text-muted-foreground">{column.hint}</p>
              </header>

              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5">
                {loading && !columns.some(item => item.items.length) ? Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="h-36 animate-pulse rounded-xl border bg-wa-surface/70" />
                )) : !column.items.length ? (
                  <div className="grid min-h-32 place-items-center rounded-xl border border-dashed px-4 py-7 text-center">
                    <div>
                      <MessageCircle className="mx-auto mb-2 text-muted-foreground" size={20} />
                      <p className="text-xs leading-5 text-muted-foreground">{searching ? 'Nenhum resultado nesta etapa.' : highlighted ? 'Solte a conversa aqui.' : 'Nenhuma conversa nesta etapa.'}</p>
                    </div>
                  </div>
                ) : column.items.map((conversation, index) => {
                  const pendingTotal = pendingTotals[conversation.phone];
                  const waiting = needsStaffReply(conversation);
                  const older = !isStoreToday(conversation.last_message_at);
                  const previous = column.items[index - 1];
                  const startsOlder = older && (index === 0 || (previous ? isStoreToday(previous.last_message_at) : false));
                  const busy = busyPhone === conversation.phone;
                  return (
                    <Fragment key={conversation.phone}>
                      {startsOlder && <p className="rounded-lg bg-wa-surface px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Conversas anteriores</p>}
                      <article
                        draggable={period === 'today' && column.key !== 'archived'}
                        onDragStart={event => {
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', conversation.phone);
                          setDragPhone(conversation.phone);
                        }}
                        onDragEnd={() => { setDragPhone(null); setDropTarget(null); }}
                        className={cn(
                          'rounded-xl border bg-wa-panel p-3.5 shadow-sm transition-colors hover:border-wa-accent/60 hover:bg-wa-surface/55',
                          activePhone === conversation.phone && 'border-wa-accent bg-wa-active',
                          dragPhone === conversation.phone && 'opacity-50',
                          busy && 'pointer-events-none opacity-60',
                        )}
                      >
                        <button
                          type="button"
                          className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => onOpen(conversation.phone)}
                          aria-label={`Abrir conversa com ${conversation.name || conversation.phone}`}
                          aria-current={activePhone === conversation.phone ? 'true' : undefined}
                        >
                          <span className="flex items-start gap-3">
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-wa-avatar text-base font-bold text-wa-accent">{(conversation.name || conversation.phone).trim().slice(0, 1).toUpperCase()}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-start justify-between gap-2">
                                <span className="truncate text-[15px] font-semibold leading-6">{conversation.name || `+${conversation.phone}`}</span>
                                <time className={cn('shrink-0 pt-1 text-[11px]', conversation.unread > 0 ? 'font-semibold text-wa-accent' : 'text-muted-foreground')}>{messageTime(conversation.last_message_at)}</time>
                              </span>
                              <span className={cn('mt-1 block min-h-10 text-sm leading-5 line-clamp-2', conversation.unread > 0 ? 'font-medium text-foreground' : 'text-muted-foreground')}>{conversation.last_message || 'Nenhuma mensagem'}</span>
                            </span>
                          </span>
                          <span className="mt-3 flex min-h-6 flex-wrap items-center gap-1.5">
                            {waiting && <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-1 text-[10px] font-semibold text-warning"><Clock3 size={11} /> Aguardando resposta</span>}
                            {conversation.assigned_name && <span className="inline-flex items-center gap-1 rounded-full bg-wa-surface px-2 py-1 text-[10px] text-muted-foreground"><UserRound size={11} /> {conversation.assigned_name}</span>}
                            <span className="inline-flex items-center gap-1 rounded-full bg-wa-surface px-2 py-1 text-[10px] text-muted-foreground"><Bot size={11} /> {conversation.automation_paused ? 'Robô pausado' : 'Robô ativo'}</span>
                            {conversation.unread > 0 && <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-wa-accent px-1.5 text-[11px] font-bold text-wa-accent-foreground">{conversation.unread}</span>}
                          </span>
                          {pendingTotal !== undefined && <span className="mt-2 block rounded-lg bg-warning/10 px-2.5 py-2 text-xs font-semibold text-warning">Conferir pedido · {brl(pendingTotal)}</span>}
                        </button>

                        <div className="mt-3 flex items-center gap-1 border-t pt-2.5">
                          {period === 'today' && column.key === 'new' && <Button size="sm" variant="ghost" className="h-8 px-2.5 text-xs text-wa-accent" disabled={busy} onClick={() => onTake(conversation.phone)}><UserRound /> Assumir</Button>}
                          <Button size="sm" variant="ghost" className="ml-auto h-8 px-2.5 text-xs" onClick={() => onOpen(conversation.phone)}>Abrir <ArrowRight /></Button>
                          {period === 'today' && column.key !== 'archived' && <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" title="Arquivar conversa" aria-label={`Arquivar conversa com ${conversation.name || conversation.phone}`} disabled={busy} onClick={() => onArchive(conversation.phone)}><Archive size={15} /></Button>}
                        </div>
                      </article>
                    </Fragment>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
