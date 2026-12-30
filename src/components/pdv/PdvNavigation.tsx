import { Armchair, ShoppingCart, ClipboardList, ChefHat, Package, Wallet, Settings, History, ShieldCheck, Users, MessageCircle, BookOpen, FileText, Activity, ChevronDown, Sheet, Bot, Printer, HandCoins } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuShortcut } from "@/components/ui/dropdown-menu";

export const TABS = [
  { id: "pdv", label: "Vender", icon: ShoppingCart, key: "1" },
  { id: "comandas", label: "Comandas", icon: ClipboardList, key: "2" },
  { id: "mesas", label: "Mesas", icon: Armchair, key: "9" },
  { id: "cozinha", label: "Cozinha", icon: ChefHat, key: "3" },
  { id: "produtos", label: "Produtos", icon: Package, key: "4" },
  { id: "caixa", label: "Caixa", icon: Wallet, key: "5" },
  { id: "fiscal", label: "Notas fiscais", icon: FileText, key: "n" },
  { id: "ajustes", label: "Ajustes", icon: Settings, key: "6" },
  { id: "historico", label: "Vendas", icon: History, key: "7" },
  { id: "admin", label: "Admin", icon: ShieldCheck, key: "8" },
  { id: "desempenho", label: "Desempenho", icon: Activity, key: "d" },
  { id: "saude", label: "Saúde do sistema", icon: Activity, key: "s" },
  { id: "rotas", label: "Rotas", icon: ShoppingCart, key: "r" },
  { id: "clientes", label: "Clientes", icon: Users, key: "0" },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, key: "w" },
  { id: "cardapio", label: "Cardápio", icon: BookOpen, key: "c" },
] as const;
export type Tab = (typeof TABS)[number]["id"];

export type NavigationTarget = {
  tab: Tab;
  section?: "worksheet" | "fiscal-registry" | "settlement" | "payroll" | "flows" | "whatsapp-settings" | "connections" | undefined;
};
type Entry = { target: NavigationTarget; label: string; icon: LucideIcon; shortcut?: string };
type Group = { id: string; label: string; icon: LucideIcon; entries: Entry[] };
const adminOnlyTabs = ['produtos','ajustes','admin','clientes','whatsapp','cardapio','fiscal','saude','desempenho'];
export const visiblePdvTabs = (admin: boolean) => TABS.filter(t => admin || !adminOnlyTabs.includes(t.id));
export const directIds: Tab[] = ["pdv", "comandas", "mesas", "cozinha", "rotas", "whatsapp"];

function original(id: Tab): Entry {
  const t = TABS.find(t => t.id === id)!;
  return { target: { tab: t.id }, label: t.label, icon: t.icon, shortcut: t.key };
}

export const ADMIN_GROUPS: Group[] = [
  { id: "administracao", label: "Administração", icon: Sheet, entries: [
    { ...original("admin"), label: "Equipe e acessos" },
    { target: { tab: "admin", section: "worksheet" }, label: "Planilha de acertos", icon: Sheet },
    { target: { tab: "rotas", section: "settlement" }, label: "Acerto dos entregadores", icon: HandCoins },
    { target: { tab: "rotas", section: "payroll" }, label: "Ponto, turnos e pagamentos", icon: Wallet },
    { ...original("caixa"), label: "Caixa · sangria e suprimento" },
    original("historico"), original("fiscal"),
    { target: { tab: "admin", section: "fiscal-registry" }, label: "Cadastro fiscal", icon: FileText },
  ] },
  { id: "comercial", label: "Comercial", icon: Package, entries: [
    original("produtos"), original("cardapio"), original("clientes"), original("desempenho"),
  ] },
  { id: "sistema", label: "Sistema", icon: Settings, entries: [
    original("saude"), original("ajustes"),
    { target: { tab: "whatsapp", section: "flows" }, label: "Automações · fluxos WhatsApp", icon: Bot },
    { target: { tab: "whatsapp", section: "whatsapp-settings" }, label: "Configurações do robô", icon: MessageCircle },
    { target: { tab: "ajustes", section: "connections" }, label: "Impressão e conexões", icon: Printer },
  ] },
];

export const navigationKey = ({ tab, section }: NavigationTarget) => section ? tab + ":" + section : tab;
export function PdvNavigation({ admin, active, onNavigate, badges }: {
  admin: boolean; active: NavigationTarget; onNavigate: (target: NavigationTarget) => void;
  badges: Partial<Record<Tab, number>>;
}) {
  const entries = admin ? directIds.map(original) : visiblePdvTabs(false).map(t => original(t.id));
  const current = (target: NavigationTarget) => navigationKey(active) === navigationKey(target);
  const count = (entry: Entry) => entry.target.section ? 0 : (badges[entry.target.tab] ?? 0);
  const badge = (value: number) => value > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] text-primary-foreground">{value}</span>;
  const buttonClass = (selected: boolean) => "relative shrink-0 gap-1.5 px-3 text-xs font-semibold sm:text-sm " + (selected ? "bg-elevated text-foreground" : "text-muted-foreground hover:text-foreground");

  return <nav aria-label="Áreas do PDV" className="order-3 flex w-full gap-1 overflow-x-auto rounded-lg bg-background p-1 xl:order-none xl:w-auto">
    {entries.map(entry => <Button variant="ghost" key={navigationKey(entry.target)} onClick={() => onNavigate(entry.target)} aria-pressed={current(entry.target)} title={entry.label} className={buttonClass(current(entry.target))}>
      <entry.icon size={15}/><span>{entry.label}</span>{badge(count(entry))}
    </Button>)}
    {admin && ADMIN_GROUPS.map(group => {
      const selected = group.entries.some(entry => current(entry.target));
      return <DropdownMenu key={group.id} modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" aria-pressed={selected} className={buttonClass(selected)} title={group.label}>
            <group.icon size={15}/><span>{group.label}</span>{badge(group.entries.reduce((sum, entry) => sum + count(entry), 0))}<ChevronDown size={14}/>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          {group.entries.map(entry => <DropdownMenuItem key={navigationKey(entry.target)} aria-current={current(entry.target) ? "page" : undefined} className={current(entry.target) ? "bg-elevated font-semibold text-foreground" : undefined} onSelect={() => onNavigate(entry.target)}>
            <entry.icon size={15}/><span>{entry.label}</span>{badge(count(entry))}{entry.shortcut && <DropdownMenuShortcut>Alt+{entry.shortcut}</DropdownMenuShortcut>}
          </DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>;
    })}
  </nav>;
}
