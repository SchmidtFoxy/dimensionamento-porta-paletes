// Etapas do drive-in no painel: ruas e palete, níveis, perfis e o resumo (verificação e quantitativos).
// Os ids reaproveitam as poses de câmera do 3D ('layout', 'planos', 'colunas', 'resumo').

import { ACOS, PERFIS_COLUNA, perfilColuna } from './catalogo.ts';
import { encaixarDriveIn, FOLGA_PROFUNDIDADE, ruaParaPalete, geometriaDriveIn, quantitativosDriveIn, trilhoDe, verificarDriveIn } from './driveIn.ts';
import { LIMITES, LIMITES_DRIVEIN, TRILHOS_DRIVEIN, novoId, type ConfigDriveIn } from './modelo.ts';
import { campoCheck, campoNumero, campoSelect, grade, h, medidor, secao, segmentado, type Etapa, listaAvisos, secaoEncaixe, secaoOrcamento } from './painel.ts';

const kg = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} kg`;

const etapaRuas: Etapa = {
  id: 'layout',
  titulo: 'Drive-in: ruas e palete',
  pergunta: 'Quantas ruas, quantos paletes em cada uma e por onde a empilhadeira entra?',
  render(ctx) {
    const { cfg } = ctx;
    const d = cfg.driveIn;
    const L = LIMITES_DRIVEIN;
    const mudar = (fn: (x: ConfigDriveIn) => void, final = true) => ctx.alterar((c) => fn(c.driveIn), final);
    const resumo = h('p', { class: 'rc-nota' });
    const atualizar = () => {
      const g = geometriaDriveIn(ctx.cfg);
      resumo.textContent = `${g.posicoes.toLocaleString('pt-BR')} posições · ocupa ${(g.largura / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} × ${(g.profundidade / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m · ${g.quadrosZ.length} quadros por linha de colunas`;
    };
    atualizar();
    const el = h(
      'div',
      {},
      secao(
        'Tipo',
        segmentado<ConfigDriveIn['tipo']>(
          [
            ['driveIn', 'Drive-in (entra por um lado)'],
            ['driveThrough', 'Drive-through (dos dois lados)'],
          ],
          d.tipo,
          (v) => mudar((x) => (x.tipo = v)),
        ),
        h('p', { class: 'rc-dica-txt' }, 'No drive-in o primeiro palete que entra é o último que sai (LIFO). No drive-through, entra por um lado e sai pelo outro (FIFO).'),
      ),
      secao(
        'Ruas',
        grade(
          campoNumero('Número de ruas', d.ruas, L.ruas, (v, f) => mudar((x) => (x.ruas = Math.round(v)), f)),
          campoNumero('Paletes por rua (profundidade)', d.profundidadePaletes, L.profundidadePaletes, (v, f) => mudar((x) => (x.profundidadePaletes = Math.round(v)), f)),
          campoNumero('Largura livre da rua', d.vaoRua, L.vaoRua, (v, f) => mudar((x) => (x.vaoRua = Math.round(v)), f), { un: 'mm', passo: 10 }),
          campoNumero('Distância entre quadros', d.passoProfundidade, L.passoProfundidade, (v, f) => mudar((x) => (x.passoProfundidade = Math.round(v)), f), { un: 'mm', passo: 50 }),
        ),
        resumo,
      ),
      secaoEncaixe(ctx, 'Diga o espaço livre e o configurador calcula quantas ruas (na largura) e quantos paletes por rua (na profundidade) cabem.', (c, l, p) => {
        const r = encaixarDriveIn(c, l, p);
        return r && `${r.ruas} rua(s) × ${r.paletes} paletes em profundidade.`;
      }),
      secao(
        'Palete e carga',
        grade(
          campoNumero('Largura (frente, entre trilhos)', cfg.palete.largura, LIMITES.paleteLargura, (v, f) => ctx.alterar((c) => (c.palete.largura = Math.round(v)), f), { un: 'mm', passo: 10 }),
          campoNumero('Profundidade (ao longo da rua)', cfg.palete.profundidade, LIMITES.paleteProfundidade, (v, f) => ctx.alterar((c) => (c.palete.profundidade = Math.round(v)), f), { un: 'mm', passo: 10 }),
          campoNumero('Altura com a carga', cfg.palete.alturaCarga, LIMITES.alturaCarga, (v, f) => ctx.alterar((c) => (c.palete.alturaCarga = Math.round(v)), f), { un: 'mm', passo: 10 }),
          campoNumero('Peso do palete carregado', d.cargaPalete, L.cargaPalete, (v, f) => mudar((x) => (x.cargaPalete = Math.round(v)), f), { un: 'kg', passo: 50 }),
        ),
        h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn', title: 'Rua com 75 mm de folga de cada lado do palete', onclick: () => mudar((x) => (x.vaoRua = ruaParaPalete(ctx.cfg))) }, `Ajustar a rua ao palete (${ruaParaPalete(cfg)} mm)`)),
        h('p', { class: 'rc-dica-txt' }, `A rua tem folga de ${FOLGA_PROFUNDIDADE} mm entre paletes. A largura livre deve deixar uns 75 mm de cada lado do palete, e o palete precisa apoiar nos trilhos.`),
      ),
    );
    return { el, atualizar };
  },
};

const etapaNiveis: Etapa = {
  id: 'planos',
  titulo: 'Níveis',
  pergunta: 'Altura das colunas e de cada nível de trilhos.',
  render(ctx) {
    const { cfg } = ctx;
    const d = cfg.driveIn;
    const L = LIMITES_DRIVEIN;
    const mudar = (fn: (x: ConfigDriveIn) => void, final = true) => ctx.alterar((c) => fn(c.driveIn), final);
    /** Distribui os níveis pelo pé-direito: carga + 200 mm (trilho, braço e folga) entre eles */
    const distribuir = () =>
      mudar((x) => {
        const passo = cfg.palete.alturaCarga + 200;
        const topoMax = Math.min(x.altura - 300, cfg.checklist.peDireito - cfg.palete.alturaCarga - 200);
        const alturas: number[] = [];
        for (let y = (x.usarPiso ? passo : 300); y <= topoMax && alturas.length < L.maxNiveis; y += passo) alturas.push(Math.round(y / 50) * 50);
        x.niveis = alturas.map((altura) => ({ id: novoId(), altura }));
      });
    const linhas = [...d.niveis].reverse().map((n, ri) => {
      const i = d.niveis.length - 1 - ri;
      return h(
        'div',
        { class: 'rc-linha-nivel' },
        campoNumero(`Nível ${i + 1}`, n.altura, L.nivel, (v, f) => mudar((x) => {
          const alvo = x.niveis.find((q) => q.id === n.id);
          if (alvo) alvo.altura = Math.round(v);
          if (f) x.niveis.sort((a, b) => a.altura - b.altura);
        }, f), { un: 'mm', passo: 50 }),
        h('button', { type: 'button', class: 'rc-icone', 'aria-label': `Tirar o nível ${i + 1}`, disabled: d.niveis.length <= 1, onclick: () => mudar((x) => (x.niveis = x.niveis.filter((q) => q.id !== n.id))) }, '✕'),
      );
    });
    const el = h(
      'div',
      {},
      secao(
        'Colunas',
        grade(
          campoNumero('Altura das colunas', d.altura, L.altura, (v, f) => mudar((x) => (x.altura = Math.round(v)), f), { un: 'mm', passo: 50 }),
          campoNumero('Pé-direito disponível', cfg.checklist.peDireito, LIMITES.peDireito, (v, f) => ctx.alterar((c) => (c.checklist.peDireito = Math.round(v)), f), { un: 'mm', passo: 100 }),
        ),
        campoCheck('Paletes também no piso', d.usarPiso, (v) => mudar((x) => (x.usarPiso = v))),
      ),
      secao(
        'Níveis de trilhos (topo do trilho)',
        ...linhas,
        h(
          'div',
          { class: 'rc-acoes' },
          h(
            'button',
            {
              type: 'button',
              class: 'rc-btn',
              disabled: d.niveis.length >= L.maxNiveis,
              onclick: () =>
                mudar((x) => {
                  const topo = x.niveis[x.niveis.length - 1]?.altura ?? 0;
                  x.niveis.push({ id: novoId(), altura: Math.min(L.nivel[1], topo + cfg.palete.alturaCarga + 200) });
                }),
            },
            '+ Nível',
          ),
          h('button', { type: 'button', class: 'rc-btn primario', onclick: distribuir, title: 'Põe o máximo de níveis que cabem na altura das colunas e no pé-direito' }, 'Distribuir pelo pé-direito'),
        ),
      ),
    );
    return { el };
  },
};

const etapaPerfis: Etapa = {
  id: 'colunas',
  titulo: 'Perfis e travamentos',
  pergunta: 'Coluna, trilho e os travamentos da estrutura.',
  render(ctx) {
    const { cfg } = ctx;
    const d = cfg.driveIn;
    const pc = perfilColuna(cfg.coluna.perfilId);
    const v = verificarDriveIn(cfg);
    const medTrilho = medidor();
    medTrilho.definir(v.trilho.aproveitamento);
    const medColuna = medidor();
    medColuna.definir(v.coluna.aproveitamento);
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
        medColuna.el,
      ),
      secao(
        'Trilho',
        campoSelect('Trilho', TRILHOS_DRIVEIN.map((t) => [t.id, `${t.nome} — até ${t.capacidade.toLocaleString('pt-BR')} kg por palete (quadros a 1.250 mm)`] as [string, string]), d.trilho, (val) => ctx.alterar((c) => (c.driveIn.trilho = val as ConfigDriveIn['trilho']), true)),
        h('p', { class: 'rc-nota' }, `${trilhoDe(d.trilho).nome}: ${kg(v.trilho.carga)} por palete de ${kg(v.trilho.capacidade)} no passo do projeto`),
        medTrilho.el,
        h('p', { class: 'rc-dica-txt' }, 'Catálogo de trilhos de exemplo: confirme as capacidades com o fabricante.'),
      ),
      secao(
        'Travamentos',
        campoCheck('Vigas de topo (ligam as colunas por cima das ruas)', d.vigasTopo, (val) => ctx.alterar((c) => (c.driveIn.vigasTopo = val), true)),
        d.tipo === 'driveIn' && campoCheck('Contraventamento em X no fundo', d.contraventamentoFundo, (val) => ctx.alterar((c) => (c.driveIn.contraventamentoFundo = val), true)),
        campoCheck('Protetores de coluna na entrada das ruas', cfg.checklist.protetorGuardRail, (val) => ctx.alterar((c) => (c.checklist.protetorGuardRail = val), true)),
      ),
    );
    return { el };
  },
};

const etapaResumo: Etapa = {
  id: 'resumo',
  titulo: 'Resumo',
  pergunta: 'Verificação, quantidades e documentos do drive-in.',
  render(ctx) {
    const { cfg } = ctx;
    const v = verificarDriveIn(cfg);
    const q = quantitativosDriveIn(cfg);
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
          h('div', {}, h('b', {}, kg(q.pesoAco)), 'aço (colunas + trilhos)'),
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
      secaoOrcamento(ctx, (c) => quantitativosDriveIn(c).itens),
      h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn primario', onclick: () => ctx.imprimirRelatorio() }, 'Relatório (imprimir / PDF)')),
    );
    return { el };
  },
};

export const ETAPAS_DRIVEIN: Etapa[] = [etapaRuas, etapaNiveis, etapaPerfis, etapaResumo];
