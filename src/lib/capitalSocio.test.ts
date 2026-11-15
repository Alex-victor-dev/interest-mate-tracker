import { expect, it } from "vitest";
import { dividirCapitalSocio } from "./capitalSocio";

it("divide uma taxa recebida de 10% em 6% para o dono do capital e 4% para o intermediário", () => {
  expect(dividirCapitalSocio(5000, 10, 6, true)).toEqual({ total: 500, socio: 300, seu: 200 });
});
it("permite taxas diferentes por empréstimo", () => {
  expect(dividirCapitalSocio(1000, 30, 20, true)).toEqual({ total: 300, socio: 200, seu: 100 });
});
it("não permite repassar mais juros do que recebe", () => {
  expect(() => dividirCapitalSocio(1000, 10, 11, true)).toThrow();
});
it("capital próprio deixa todos os juros com o usuário", () => {
  expect(dividirCapitalSocio(5000, 10, 0, false)).toEqual({ total: 500, socio: 0, seu: 500 });
});