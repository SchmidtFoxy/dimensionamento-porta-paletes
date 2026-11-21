// Link compartilhável: o projeto inteiro vai compactado no trecho "#p=..." do endereço.
// Nada é enviado a servidor algum — quem abre o link recebe o projeto pelo próprio endereço.

import { bytesParaTexto, compactar, descompactar, textoParaBytes } from './compactacao.ts';
import type { RackConfig } from './modelo.ts';

const PREFIXO = '#p=';

export function codificarProjeto(cfg: RackConfig): string {
  // as revisões não vão no link (deixariam o endereço enorme); ficam no arquivo e nos projetos salvos
  const bytes = compactar(textoParaBytes(JSON.stringify({ ...cfg, revisoes: [] })), 9);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Devolve o JSON bruto (ainda não saneado) ou null se o texto não for um projeto válido. */
export function decodificarProjeto(codigo: string): unknown {
  try {
    const b64 = codigo.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(bytesParaTexto(descompactar(bytes)));
  } catch {
    return null;
  }
}

export const linkDoProjeto = (cfg: RackConfig, base: string): string => `${base.split('#')[0]}${PREFIXO}${codificarProjeto(cfg)}`;

/** Lê o projeto do endereço atual, se houver. */
export function projetoDoEndereco(hash: string): unknown {
  return hash.startsWith(PREFIXO) ? decodificarProjeto(hash.slice(PREFIXO.length)) : null;
}
