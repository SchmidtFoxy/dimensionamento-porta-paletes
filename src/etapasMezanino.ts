// Etapas do mezanino: medidas e uso, estrutura (vãos e perfis), acessórios e o resumo.

import { PILARES_MEZANINO, VIGAS_MEZANINO, geometriaMezanino, pisoDe, quantitativosMezanino, verificarMezanino } from './mezanino.ts';
import { LIMITES, LIMITES_MEZANINO, PISOS_MEZANINO, type ConfigMezanino } from './modelo.ts';
import { campoCheck, campoNumero, campoSelect, grade, h, medidor, secao, type Etapa, listaAvisos, secaoOrcamento } from './painel.ts';

const kg = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} kg`;

const etapaMedidas: Etapa = {
  id: 'layout',
  titulo: 'Mezanino: medidas e uso',
  pergunta: 'Tamanho, altura do piso e para que o mezanino vai ser usado.',
  render(ctx) {
    const { cfg } = ctx;
    const m = cfg.mezanino;
    const L = LIMITES_MEZANINO;
    const mudar = (fn: (x: ConfigMezanino) => void, final = true) => ctx.alterar((c) => fn(c.mezanino), final);
    const resumo = h('p', { class: 'rc-nota' });
    const atualizar = () => {
      const g = geometriaMezanino(ctx.cfg);
      resumo.textContent = `${g.area.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m² · ${g.pilaresX.length * g.pilaresZ.length} pilares · ${g.degraus} degraus na escada`;
    };
    atualizar();
    const usos: [number, string][] = [
      [250, 'Escritório / leve (250 kg/m²)'],
      [500, 'Armazenagem manual (500 kg/m²)'],
      [750, 'Estantes e paletes leves (750 kg/m²)'],
      [1000, 'Carga pesada (1.000 kg/m²)'],
    ];
    const el = h(
      'div',
      {},
      secao(
        'Medidas',
        grade(
          campoNumero('Comprimento', m.comprimento, L.comprimento, (v, f) => mudar((x) => (x.comprimento = Math.round(v)), f), { un: 'mm', passo: 100 }),
          campoNumero('Largura', m.largura, L.largura, (v, f) => mudar((x) => (x.largura = Math.round(v)), f), { un: 'mm', passo: 100 }),
          campoNumero('Altura do piso acabado', m.altura, L.altura, (v, f) => mudar((x) => (x.altura = Math.round(v)), f), { un: 'mm', passo: 50 }),
          campoNumero('Pé-direito disponível', cfg.checklist.peDireito, LIMITES.peDireito, (v, f) => ctx.alterar((c) => (c.checklist.peDireito = Math.round(v)), f), { un: 'mm', passo: 100 }),
        ),
        resumo,
      ),
      secao(
        'Uso',
        h('div', { class: 'rc-acoes' }, ...usos.map(([v, t]) => h('button', { type: 'button', class: `rc-btn${m.carga === v ? ' primario' : ''}`, onclick: () => mudar((x) => (x.carga = v)) }, t))),
        grade(
          campoNumero('Sobrecarga de uso', m.carga, L.carga, (v, f) => mudar((x) => (x.carga = Math.round(v)), f), { un: 'kg/m²', passo: 50 }),
          campoSelect('Piso', PISOS_MEZANINO.map((p) => [p.id, `${p.nome} (${p.peso} kg/m², vão até ${p.vaoMax} mm)`] as [string, string]), m.piso, (v) => mudar((x) => (x.piso = v as ConfigMezanino['piso']))),
        ),
      ),
    );
    return { el, atualizar };
  },
};

const etapaEstrutura: Etapa = {
  id: 'colunas',
  titulo: 'Estrutura',
  pergunta: 'Vãos entre pilares, espaçamento das vigas e os perfis.',
  render(ctx) {
    const { cfg } = ctx;
    const m = cfg.mezanino;
    const L = LIMITES_MEZANINO;
    const v = verificarMezanino(cfg);
    const g = geometriaMezanino(cfg);
    const mudar = (fn: (x: ConfigMezanino) => void, final = true) => ctx.alterar((c) => fn(c.mezanino), final);
    const peca = (rotulo: string, r: { aproveitamento: number; criterio: string; nome: string }) => {
      const med = medidor();
      med.definir(r.aproveitamento);
      return h('div', {}, h('p', { class: 'rc-nota' }, `${rotulo}: ${r.nome} — ${Math.round(r.aproveitamento * 100)}% (${r.criterio})`), med.el);
    };
    const el = h(
      'div',
      {},
      secao(
        'Vãos',
        grade(
          campoNumero('Vão máximo entre pilares (comprimento)', m.vaoX, L.vao, (val, f) => mudar((x) => (x.vaoX = Math.round(val)), f), { un: 'mm', passo: 100 }),
          campoNumero('Vão máximo entre pilares (largura)', m.vaoZ, L.vao, (val, f) => mudar((x) => (x.vaoZ = Math.round(val)), f), { un: 'mm', passo: 100 }),
          campoNumero('Distância entre vigas secundárias', m.passoSecundarias, L.passoSecundarias, (val, f) => mudar((x) => (x.passoSecundarias = Math.round(val)), f), { un: 'mm', passo: 50 }),
        ),
        h('p', { class: 'rc-nota' }, `Grade de ${g.pilaresX.length} × ${g.pilaresZ.length} pilares, vãos reais de ${Math.round(g.sx)} × ${Math.round(g.sz)} mm. Piso ${pisoDe(m.piso).nome} vence até ${pisoDe(m.piso).vaoMax} mm.`),
      ),
      secao(
        'Perfis',
        grade(
          campoSelect('Pilar', PILARES_MEZANINO.map((p) => [p.id, p.nome] as [string, string]), m.pilar, (val) => mudar((x) => (x.pilar = val))),
          campoSelect('Viga principal', VIGAS_MEZANINO.map((p) => [p.id, p.nome] as [string, string]), m.vigaPrincipal, (val) => mudar((x) => (x.vigaPrincipal = val))),
          campoSelect('Viga secundária', VIGAS_MEZANINO.map((p) => [p.id, p.nome] as [string, string]), m.vigaSecundaria, (val) => mudar((x) => (x.vigaSecundaria = val))),
        ),
        peca('Viga secundária', v.secundaria),
        peca('Viga principal', v.principal),
        peca('Pilar', v.pilar),
        h('p', { class: 'rc-dica-txt' }, `Carga de cálculo: ${v.cargaTotal} kg/m² (uso + piso + estrutura). Pilar interno ≈ ${kg(v.pilar.cargaKg)}. Catálogo de perfis de exemplo.`),
      ),
    );
    return { el };
  },
};

const etapaAcessorios: Etapa = {
  id: 'paletes',
  titulo: 'Acessórios',
  pergunta: 'Escadas, guarda-corpo e portões de palete.',
  render(ctx) {
    const { cfg } = ctx;
    const m = cfg.mezanino;
    const L = LIMITES_MEZANINO;
    const mudar = (fn: (x: ConfigMezanino) => void, final = true) => ctx.alterar((c) => fn(c.mezanino), final);
    const el = h(
      'div',
      {},
      secao(
        'Acesso e segurança',
        grade(
          campoNumero('Escadas', m.escadas, L.escadas, (v, f) => mudar((x) => (x.escadas = Math.round(v)), f)),
          campoNumero('Portões de palete', m.portoesPalete, L.portoes, (v, f) => mudar((x) => (x.portoesPalete = Math.round(v)), f)),
        ),
        campoCheck('Guarda-corpo com rodapé nas bordas (1.100 mm)', m.guardaCorpo, (v) => mudar((x) => (x.guardaCorpo = v))),
        h('p', { class: 'rc-dica-txt' }, 'As escadas ficam numa borda e os portões na oposta (no 3D e na planta); o guarda-corpo desconta as aberturas.'),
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
    const v = verificarMezanino(cfg);
    const q = quantitativosMezanino(cfg);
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
          h('div', {}, h('b', {}, `${q.area.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m²`), 'de piso'),
          h('div', {}, h('b', {}, `${(q.capacidade / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`), 'de sobrecarga total'),
          h('div', {}, h('b', {}, kg(q.pesoAco)), 'aço (pilares + vigas)'),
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
      secaoOrcamento(ctx, (c) => quantitativosMezanino(c).itens),
      h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn primario', onclick: () => ctx.imprimirRelatorio() }, 'Relatório (imprimir / PDF)')),
    );
    return { el };
  },
};

export const ETAPAS_MEZANINO: Etapa[] = [etapaMedidas, etapaEstrutura, etapaAcessorios, etapaResumo];
