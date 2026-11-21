// Etapa "Cobertura e fechamento" do autoportante: no lugar da etapa Galpão (a estrutura é o prédio).

import { coberturaGeo, verificar } from './calculo.ts';
import type { ConfigAutoportante } from './modelo.ts';
import { campoCheck, campoNumero, grade, h, secao, segmentado, type Etapa } from './painel.ts';

const m2 = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} m²`;

export const etapaCobertura: Etapa = {
  id: 'galpao',
  titulo: 'Cobertura e fechamento',
  pergunta: 'Como é o telhado e o fechamento que a estrutura vai segurar?',
  render(ctx) {
    const { cfg } = ctx;
    const a = cfg.autoportante;
    const mudar = (fn: (x: ConfigAutoportante) => void, final = true) => ctx.alterar((c) => fn(c.autoportante), final);
    const info = h('p', { class: 'rc-nota' });
    const avisos = h('ul', { class: 'rc-avisos' });
    const atualizar = () => {
      const c = coberturaGeo(ctx.cfg);
      info.textContent = `Cobertura ${m2(c.areaCobertura)} · fechamento ${m2(c.areaLateral + c.areaFrontal)} · cumeeira a ${Math.round(c.alturaCumeeira).toLocaleString('pt-BR')} mm · ${c.tercas} terças · ≈ ${Math.round(c.cargaPorColuna)} kg de telhado por coluna`;
      avisos.replaceChildren(...verificar(ctx.cfg).avisos.filter((x) => x.texto.startsWith('Autoportante')).map((x) => h('li', { class: x.nivel }, x.texto)));
    };
    atualizar();
    const el = h(
      'div',
      {},
      h('p', { class: 'rc-dica-txt' }, 'No autoportante as colunas do porta-paletes seguram o telhado e as paredes: não há prédio à parte. As medidas da cobertura seguem a estrutura, com o beiral.'),
      secao(
        'Telhado',
        segmentado<ConfigAutoportante['telhado']>(
          [
            ['duasAguas', 'Duas águas'],
            ['umaAgua', 'Uma água'],
          ],
          a.telhado,
          (v) => mudar((x) => (x.telhado = v)),
        ),
        grade(
          campoNumero('Inclinação', a.inclinacao, [2, 30], (v, f) => mudar((x) => (x.inclinacao = v), f), { un: '%', passo: 0.5 }),
          campoNumero('Beiral', a.beiral, [0, 2000], (v, f) => mudar((x) => (x.beiral = Math.round(v)), f), { un: 'mm', passo: 50 }),
          campoNumero('Distância entre terças', a.passoTercas, [800, 3000], (v, f) => mudar((x) => (x.passoTercas = Math.round(v)), f), { un: 'mm', passo: 100 }),
        ),
      ),
      secao(
        'Cargas na cobertura',
        grade(
          campoNumero('Peso da cobertura (telha + terças)', a.pesoCobertura, [5, 60], (v, f) => mudar((x) => (x.pesoCobertura = v), f), { un: 'kg/m²' }),
          campoNumero('Sobrecarga (manutenção)', a.sobrecarga, [0, 100], (v, f) => mudar((x) => (x.sobrecarga = v), f), { un: 'kg/m²' }),
          campoNumero('Pressão de vento (simplificada)', a.vento, [0, 200], (v, f) => mudar((x) => (x.vento = v), f), { un: 'kg/m²' }),
        ),
      ),
      secao(
        'Fechamento',
        campoCheck('Fachadas laterais (longas)', a.fechamentoLateral, (v) => mudar((x) => (x.fechamentoLateral = v))),
        campoCheck('Frente e fundo (até a cumeeira)', a.fechamentoFrontal, (v) => mudar((x) => (x.fechamentoFrontal = v))),
      ),
      info,
      avisos,
    );
    return { el, atualizar };
  },
};
