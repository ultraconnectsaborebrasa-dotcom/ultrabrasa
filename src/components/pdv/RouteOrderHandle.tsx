import { useRef, type PointerEvent } from 'react';
import { GripVertical } from 'lucide-react';

/** scope is the real courier id (shared queue) or, for a batch without courier, its route id. */
export type ReorderRoute = (scope: string, expected: string[], next: string[]) => Promise<boolean>;

export function moveRouteStop(ids: string[], source: string, target: string): string[] | null {
  const from = ids.indexOf(source), to = ids.indexOf(target);
  if (from < 0 || to < 0 || from === to) return null;
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, source);
  return next;
}

/** Only the handle captures touch; the rest of the card remains scrollable. */
export function RouteOrderHandle({ compact = false, id, number, scope, ids, disabled, onReorder }: {
  compact?: boolean;
  id: string; number: number; scope: string; ids: string[]; disabled: boolean; onReorder: ReorderRoute;
}) {
  const gesture = useRef<{ pointer: number; x: number; y: number; ids: string[]; target?: HTMLElement | undefined; moved: boolean } | null>(null);
  function clear() {
    gesture.current?.target?.classList.remove('ring-2', 'ring-primary');
    gesture.current = null;
  }
  function targetAt(event: PointerEvent<HTMLButtonElement>) {
    const element = document.elementFromPoint?.(event.clientX, event.clientY)?.closest<HTMLElement>('[data-route-stop]');
    return element?.dataset['orderScope'] === scope && gesture.current?.ids.includes(element.dataset['routeStop'] ?? '') ? element : undefined;
  }
  function save(expected: string[], target: string) {
    const next = moveRouteStop(expected, id, target);
    if (next && !disabled) void onReorder(scope, expected, next);
  }
  return <button type="button" className={`flex min-h-11 w-11 shrink-0 touch-none select-none items-center justify-center rounded-lg border bg-background text-muted-foreground hover:border-primary hover:text-primary active:cursor-grabbing disabled:opacity-40 cursor-grab ${compact ? "sm:min-h-7 sm:w-7" : ""}`}
    aria-label={`Reordenar pedido #${number}`} title="Segure e arraste; no teclado, use as setas para cima ou para baixo" disabled={disabled || ids.length < 2}
    onContextMenu={event => event.preventDefault()}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, ids: [...ids], moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const drag = gesture.current;
      if (!drag || drag.pointer !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
      drag.moved = true;
      const target = targetAt(event);
      if (target !== drag.target) {
        drag.target?.classList.remove('ring-2', 'ring-primary');
        drag.target = target;
        target?.classList.add('ring-2', 'ring-primary');
      }
    }}
    onPointerUp={event => {
      const drag = gesture.current;
      if (!drag || drag.pointer !== event.pointerId) return;
      const target = targetAt(event)?.dataset['routeStop'];
      clear();
      if (drag.moved && target) save(drag.ids, target);
    }}
    onPointerCancel={clear} onLostPointerCapture={clear}
    onKeyDown={event => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      const target = ids[ids.indexOf(id) + (event.key === 'ArrowUp' ? -1 : 1)];
      if (target) save(ids, target);
    }}><GripVertical size={compact ? 16 : 22} aria-hidden="true" /></button>;
}
