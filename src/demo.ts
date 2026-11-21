// Demonstração do tour: o projeto de exemplo cresce em etapas, de um módulo só até o armazém completo
// com o galpão, para o tour mostrar o que a ferramenta faz em ordem crescente de impressão.
// Cada etapa é um projeto inteiro (o tour aplica um por vez e, no fim, devolve o projeto do usuário).
// Sem DOM.

import { montarArmazem } from './montagem.ts';
import { aplicarModeloGalpao } from './cenario.ts';
import { configPadrao, novoId, type Bloco, type RackConfig } from './modelo.ts';

export type EtapaDemo = 'modulo' | 'niveis' | 'bloco' | 'duplo' | 'cargas' | 'blocos' | 'galpao';

const bloco = (tipo: Bloco['tipo'], modulos: number): Bloco => ({ id: novoId(), tipo, modulos, especiais: [], corredorApos: null });

/** Projeto de exemplo na etapa pedida da demonstração. */
export function projetoDemo(etapa: EtapaDemo): RackConfig {
  const c = configPadrao();
  c.projeto.nome = 'Exemplo do tour';
  c.cenario.galpao = false;
  c.palete.tipoCarga = 'caixas';
  const ordem: EtapaDemo[] = ['modulo', 'niveis', 'bloco', 'duplo', 'cargas', 'blocos', 'galpao'];
  const ate = (e: EtapaDemo) => ordem.indexOf(etapa) >= ordem.indexOf(e);

  // 1. um módulo: dois quadros, longarinas e paletes
  c.layout.blocos = [bloco('simples', 1)];
  c.planos = c.planos.slice(0, 3);
  // 2. mais níveis até perto do topo
  if (ate('niveis')) c.planos = configPadrao().planos;
  // 3. o módulo vira um bloco
  if (ate('bloco')) c.layout.blocos[0].modulos = 8;
  // 4. simples → duplo (costas com costas)
  if (ate('duplo')) c.layout.blocos[0].tipo = 'dupla';
  // 5. cargas diferentes: níveis de baixo mais pesados, outros tipos de carga em alguns níveis
  if (ate('cargas')) {
    c.planos.forEach((p, i) => (p.carga = i < 2 ? 2400 : 1600));
    const id = c.layout.blocos[0].id;
    c.palete.trocas = [
      { blocoId: id, mod: null, nivel: 'piso', tipo: 'tambores' },
      { blocoId: id, mod: 2, nivel: null, tipo: 'sacaria' },
      { blocoId: id, mod: 5, nivel: c.planos[3].id, tipo: 'bobinas' },
    ];
  }
  // 6. novos blocos, com corredores
  if (ate('blocos')) {
    c.layout.blocos = [c.layout.blocos[0], bloco('dupla', 8), bloco('dupla', 8), bloco('simples', 8)];
    c.palete.trocas = [];
  }
  // 7. dentro de um centro de distribuição, com docas, picking e a estrutura encaixada (milhares de posições)
  if (ate('galpao')) {
    aplicarModeloGalpao(c, 'cd');
    c.rapido.arranjo = 'auto';
    montarArmazem(c);
  }
  return c;
}
