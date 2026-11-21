// Etapas do dinâmico e do push back no painel: módulos, canais e palete; níveis e inclinação; perfis;
// resumo. Os dois produtos usam as mesmas etapas (cada um com a sua configuração em cfg.dinamico /
// cfg.pushBack).

import { ACOS, PERFIS_COLUNA, PERFIS_LONGARINA, codigoLongarina, perfilColuna, perfilLongarina } from './catalogo.ts';
import { encaixarFluxo, NOME_SISTEMA, fluxoDe, geometriaFluxo, quantitativosFluxo, sistemaDe, verificarFluxo } from './fluxo.ts';
import { LIMITES, LIMITES_FLUXO, novoId, type ConfigFluxo, type RackConfig } from './modelo.ts';
import { campoNumero, campoSelect, grade, h, medidor, secao, type Etapa, listaAvisos, secaoEncaixe, secaoOrcamento } from './painel.ts';

const kg = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} kg`;
const mexer = (c: RackConfig, fn: (x: ConfigFluxo) => void) => fn(c[sistemaDe(c)]);

const etapaCanais: Etapa = {
  id: 'layout',
  titulo: 'Módulos, canais e palete',
  pergunta: 'Quantos módulos, quantos canais em cada um e quantos paletes por canal?',
  render(ctx) {
    const { cfg } = ctx;
    const f = fluxoDe(cfg);
    const sis = sistemaDe(cfg);
    const L = LIMITES_FLUXO;
    const mudar = (fn: (x: ConfigFluxo) => void, final = true) => ctx.alterar((c) => mexer(c, fn), final);
    const resumo = h('p', { class: 'rc-nota' });
    const atualizar = () => {
      const g = geometriaFluxo(ctx.cfg);
      resumo.textContent = `${g.posicoes.toLocaleString('pt-BR')} posições · vão de ${g.vao} mm · ocupa ${(g.largura / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} × ${(g.profundidade / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m · queda de ${Math.round(g.queda)} mm`;
    };
    atualizar();
    const el = h(
      'div',
      {},
      h(
        'p',
        { class: 'rc-dica-txt' },
        sis === 'dinamico'
          ? 'Dinâmico: o palete entra pelo lado alto e desce por gravidade até o lado da retirada (o primeiro que entra é o primeiro que sai). Precisa de corredor dos dois lados.'
          : 'Push back: o palete novo empurra os anteriores para trás sobre carrinhos (o último que entra é o primeiro que sai). Um corredor só.',
      ),
      secao(
        'Módulos e canais',
        grade(
          campoNumero('Módulos lado a lado', f.modulos, L.modulos, (v, fi) => mudar((x) => (x.modulos = Math.round(v)), fi)),
          campoNumero('Canais por módulo', f.canais, L.canais, (v, fi) => mudar((x) => (x.canais = Math.round(v)), fi)),
          campoNumero('Paletes por canal', f.profundidadePaletes, sis === 'pushBack' ? L.profundidadePushBack : L.profundidadePaletes, (v, fi) => mudar((x) => (x.profundidadePaletes = Math.round(v)), fi)),
          campoNumero('Inclinação da pista', f.inclinacao, L.inclinacao, (v, fi) => mudar((x) => (x.inclinacao = Math.round(v * 10) / 10), fi), { un: '%', passo: 0.5 }),
          campoNumero('Distância entre quadros', f.passoProfundidade, L.passoProfundidade, (v, fi) => mudar((x) => (x.passoProfundidade = Math.round(v)), fi), { un: 'mm', passo: 50 }),
        ),
        resumo,
      ),
      secaoEncaixe(ctx, 'Diga o espaço livre e o configurador calcula quantos módulos (na largura) e quantos paletes por canal (na profundidade) cabem.', (c, l, p) => {
        const r = encaixarFluxo(c, l, p);
        return r && `${r.modulos} módulo(s) × ${r.paletes} paletes por canal.`;
      }),
      secao(
        'Palete e carga',
        grade(
          campoNumero('Largura (frente)', cfg.palete.largura, LIMITES.paleteLargura, (v, fi) => ctx.alterar((c) => (c.palete.largura = Math.round(v)), fi), { un: 'mm', passo: 10 }),
          campoNumero('Profundidade (ao longo do canal)', cfg.palete.profundidade, LIMITES.paleteProfundidade, (v, fi) => ctx.alterar((c) => (c.palete.profundidade = Math.round(v)), fi), { un: 'mm', passo: 10 }),
          campoNumero('Altura com a carga', cfg.palete.alturaCarga, LIMITES.alturaCarga, (v, fi) => ctx.alterar((c) => (c.palete.alturaCarga = Math.round(v)), fi), { un: 'mm', passo: 10 }),
          campoNumero('Peso do palete carregado', f.cargaPalete, L.cargaPalete, (v, fi) => mudar((x) => (x.cargaPalete = Math.round(v)), fi), { un: 'kg', passo: 50 }),
        ),
        h('p', { class: 'rc-dica-txt' }, `${NOME_SISTEMA[sis]} pede palete em bom estado e com a base adequada aos ${sis === 'dinamico' ? 'roletes' : 'carrinhos'}: confirme o modelo com o fabricante.`),
      ),
    );
    return { el, atualizar };
  },
};

const etapaNiveis: Etapa = {
  id: 'planos',
  titulo: 'Níveis',
  pergunta: 'Altura das colunas e de cada nível (no lado alto, a entrada).',
  render(ctx) {
    const { cfg } = ctx;
    const f = fluxoDe(cfg);
    const L = LIMITES_FLUXO;
    const g = geometriaFluxo(cfg);
    const mudar = (fn: (x: ConfigFluxo) => void, final = true) => ctx.alterar((c) => mexer(c, fn), final);
    const distribuir = () =>
      mudar((x) => {
        const passo = Math.ceil((cfg.palete.alturaCarga + 250) / 50) * 50;
        const primeiro = Math.ceil((g.queda + 150) / 50) * 50;
        const topoMax = Math.min(x.altura - 300, cfg.checklist.peDireito - cfg.palete.alturaCarga - 250);
        const alturas: number[] = [];
        for (let y = primeiro; y <= topoMax && alturas.length < L.maxNiveis; y += passo) alturas.push(y);
        if (alturas.length) x.niveis = alturas.map((altura) => ({ id: novoId(), altura }));
      });
    const linhas = [...f.niveis].reverse().map((nv, ri) => {
      const i = f.niveis.length - 1 - ri;
      return h(
        'div',
        { class: 'rc-linha-nivel' },
        campoNumero(`Nível ${i + 1} (saída a ${Math.round(nv.altura - g.queda)} mm)`, nv.altura, L.nivel, (v, fi) => mudar((x) => {
          const alvo = x.niveis.find((q) => q.id === nv.id);
          if (alvo) alvo.altura = Math.round(v);
          if (fi) x.niveis.sort((a, b) => a.altura - b.altura);
        }, fi), { un: 'mm', passo: 50 }),
        h('button', { type: 'button', class: 'rc-icone', 'aria-label': `Tirar o nível ${i + 1}`, disabled: f.niveis.length <= 1, onclick: () => mudar((x) => (x.niveis = x.niveis.filter((q) => q.id !== nv.id))) }, '✕'),
      );
    });
    const el = h(
      'div',
      {},
      secao(
        'Colunas',
        grade(
          campoNumero('Altura das colunas', f.altura, L.altura, (v, fi) => mudar((x) => (x.altura = Math.round(v)), fi), { un: 'mm', passo: 50 }),
          campoNumero('Pé-direito disponível', cfg.checklist.peDireito, LIMITES.peDireito, (v, fi) => ctx.alterar((c) => (c.checklist.peDireito = Math.round(v)), fi), { un: 'mm', passo: 100 }),
        ),
      ),
      secao(
        'Níveis (altura da longarina na entrada)',
        ...linhas,
        h(
          'div',
          { class: 'rc-acoes' },
          h('button', { type: 'button', class: 'rc-btn', disabled: f.niveis.length >= L.maxNiveis, onclick: () => mudar((x) => x.niveis.push({ id: novoId(), altura: Math.min(L.nivel[1], (x.niveis[x.niveis.length - 1]?.altura ?? 0) + cfg.palete.alturaCarga + 250) })) }, '+ Nível'),
          h('button', { type: 'button', class: 'rc-btn primario', onclick: distribuir, title: 'Põe o máximo de níveis que cabem, com o primeiro acima do piso na saída' }, 'Distribuir pelo pé-direito'),
        ),
        h('p', { class: 'rc-dica-txt' }, `Com ${f.inclinacao}% a pista desce ${Math.round(g.queda)} mm da entrada até a saída.`),
      ),
    );
    return { el };
  },
};

const etapaPerfis: Etapa = {
  id: 'colunas',
  titulo: 'Perfis',
  pergunta: 'Coluna e longarina da estrutura.',
  render(ctx) {
    const { cfg } = ctx;
    const f = fluxoDe(cfg);
    const pc = perfilColuna(cfg.coluna.perfilId);
    const pl = perfilLongarina(f.longarinaId);
    const v = verificarFluxo(cfg);
    const medLong = medidor();
    medLong.definir(v.longarina.aproveitamento);
    const medCol = medidor();
    medCol.definir(v.coluna.aproveitamento);
    const el = h(
      'div',
      {},
      secao(
        'Coluna',
        grade(
          campoSelect(
            'Perfil',
            PERFIS_COLUNA.map((p) => [p.id, `Coluna ${p.nome} — ${p.b} × ${p.d} mm`] as [string, string]),
            cfg.coluna.perfilId,
            (val) =>
              ctx.alterar((c) => {
                c.coluna.perfilId = val;
                const esps = perfilColuna(val).espessuras;
                if (!esps.includes(c.coluna.espessura)) c.coluna.espessura = esps[0];
              }, true),
          ),
          campoSelect('Chapa (espessura)', pc.espessuras.map((t) => [t, `${t.toFixed(2)} mm`] as [number, string]), cfg.coluna.espessura, (val) => ctx.alterar((c) => (c.coluna.espessura = val), true)),
          campoSelect('Aço', ACOS.map((a) => [a.id, a.nome] as [string, string]), cfg.coluna.acoId, (val) => ctx.alterar((c) => (c.coluna.acoId = val), true)),
        ),
        h('p', { class: 'rc-nota' }, `Coluna interna: ${kg(v.coluna.cargaKg)} de ${kg(v.coluna.capacidadeKg)} estimados`),
        medCol.el,
      ),
      secao(
        'Longarina (uma em cada linha de quadros, por nível)',
        grade(
          campoSelect(
            'Perfil',
            PERFIS_LONGARINA.map((p) => [p.id, p.nome] as [string, string]),
            f.longarinaId,
            (val) =>
              ctx.alterar((c) =>
                mexer(c, (x) => {
                  x.longarinaId = val;
                  const esps = perfilLongarina(val).espessuras;
                  if (!esps.includes(x.espessura)) x.espessura = esps[esps.length - 1];
                }),
              true),
          ),
          campoSelect('Chapa (espessura)', pl.espessuras.map((t) => [t, `${t.toFixed(2)} mm`] as [number, string]), f.espessura, (val) => ctx.alterar((c) => mexer(c, (x) => (x.espessura = val)), true)),
        ),
        h('p', { class: 'rc-nota' }, `${codigoLongarina(f.longarinaId, f.espessura)}: ${kg(v.longarina.cargaKg)} por longarina interna`),
        medLong.el,
      ),
    );
    return { el };
  },
};

const etapaResumo: Etapa = {
  id: 'resumo',
  titulo: 'Resumo',
  pergunta: 'Verificação, quantidades e relatório.',
  render(ctx) {
    const { cfg } = ctx;
    const v = verificarFluxo(cfg);
    const q = quantitativosFluxo(cfg);
    const el = h(
      'div',
      {},
      h('div', { class: `rc-veredito ${v.ok ? 'ok' : 'erro'}` }, v.ok ? '✔ Pré-dimensionamento atendido' : '✖ Há itens reprovados no pré-dimensionamento'),
      v.avisos.length ? listaAvisos(ctx, v.avisos) : null,
      secao(
        'Totais',
        h(
          'div',
          { class: 'rc-totais' },
          h('div', {}, h('b', {}, q.posicoes.toLocaleString('pt-BR')), 'posições-palete'),
          h('div', {}, h('b', {}, `${(q.cargaTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`), 'carga total'),
          h('div', {}, h('b', {}, kg(q.pesoAco)), 'aço (colunas + longarinas)'),
        ),
      ),
      secao(
        'Quantitativos',
        h(
          'table',
          { class: 'rc-tabela' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', {}, 'Especificação'), h('th', { class: 'num' }, 'Qtd.'))),
          h('tbody', {}, ...q.itens.map((i) => h('tr', {}, h('td', {}, i.item), h('td', {}, i.descricao), h('td', { class: 'num' }, `${i.quantidade.toLocaleString('pt-BR')} ${i.unidade}`)))),
        ),
      ),
      secaoOrcamento(ctx, (c) => quantitativosFluxo(c).itens),
      h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn primario', onclick: () => ctx.imprimirRelatorio() }, 'Relatório (imprimir / PDF)')),
    );
    return { el };
  },
};

export const ETAPAS_FLUXO: Etapa[] = [etapaCanais, etapaNiveis, etapaPerfis, etapaResumo];
