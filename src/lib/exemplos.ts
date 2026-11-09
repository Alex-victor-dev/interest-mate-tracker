// Dados DEMONSTRATIVOS — apenas para visualizar as telas. Não são empréstimos reais.
export type SituacaoEmp = "pago" | "pendente" | "vencido";

export type ClienteEx = { id: string; nome: string; cpf: string; telefone: string };
export type EmprestimoEx = {
  id: string;
  clienteId: string;
  valor: number;
  taxa: number;
  data: string;
  vencimento: string;
  recebido: number;
  situacao: SituacaoEmp;
  documentos: string[];
};

export const clientesExemplo: ClienteEx[] = [
  { id: "c1", nome: "Cliente Exemplo A", cpf: "000.000.000-01", telefone: "(00) 00000-0001" },
  { id: "c2", nome: "Cliente Exemplo B", cpf: "000.000.000-02", telefone: "(00) 00000-0002" },
  { id: "c3", nome: "Cliente Exemplo C", cpf: "000.000.000-03", telefone: "(00) 00000-0003" },
];

export const emprestimosExemplo: EmprestimoEx[] = [
  { id: "e1", clienteId: "c1", valor: 1000, taxa: 5, data: "2026-01-10", vencimento: "2026-06-10", recebido: 1000, situacao: "pago", documentos: ["exemplo-promissoria-A.pdf"] },
  { id: "e2", clienteId: "c2", valor: 2500, taxa: 4, data: "2026-03-05", vencimento: "2026-12-05", recebido: 500, situacao: "pendente", documentos: ["exemplo-reconhecimento-B.pdf", "exemplo-promissoria-B.pdf"] },
  { id: "e3", clienteId: "c3", valor: 800, taxa: 6, data: "2026-02-01", vencimento: "2026-08-01", recebido: 0, situacao: "vencido", documentos: ["exemplo-promissoria-C.pdf"] },
];

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dataBR = (iso: string) => iso.split("-").reverse().join("/");
export const nomeCliente = (id: string) => clientesExemplo.find((c) => c.id === id)?.nome ?? "—";
