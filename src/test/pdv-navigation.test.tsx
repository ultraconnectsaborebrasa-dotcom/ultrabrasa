import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { ADMIN_GROUPS, PdvNavigation, TABS, visiblePdvTabs, navigationKey, directIds } from "@/components/pdv/PdvNavigation";

afterEach(cleanup);
const badges = { comandas: 2, cozinha: 3, whatsapp: 4, produtos: 5 };

describe("Navegação do administrador", () => {
  it("mantém seis acessos operacionais e cada aba original exatamente uma vez", () => {
    render(<PdvNavigation admin active={{tab:"pdv"}} badges={badges} onNavigate={vi.fn()}/>);
    const nav = screen.getByRole("navigation", {name:"Áreas do PDV"});
    expect(within(nav).getAllByRole("button")).toHaveLength(9);
    for (const name of ["Vender", "Comandas", "Mesas", "Cozinha", "Rotas", "WhatsApp"]) {
      expect(within(nav).getByRole("button", {name:new RegExp(name)})).toBeVisible();
    }
    const original = [...directIds, ...ADMIN_GROUPS.flatMap(g=>g.entries.filter(e=>!e.target.section).map(e=>e.target.tab))];
    expect(original.sort()).toEqual(TABS.map(t=>t.id).sort());
    const keys=ADMIN_GROUPS.flatMap(g=>g.entries.map(e=>navigationKey(e.target)));
    expect(new Set(keys).size).toBe(keys.length);
    expect(screen.getByRole("button",{name:/Comercial/})).toHaveTextContent("5");
    expect(screen.getByRole("button",{name:/WhatsApp/})).toHaveTextContent("4");
  });
  it("abre Administração e seleciona a planilha existente, fechando o menu", async () => {
    const onNavigate = vi.fn();
    render(<PdvNavigation admin active={{tab:"pdv"}} badges={badges} onNavigate={onNavigate}/>);
    const trigger = screen.getByRole("button",{name:"Administração"});
    expect(trigger).toHaveAttribute("aria-expanded","false");
    fireEvent.keyDown(trigger,{key:"Enter"});
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem",{name:"Ponto, turnos e pagamentos"})).toBeVisible();
    fireEvent.click(within(menu).getByRole("menuitem",{name:"Planilha de acertos"}));
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith({tab:"admin",section:"worksheet"});
    expect(trigger).toHaveAttribute("aria-expanded","false");
  });
  it("destaca o grupo ativo e mantém os atalhos de sistema disponíveis", async () => {
    const onNavigate = vi.fn();
    render(<PdvNavigation admin active={{tab:"whatsapp",section:"flows"}} badges={badges} onNavigate={onNavigate}/>);
    const trigger=screen.getByRole("button",{name:"Sistema"});
    expect(trigger).toHaveAttribute("aria-pressed","true");
    expect(screen.getByRole("button",{name:/WhatsApp/})).toHaveAttribute("aria-pressed","false");
    fireEvent.keyDown(trigger,{key:"Enter"});
    const menu=await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem",{name:"Automações · fluxos WhatsApp"})).toHaveAttribute("aria-current","page");
    fireEvent.click(within(menu).getByRole("menuitem",{name:"Impressão e conexões"}));
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith({tab:"ajustes",section:"connections"});
  });
  it("mantém exatamente os mesmos acessos e teclas do atendente", () => {
    const onNavigate=vi.fn();
    render(<PdvNavigation admin={false} active={{tab:"pdv"}} badges={badges} onNavigate={onNavigate}/>);
    expect(visiblePdvTabs(false).map(t=>[t.id,t.key])).toEqual([["pdv","1"],["comandas","2"],["mesas","9"],["cozinha","3"],["caixa","5"],["historico","7"],["rotas","r"]]);
    expect(screen.getAllByRole("button")).toHaveLength(7);
    expect(screen.queryByRole("button",{name:"Administração"})).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Sistema"})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Caixa"}));
    expect(onNavigate).toHaveBeenCalledExactlyOnceWith({tab:"caixa"});
  });
});
