/** Regras puras da área do cliente (código de acesso e proteção contra tentativas). */

// Sem letras/números ambíguos (0/O, 1/I/L).
export const ALFABETO_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TAMANHO_CODIGO = 8;
export const MAX_FALHAS = 5;
export const BLOQUEIO_MINUTOS = 15;

/** Código aleatório criptográfico (rejeição de viés). */
export function gerarCodigo(aleatorio: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const limite = 256 - (256 % ALFABETO_CODIGO.length);
  let saida = "";
  while (saida.length < TAMANHO_CODIGO) {
    for (const b of aleatorio(16)) {
      if (b < limite && saida.length < TAMANHO_CODIGO) saida += ALFABETO_CODIGO[b % ALFABETO_CODIGO.length];
    }
  }
  return saida;
}

export const normalizarCodigo = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Compara em tempo constante (mesmo tamanho). */
export function codigoConfere(digitado: string, salvo: string | null) {
  if (!salvo) return false;
  const a = normalizarCodigo(digitado);
  if (a.length !== salvo.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ salvo.charCodeAt(i);
  return d === 0;
}

export const estaBloqueado = (bloqueadoAte: string | null, agora = Date.now()) =>
  !!bloqueadoAte && new Date(bloqueadoAte).getTime() > agora;

/** Estado após uma tentativa errada: bloqueia por BLOQUEIO_MINUTOS ao atingir MAX_FALHAS. */
export function aposFalha(falhas: number, agora = Date.now()) {
  const n = falhas + 1;
  if (n >= MAX_FALHAS) return { tentativas_falhas: 0, bloqueado_ate: new Date(agora + BLOQUEIO_MINUTOS * 60000).toISOString() };
  return { tentativas_falhas: n, bloqueado_ate: null };
}

export const tokenLinkValido = (t: string) => /^[a-f0-9]{64}$/.test(t);

// ---------- Comprovante enviado pelo cliente (só pedido; confirmação é do credor) ----------

export const FORMAS_PAGAMENTO = { pix: "Pix", transferencia: "Transferência", dinheiro: "Dinheiro", boleto: "Boleto", outro: "Outro" } as const;
export type FormaPagamento = keyof typeof FORMAS_PAGAMENTO;
export const TIPOS_COMPROVANTE = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as const;
export const MAX_COMPROVANTE_BYTES = 5 * 1024 * 1024;

/**
 * Confere o que o cliente informou contra as regras atuais. Retorna a mensagem de erro ou null.
 * jurosRestantes = juros do período ainda não pagos na cobrança.
 */
export function erroComprovante(i: {
  jurosRestantes: number;
  previsto: number;
  valorJuros: number;
  valorAmortizacao: number;
  amortizacaoHabilitada: boolean;
  /** Mínimo de principal; padrão 2× os juros do período. */
  minimoAmortizacao?: number;
}): string | null {
  const r = (n: number) => Math.round(n * 100) / 100;
  if (!(i.valorJuros >= 0) || !(i.valorAmortizacao >= 0)) return "Valores inválidos.";
  if (r(i.valorJuros + i.valorAmortizacao) <= 0) return "Informe o valor pago.";
  if (r(i.valorJuros) > r(i.jurosRestantes)) return "O valor de juros é maior que o que falta nesta cobrança.";
  if (i.valorAmortizacao > 0) {
    if (!i.amortizacaoHabilitada) return "A amortização não está liberada neste empréstimo.";
    if (r(i.valorJuros) < r(i.jurosRestantes)) return "Para amortizar, pague os juros do período por inteiro.";
    const min = i.minimoAmortizacao ?? 2 * i.previsto;
    if (r(i.valorAmortizacao) < r(min)) return `Amortização mínima: ${min.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`;
  }
  return null;
}

export type TipoMinimoAmortizacao = "percentual_juros" | "valor";
/** Mínimo de principal por amortização. Sem configuração: 2× os juros do período (mesma regra do banco). */
export function minimoAmortizacao(tipo: string | null | undefined, valor: number | null | undefined, jurosPeriodo: number): number {
  const v = Number(valor ?? 0);
  if (tipo === "valor" && v > 0) return Math.round(v * 100) / 100;
  if (tipo === "percentual_juros" && v > 0) return Math.round(jurosPeriodo * v) / 100;
  return Math.round(jurosPeriodo * 200) / 100;
}
