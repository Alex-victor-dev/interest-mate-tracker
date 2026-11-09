import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { dataISO, numeroBR, validar } from "./salvarDocumento";

describe("conversões", () => {
  it("valor BR", () => expect(numeroBR("2.500,00")).toBe(2500));
  it("data", () => expect(dataISO("10/03/2026")).toBe("2026-03-10"));
  it("CPF incompleto bloqueia", () =>
    expect(validar({ nome: "A B", cpf: "123", valor: "1,00", taxa: "", dataEmprestimo: "01/01/2026", vencimento: "" })).toMatch(/CPF/));
});
