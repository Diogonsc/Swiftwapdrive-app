import { render, screen } from "@testing-library/react";
import { ptBR } from "date-fns/locale";
import { describe, expect, it } from "vitest";
import { Calendar } from "@/components/ui/calendar";

describe("Calendar (DatePicker)", () => {
  it("mantém grade fixa de 7 colunas com cabeçalho e dias alinhados", () => {
    const { container } = render(
      <Calendar
        mode="single"
        locale={ptBR}
        defaultMonth={new Date(2026, 11, 1)}
        selected={new Date(2026, 11, 19)}
      />,
    );

    // Tabela em layout fixo: colunas iguais, sem depender do conteúdo.
    const table = container.querySelector("table");
    expect(table).not.toBeNull();
    expect(table?.className).toContain("table-fixed");
    expect(table?.className).toContain("w-full");

    // Cabeçalho pt-BR centralizado, sem flex-1 em célula de tabela
    // (era a causa dos dias da semana grudados: "dom seg ter...").
    const headCells = container.querySelectorAll("thead th");
    expect(headCells).toHaveLength(7);
    expect([...headCells].map((cell) => cell.textContent?.trim().toLowerCase())).toEqual([
      "dom",
      "seg",
      "ter",
      "qua",
      "qui",
      "sex",
      "sab",
    ]);
    headCells.forEach((cell) => {
      expect(cell.className).toContain("text-center");
      expect(cell.className).not.toContain("flex-1");
    });

    // Linhas sem flex: quem manda na grade é a tabela.
    container.querySelectorAll("tbody tr").forEach((row) => {
      expect(row.className).not.toContain("flex");
      expect(row.querySelectorAll("td")).toHaveLength(7);
    });

    // Dia selecionado é botão quadrado centralizado, não faixa w-full.
    const selected = container.querySelector('button[aria-selected="true"]');
    expect(selected).not.toBeNull();
    expect(selected?.textContent?.trim()).toBe("19");
    expect(selected?.className).toContain("w-9");
    expect(selected?.className).toContain("h-9");
    expect(selected?.className.split(/\s+/)).not.toContain("w-full");
    expect(screen.getByText(/dezembro.*2026/i)).toBeInTheDocument();
  });
});
