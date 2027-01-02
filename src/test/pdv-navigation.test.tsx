import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPdvTabs, PdvNavigation } from "@/components/pdv/PdvNavigation";

afterEach(cleanup);

describe("menu compacto do administrador", () => {
  it("mantém sete atalhos operacionais e dois menus, com alertas visíveis", () => {
    render(<PdvNavigation admin tab="pdv" onSelect={vi.fn()} badges={{ whatsapp: 5, cozinha: 2, produtos: 3 }}/>);
    const nav = screen.getByRole("navigation", { name: "Áreas do PDV" });
    expect(within(nav).getAllByRole("button")).toHaveLength(9);
    for (const label of ["Vender", "Comandas", "Mesas", "Caixa", "Rotas", "Sistema"]) {
      expect(within(nav).getByRole("button", { name: label })).toBeVisible();
    }
    expect(within(nav).getByRole("button", { name: /WhatsApp.*5/ })).toBeVisible();
    expect(within(nav).getByRole("button", { name: /Cozinha.*2/ })).toBeVisible();
    expect(within(nav).getByRole("button", { name: /Administração.*3/ })).toBeVisible();
    expect(within(nav).queryByRole("button", { name: "Desempenho" })).not.toBeInTheDocument();
  });

  it("abre as três áreas técnicas no menu Sistema e seleciona a área existente", async () => {
    const select = vi.fn();
    render(<PdvNavigation admin tab="saude" onSelect={select} badges={{}}/>);
    fireEvent.keyDown(screen.getByRole("button", { name: "Sistema" }), { key: "ArrowDown" });
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(3);
    expect(within(menu).getByRole("menuitem", { name: "Ajustes" })).toBeVisible();
    expect(within(menu).getByRole("menuitem", { name: "Saúde do sistema" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Desempenho de anúncios" }));
    expect(select).toHaveBeenCalledWith("desempenho");
  });

  it("agrupa as seis áreas administrativas sem esconder alertas de estoque", async () => {
    const select = vi.fn();
    render(<PdvNavigation admin tab="pdv" onSelect={select} badges={{ produtos: 4 }}/>);
    fireEvent.keyDown(screen.getByRole("button", { name: /Administração/ }), { key: "ArrowDown" });
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem")).toHaveLength(6);
    for (const label of ["Vendas", "Notas fiscais", "Equipe e acertos", "Cardápio", "Clientes"]) {
      expect(within(menu).getByRole("menuitem", { name: label })).toBeVisible();
    }
    fireEvent.click(within(menu).getByRole("menuitem", { name: /Produtos.*4/ }));
    expect(select).toHaveBeenCalledWith("produtos");
  });

  it("preserva permissões e atalhos originais", () => {
    expect(getPdvTabs(true).map(t => [t.id, t.key])).toEqual([
      ["pdv", "1"], ["comandas", "2"], ["mesas", "9"], ["cozinha", "3"],
      ["produtos", "4"], ["caixa", "5"], ["fiscal", "n"], ["ajustes", "6"],
      ["historico", "7"], ["admin", "8"], ["desempenho", "d"], ["saude", "s"],
      ["rotas", "r"], ["clientes", "0"], ["whatsapp", "w"], ["cardapio", "c"],
    ]);
    expect(getPdvTabs(false).map(t => t.id)).toEqual(["pdv", "comandas", "mesas", "cozinha", "caixa", "historico", "rotas"]);
    render(<PdvNavigation admin={false} tab="pdv" onSelect={vi.fn()} badges={{}}/>);
    expect(screen.queryByRole("button", { name: "Sistema" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Administração" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vendas" })).toBeVisible();
  });
});
