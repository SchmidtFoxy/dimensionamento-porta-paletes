// Dados da empresa que emite as propostas. Ficam no navegador (valem para todos os projetos)
// e não vão no JSON nem no link do projeto. Em outra aplicação, use definirEmpresa().

export interface Empresa {
  nome: string;
  cnpj: string;
  endereco: string;
  telefone: string;
  email: string;
  site: string;
  /** Quem assina a proposta */
  responsavel: string;
  cargo: string;
  /** Logo como data URL (PNG ou JPEG); vazio = sem logo */
  logo: string;
  /** Cor dos títulos e faixas da proposta */
  cor: string;
}

export const EMPRESA_VAZIA: Empresa = { nome: '', cnpj: '', endereco: '', telefone: '', email: '', site: '', responsavel: '', cargo: '', logo: '', cor: '#24247d' };

const CHAVE = 'rack-configurator:empresa';
type Armazem = Pick<Storage, 'getItem' | 'setItem'>;

const texto = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');

/** Aceita só o que for válido (a logo precisa ser uma imagem PNG/JPEG em data URL, até ~1,5 MB). */
export function normalizarEmpresa(v: unknown): Empresa {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const logo = typeof o.logo === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(o.logo) && o.logo.length < 2_000_000 ? o.logo : '';
  const cor = typeof o.cor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.cor) ? o.cor : EMPRESA_VAZIA.cor;
  return {
    nome: texto(o.nome),
    cnpj: texto(o.cnpj, 30),
    endereco: texto(o.endereco, 300),
    telefone: texto(o.telefone, 60),
    email: texto(o.email, 120),
    site: texto(o.site, 120),
    responsavel: texto(o.responsavel, 120),
    cargo: texto(o.cargo, 120),
    logo,
    cor,
  };
}

let empresaFixa: Empresa | null = null;

/** Para quem embute o configurador: fixa os dados da empresa (não usa o navegador). */
export function definirEmpresa(v: unknown): void {
  empresaFixa = normalizarEmpresa(v);
}

export function lerEmpresa(armazem: Armazem | null = typeof localStorage === 'undefined' ? null : localStorage): Empresa {
  if (empresaFixa) return empresaFixa;
  try {
    return normalizarEmpresa(JSON.parse(armazem?.getItem(CHAVE) ?? '{}'));
  } catch {
    return { ...EMPRESA_VAZIA };
  }
}

/** Grava; devolve false se o navegador recusar (sem espaço, modo privado...). */
export function guardarEmpresa(e: Empresa, armazem: Armazem | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  if (empresaFixa) {
    empresaFixa = normalizarEmpresa(e);
    return true;
  }
  try {
    armazem?.setItem(CHAVE, JSON.stringify(normalizarEmpresa(e)));
    return true;
  } catch {
    return false;
  }
}
