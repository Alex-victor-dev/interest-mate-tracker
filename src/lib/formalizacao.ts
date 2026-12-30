export type StatusFormalizacao =
  | "LINK_GERADO"
  | "AGUARDANDO_PREENCHIMENTO"
  | "AGUARDANDO_ASSINATURA_CLIENTE"
  | "AGUARDANDO_REVISAO_ADMINISTRADOR"
  | "AGUARDANDO_ASSINATURA_CREDOR"
  | "CONCLUIDO"
  | "REJEITADO"
  | "EXPIRADO"
  | "CANCELADO";

export const rotuloFormalizacao: Record<StatusFormalizacao, string> = {
  LINK_GERADO: "Link gerado",
  AGUARDANDO_PREENCHIMENTO: "Aguardando preenchimento",
  AGUARDANDO_ASSINATURA_CLIENTE: "Aguardando aceite do cliente",
  AGUARDANDO_REVISAO_ADMINISTRADOR: "Aguardando sua revisão",
  AGUARDANDO_ASSINATURA_CREDOR: "Aguardando sua aprovação",
  CONCLUIDO: "Concluído",
  REJEITADO: "Rejeitado",
  EXPIRADO: "Expirado",
  CANCELADO: "Cancelado",
};

/** Documentos que o cliente anexa no link (o tipo fica no nome do arquivo). */
export const TIPOS_ANEXO = {
  rg: "RG ou CNH (documento com foto)",
  selfie: "Foto sua segurando o documento ao lado do rosto",
  cpf: "CPF",
  endereco: "Comprovante de endereço",
  outro: "Outro documento",
} as const;
export type TipoAnexo = keyof typeof TIPOS_ANEXO;
export const ANEXOS_OBRIGATORIOS: TipoAnexo[] = ["rg", "selfie", "endereco"];
/** Anexos antigos (sem tipo no nome) eram sempre documento de identificação. */
export const tipoDoAnexo = (caminho: string): TipoAnexo =>
  (caminho.match(/anexo-(rg|selfie|cpf|endereco|outro)-/)?.[1] as TipoAnexo | undefined) ?? "rg";
export const anexosFaltando = (tipos: TipoAnexo[]) => ANEXOS_OBRIGATORIOS.filter((t) => !tipos.includes(t));

/** Localização do cliente no aceite; precisa bater com o comprovante de endereço. */
export type Localizacao = {
  lat: number; lng: number; precisao: number; em: string;
  /** Distância em metros até o endereço informado; null quando o endereço não foi achado no mapa. */
  distancia?: number | null;
};
export const LIMITE_LOCALIZACAO_M = 50;
/** Leitura confiável para o limite de 50 m: a margem de erro do aparelho não pode passar dele. */
export const localizacaoPrecisa = (precisao: number) => precisao <= LIMITE_LOCALIZACAO_M;
type Ponto = { lat: number; lng: number };
/** Distância em linha reta entre dois pontos, em metros. */
export function distanciaMetros(a: Ponto, b: Ponto) {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
/** Até 50 m do endereço = perto; acima = distante; sem endereço achado = conferir no mapa. */
export const situacaoLocalizacao = (distancia: number | null | undefined) =>
  distancia == null ? "conferir" : distancia <= LIMITE_LOCALIZACAO_M ? "perto" : "distante";
export const mapaDoPonto = (l: Pick<Localizacao, "lat" | "lng">) => `https://www.google.com/maps?q=${l.lat},${l.lng}`;
export const mapaDoEndereco = (endereco: string, cep: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${endereco} ${cep}`.trim())}`;

/** Etapas em que o cliente ainda pode mexer no link. */
export const ETAPAS_CLIENTE: StatusFormalizacao[] = [
  "LINK_GERADO",
  "AGUARDANDO_PREENCHIMENTO",
  "AGUARDANDO_ASSINATURA_CLIENTE",
];

/** Status efetivo considerando a validade do link. */
export function statusEfetivo(status: StatusFormalizacao, expiraEm: string, agora = new Date()) {
  if (ETAPAS_CLIENTE.includes(status) && new Date(expiraEm).getTime() < agora.getTime()) return "EXPIRADO";
  return status;
}

export type DadosCliente = {
  nome: string;
  cpf: string;
  rg: string;
  nascimento: string; // aaaa-mm-dd
  telefone: string;
  email: string;
  endereco: string;
  cep: string;
};

export type DadosCredor = {
  nome: string;
  cpf: string;
  rg?: string | null;
  endereco?: string | null;
  cidade?: string | null;
  telefone?: string | null;
  email?: string | null;
};

export const soDig = (s: string) => (s ?? "").replace(/\D/g, "");

export function cpfValido(cpf: string) {
  const d = soDig(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export const telefoneValido = (t: string) => {
  const d = soDig(t);
  return d.length === 10 || d.length === 11;
};

/** RG: 5 a 14 caracteres (números, podendo terminar em X), sem todos os dígitos iguais. */
export function rgValido(rg: string) {
  const r = (rg ?? "").toUpperCase().replace(/[^0-9X]/g, "");
  if (r.length < 5 || r.length > 14) return false;
  if (!/^\d+X?$/.test(r)) return false;
  return !/^(\d)\1+$/.test(r.replace("X", ""));
}

export const formatarCpf = (cpf: string) =>
  soDig(cpf).replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");

/** Uma proposta ligada a um cadastro existente deve conservar exatamente o CPF desse cadastro. */
export const cpfVinculadoConfere = (cpfCadastro: string | null | undefined, cpfProposta: string) => {
  const cadastro = soDig(cpfCadastro ?? "");
  return cadastro.length === 11 && cadastro === soDig(cpfProposta);
};

export function validarCliente(c: Partial<DadosCliente>): string | null {
  if (!c.nome || c.nome.trim().split(/\s+/).length < 2) return "Informe o nome completo.";
  if (!cpfValido(c.cpf ?? "")) return "CPF inválido.";
  if (!c.rg?.trim()) return "Informe o RG.";
  if (!rgValido(c.rg)) return "RG inválido (confira os números).";
  if (!c.nascimento || !/^\d{4}-\d{2}-\d{2}$/.test(c.nascimento)) return "Informe a data de nascimento.";
  if (!telefoneValido(c.telefone ?? "")) return "Telefone inválido (DDD + número).";
  if (!c.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) return "E-mail inválido.";
  if (!c.endereco?.trim()) return "Informe o endereço completo.";
  if (soDig(c.cep ?? "").length !== 8) return "CEP inválido.";
  return null;
}

const UN = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CEN = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function ate999(n: number): string {
  if (n === 100) return "cem";
  const c = Math.floor(n / 100), r = n % 100;
  const partes: string[] = [];
  if (c) partes.push(CEN[c] ?? "");
  if (r < 20) {
    if (r) partes.push(UN[r] ?? "");
  } else {
    const d = Math.floor(r / 10), u = r % 10;
    partes.push(u ? `${DEZ[d]} e ${UN[u]}` : (DEZ[d] ?? ""));
  }
  return partes.join(" e ");
}

function inteiroExtenso(n: number): string {
  if (n === 0) return "zero";
  const milhoes = Math.floor(n / 1_000_000), milhares = Math.floor((n % 1_000_000) / 1000), resto = n % 1000;
  const partes: string[] = [];
  if (milhoes) partes.push(milhoes === 1 ? "um milhão" : `${ate999(milhoes)} milhões`);
  if (milhares) partes.push(milhares === 1 ? "mil" : `${ate999(milhares)} mil`);
  if (resto) partes.push(ate999(resto));
  if (partes.length > 1 && resto && (resto < 100 || resto % 100 === 0)) {
    const ult = partes.pop()!;
    return `${partes.join(" ")} e ${ult}`;
  }
  return partes.join(" ");
}

/** Valor em reais por extenso, ex.: 1500.5 -> "mil e quinhentos reais e cinquenta centavos". */
export function valorPorExtenso(valor: number) {
  const reais = Math.floor(valor + 1e-9);
  const centavos = Math.round((valor - reais) * 100);
  const partes: string[] = [];
  if (reais) {
    const sufixo = reais % 1_000_000 === 0 ? " de reais" : "";
    partes.push(`${inteiroExtenso(reais)}${sufixo} ${reais === 1 ? "real" : "reais"}`.replace(" de reais reais", " de reais"));
  }
  if (centavos) partes.push(`${inteiroExtenso(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`);
  return partes.join(" e ") || "zero reais";
}

export function linkWhatsApp(link: string, nomeCredor: string) {
  const msg = `Olá! Aqui é ${nomeCredor}. Segue o link para você preencher seus dados, anexar seus documentos e confirmar a promissória do nosso empréstimo: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}
