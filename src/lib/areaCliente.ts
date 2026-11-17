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
