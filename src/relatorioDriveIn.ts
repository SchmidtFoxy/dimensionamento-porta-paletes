// Relatório do drive-in para impressão / "Salvar como PDF": dados, verificação, quantitativos e as três
// vistas, no mesmo formato do relatório do porta-paletes.

import { codigoColuna, codigoLongarina } from './catalogo.ts';
import { desenhoMezanino, geometriaMezanino, pilarDe, pisoDe, quantitativosMezanino, verificarMezanino, vigaDe } from './mezanino.ts';
import { NOME_SISTEMA, desenhoFluxo, fluxoDe, geometriaFluxo, quantitativosFluxo, sistemaDe, verificarFluxo } from './fluxo.ts';
import { desenhoDriveIn, geometriaDriveIn, quantitativosDriveIn, trilhoDe, verificarDriveIn } from './driveIn.ts';
import type { RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { pares, tabela } from './relatorio.ts';
import { svgComEstilo } from './vistas2d.ts';

const mm = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} mm`;

export function montarRelatorioDriveIn(cfg: RackConfig, imagem3d: string | null): HTMLElement {
  const d = cfg.driveIn;
  const g = geometriaDriveIn(cfg);
  const v = verificarDriveIn(cfg);
  const q = quantitativosDriveIn(cfg);
  const [a, m, dd] = cfg.projeto.data.split('-');
  const figura = (titulo: string, svg: string) => {
    const caixa = h('div', { class: 'rel-desenho' });
    caixa.innerHTML = svgComEstilo(svg); // SVG gerado pelo próprio configurador
    return h('figure', { class: 'rel-figura' }, h('figcaption', {}, titulo), caixa);
  };
  return h(
    'div',
    { class: 'rc-relatorio' },
    h(
      'header',
      { class: 'rel-topo' },
      h('h1', {}, `${d.tipo === 'driveIn' ? 'Drive-in' : 'Drive-through'} — relatório de pré-dimensionamento`),
      pares([
        ['Projeto', cfg.projeto.nome],
        ['Cliente', cfg.projeto.cliente || '—'],
        ['Data', `${dd}/${m}/${a}`],
        ['Revisão', cfg.projeto.revisao || '—'],
      ]),
    ),
    h('p', { class: `rel-veredito ${v.ok ? 'ok' : 'erro'}` }, v.ok ? 'Pré-dimensionamento atendido' : 'Há itens reprovados no pré-dimensionamento'),
    imagem3d ? h('img', { class: 'rel-3d', src: imagem3d, alt: 'Vista 3D' }) : null,
    h('h2', {}, 'Dados'),
    pares([
      ['Tipo', d.tipo === 'driveIn' ? 'Drive-in (entrada por um lado, LIFO)' : 'Drive-through (entrada pelos dois lados, FIFO)'],
      ['Ruas', `${d.ruas} × ${d.profundidadePaletes} paletes em profundidade`],
      ['Níveis', `${g.niveis.length}${d.usarPiso ? ' + piso' : ''} — ${g.niveis.map((x) => mm(x)).join(', ')}`],
      ['Posições-palete', g.posicoes.toLocaleString('pt-BR')],
      ['Largura livre da rua', mm(d.vaoRua)],
      ['Área ocupada', `${(g.largura / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} × ${(g.profundidade / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m`],
      ['Altura das colunas', mm(d.altura)],
      ['Quadros', `a cada ${mm(g.quadrosZ[1] - g.quadrosZ[0])} (${g.quadrosZ.length} por linha)`],
      ['Coluna', `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${cfg.coluna.acoId}`],
      ['Trilho', trilhoDe(d.trilho).nome],
      ['Palete', `${cfg.palete.largura} × ${cfg.palete.profundidade} mm, ${cfg.palete.alturaCarga} mm de altura, ${d.cargaPalete.toLocaleString('pt-BR')} kg`],
    ]),
    h('h2', {}, 'Verificação'),
    tabela(
      ['Item', 'Solicitação', 'Capacidade', 'Aproveitamento'],
      [
        ['Trilho (por palete)', `${v.trilho.carga.toLocaleString('pt-BR')} kg`, `${v.trilho.capacidade.toLocaleString('pt-BR')} kg`, `${Math.round(v.trilho.aproveitamento * 100)}%`],
        ['Coluna interna', `${Math.round(v.coluna.cargaKg).toLocaleString('pt-BR')} kg`, `${v.coluna.capacidadeKg.toLocaleString('pt-BR')} kg`, `${Math.round(v.coluna.aproveitamento * 100)}%`],
      ],
      [1, 2, 3],
    ),
    v.avisos.length ? h('ul', { class: 'rel-avisos' }, ...v.avisos.map((x) => h('li', {}, `${x.nivel === 'erro' ? 'REPROVADO' : 'Atenção'}: ${x.texto}`))) : null,
    h('h2', {}, 'Quantitativos'),
    tabela(['Item', 'Especificação', 'Qtd.'], q.itens.map((i) => [i.item, i.descricao, `${i.quantidade.toLocaleString('pt-BR')} ${i.unidade}`]), [2]),
    h('h2', { class: 'rel-quebra' }, 'Desenhos (cotas em mm)'),
    figura('Vista frontal (entrada das ruas)', desenhoDriveIn('frontal', cfg)),
    figura('Vista lateral (ao longo da rua)', desenhoDriveIn('lateral', cfg)),
    figura('Planta baixa', desenhoDriveIn('planta', cfg)),
    h('p', { class: 'rel-legal' }, 'Pré-dimensionamento simplificado (catálogos de exemplo). Não substitui o projeto executivo conforme NBR 15524 / FEM 10.2.07 nem a validação de um engenheiro responsável.'),
  );
}

export function imprimirRelatorioDriveIn(cfg: RackConfig, imagem3d: string | null): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const rel = montarRelatorioDriveIn(cfg, imagem3d);
  document.body.append(rel);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    rel.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  setTimeout(() => window.print(), 120);
}

/** Relatório do dinâmico / push back */
export function montarRelatorioFluxo(cfg: RackConfig, imagem3d: string | null): HTMLElement {
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const g = geometriaFluxo(cfg);
  const v = verificarFluxo(cfg);
  const q = quantitativosFluxo(cfg);
  const [a, m, dd] = cfg.projeto.data.split('-');
  const figura = (titulo: string, svg: string) => {
    const caixa = h('div', { class: 'rel-desenho' });
    caixa.innerHTML = svgComEstilo(svg); // SVG gerado pelo próprio configurador
    return h('figure', { class: 'rel-figura' }, h('figcaption', {}, titulo), caixa);
  };
  return h(
    'div',
    { class: 'rc-relatorio' },
    h('header', { class: 'rel-topo' }, h('h1', {}, `${NOME_SISTEMA[sis]} — relatório de pré-dimensionamento`), pares([['Projeto', cfg.projeto.nome], ['Cliente', cfg.projeto.cliente || '—'], ['Data', `${dd}/${m}/${a}`], ['Revisão', cfg.projeto.revisao || '—']])),
    h('p', { class: `rel-veredito ${v.ok ? 'ok' : 'erro'}` }, v.ok ? 'Pré-dimensionamento atendido' : 'Há itens reprovados no pré-dimensionamento'),
    imagem3d ? h('img', { class: 'rel-3d', src: imagem3d, alt: 'Vista 3D' }) : null,
    h('h2', {}, 'Dados'),
    pares([
      ['Sistema', sis === 'dinamico' ? 'Dinâmico — fluxo por gravidade (FIFO), carga e retirada por lados opostos' : 'Push back — carrinhos (LIFO), carga e retirada pelo mesmo corredor'],
      ['Módulos e canais', `${f.modulos} módulo(s) × ${f.canais} canal(is) = ${f.modulos * f.canais} canais`],
      ['Paletes por canal', String(f.profundidadePaletes)],
      ['Níveis', `${g.niveis.length} — entrada a ${g.niveis.map((x) => mm(x)).join(', ')}`],
      ['Inclinação', `${f.inclinacao}% (queda de ${mm(g.queda)})`],
      ['Posições-palete', g.posicoes.toLocaleString('pt-BR')],
      ['Área ocupada', `${(g.largura / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} × ${(g.profundidade / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m`],
      ['Altura das colunas', mm(f.altura)],
      ['Coluna', `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${cfg.coluna.acoId}`],
      ['Longarina', `${codigoLongarina(f.longarinaId, f.espessura)} · vão ${mm(g.vao)}`],
      ['Palete', `${cfg.palete.largura} × ${cfg.palete.profundidade} mm, ${cfg.palete.alturaCarga} mm, ${f.cargaPalete.toLocaleString('pt-BR')} kg`],
    ]),
    h('h2', {}, 'Verificação'),
    tabela(
      ['Item', 'Solicitação', 'Capacidade', 'Aproveitamento'],
      [
        ['Longarina interna', `${v.longarina.cargaKg.toLocaleString('pt-BR')} kg`, `${Math.round(v.longarina.capacidade / 2).toLocaleString('pt-BR')} kg`, `${Math.round(v.longarina.aproveitamento * 100)}%`],
        ['Coluna interna', `${Math.round(v.coluna.cargaKg).toLocaleString('pt-BR')} kg`, `${v.coluna.capacidadeKg.toLocaleString('pt-BR')} kg`, `${Math.round(v.coluna.aproveitamento * 100)}%`],
      ],
      [1, 2, 3],
    ),
    v.avisos.length ? h('ul', { class: 'rel-avisos' }, ...v.avisos.map((x) => h('li', {}, `${x.nivel === 'erro' ? 'REPROVADO' : 'Atenção'}: ${x.texto}`))) : null,
    h('h2', {}, 'Quantitativos'),
    tabela(['Item', 'Especificação', 'Qtd.'], q.itens.map((i) => [i.item, i.descricao, `${i.quantidade.toLocaleString('pt-BR')} ${i.unidade}`]), [2]),
    h('h2', { class: 'rel-quebra' }, 'Desenhos (cotas em mm)'),
    figura('Vista frontal (lado da carga)', desenhoFluxo('frontal', cfg)),
    figura('Vista lateral (ao longo do canal)', desenhoFluxo('lateral', cfg)),
    figura('Planta baixa', desenhoFluxo('planta', cfg)),
    h('p', { class: 'rel-legal' }, 'Pré-dimensionamento simplificado (catálogos de exemplo). Roletes, freios, carrinhos e a estabilidade do conjunto são do projeto executivo e do fabricante (NBR 15524).'),
  );
}

/** Relatório do produto do projeto que não é porta-paletes (drive-in, dinâmico, push back). */
export function imprimirRelatorioProduto(cfg: RackConfig, imagem3d: string | null): void {
  if (cfg.produto === 'driveIn') return imprimirRelatorioDriveIn(cfg, imagem3d);
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const rel = cfg.produto === 'mezanino' ? montarRelatorioMezanino(cfg, imagem3d) : montarRelatorioFluxo(cfg, imagem3d);
  document.body.append(rel);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    rel.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  setTimeout(() => window.print(), 120);
}

/** Relatório do mezanino */
export function montarRelatorioMezanino(cfg: RackConfig, imagem3d: string | null): HTMLElement {
  const m = cfg.mezanino;
  const g = geometriaMezanino(cfg);
  const v = verificarMezanino(cfg);
  const q = quantitativosMezanino(cfg);
  const [a, mes, dd] = cfg.projeto.data.split('-');
  const figura = (titulo: string, svg: string) => {
    const caixa = h('div', { class: 'rel-desenho' });
    caixa.innerHTML = svgComEstilo(svg); // SVG gerado pelo próprio configurador
    return h('figure', { class: 'rel-figura' }, h('figcaption', {}, titulo), caixa);
  };
  return h(
    'div',
    { class: 'rc-relatorio' },
    h('header', { class: 'rel-topo' }, h('h1', {}, 'Mezanino — relatório de pré-dimensionamento'), pares([['Projeto', cfg.projeto.nome], ['Cliente', cfg.projeto.cliente || '—'], ['Data', `${dd}/${mes}/${a}`], ['Revisão', cfg.projeto.revisao || '—']])),
    h('p', { class: `rel-veredito ${v.ok ? 'ok' : 'erro'}` }, v.ok ? 'Pré-dimensionamento atendido' : 'Há itens reprovados no pré-dimensionamento'),
    imagem3d ? h('img', { class: 'rel-3d', src: imagem3d, alt: 'Vista 3D' }) : null,
    h('h2', {}, 'Dados'),
    pares([
      ['Medidas', `${mm(m.comprimento)} × ${mm(m.largura)} — ${g.area.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m²`],
      ['Piso acabado', mm(m.altura)],
      ['Sobrecarga de uso', `${m.carga} kg/m² (cálculo: ${v.cargaTotal} kg/m² com piso e estrutura)`],
      ['Piso', pisoDe(m.piso).nome],
      ['Pilares', `${g.pilaresX.length} × ${g.pilaresZ.length} — ${pilarDe(m.pilar).nome}`],
      ['Vãos', `${mm(g.sx)} × ${mm(g.sz)}`],
      ['Viga principal', vigaDe(m.vigaPrincipal).nome],
      ['Viga secundária', `${vigaDe(m.vigaSecundaria).nome} a cada ${mm(g.sz / Math.max(1, Math.round(g.sz / m.passoSecundarias)))}`],
      ['Acessos', `${m.escadas} escada(s) de ${g.degraus} degraus, ${m.portoesPalete} portão(ões) de palete${m.guardaCorpo ? ', guarda-corpo com rodapé' : ''}`],
    ]),
    h('h2', {}, 'Verificação'),
    tabela(
      ['Peça', 'Perfil', 'Aproveitamento', 'Critério'],
      [
        ['Viga secundária', v.secundaria.nome, `${Math.round(v.secundaria.aproveitamento * 100)}%`, v.secundaria.criterio],
        ['Viga principal', v.principal.nome, `${Math.round(v.principal.aproveitamento * 100)}%`, v.principal.criterio],
        ['Pilar interno', v.pilar.nome, `${Math.round(v.pilar.aproveitamento * 100)}%`, `${v.pilar.criterio} (${v.pilar.cargaKg.toLocaleString('pt-BR')} kg)`],
      ],
      [2],
    ),
    v.avisos.length ? h('ul', { class: 'rel-avisos' }, ...v.avisos.map((x) => h('li', {}, `${x.nivel === 'erro' ? 'REPROVADO' : 'Atenção'}: ${x.texto}`))) : null,
    h('h2', {}, 'Quantitativos'),
    tabela(['Item', 'Especificação', 'Qtd.'], q.itens.map((i) => [i.item, i.descricao, `${i.quantidade.toLocaleString('pt-BR')} ${i.unidade}`]), [2]),
    h('h2', { class: 'rel-quebra' }, 'Desenhos (cotas em mm)'),
    figura('Planta baixa (estrutura do piso)', desenhoMezanino('planta', cfg)),
    figura('Vista frontal (comprimento)', desenhoMezanino('frontal', cfg)),
    figura('Vista lateral (largura)', desenhoMezanino('lateral', cfg)),
    h('p', { class: 'rel-legal' }, 'Pré-dimensionamento simplificado (catálogo de perfis de exemplo). Ligações, contraventamento, bases, piso de concreto e a verificação conforme NBR 8800 são do projeto executivo.'),
  );
}
