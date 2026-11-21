// Teste rápido da central de aprendizado: perguntas de múltipla escolha geradas do banco de peças (sem DOM).
// Dois tipos: pelo outro nome ("na obra chamam de montante: qual é a peça?") e pela descrição ("serve para
// ...: qual é a peça?"). A descrição troca o nome da própria peça por "esta peça", para não entregar a resposta.

import { BANCO_PECAS, type FichaPeca } from './bancoPecas.ts';

export interface PerguntaQuiz {
  enunciado: string;
  /** Trecho em destaque (o outro nome ou a descrição) */
  pista: string;
  opcoes: FichaPeca[];
  certa: number;
}

/** Gerador de números de 0 a 1 (Math.random ou um com semente, nos testes) */
export type Sorteio = () => number;

const escolher = <T,>(lista: T[], r: Sorteio): T => lista[Math.floor(r() * lista.length) % lista.length];

function embaralhar<T>(lista: T[], r: Sorteio): T[] {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1)) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Texto sem o nome da peça (nem as palavras principais dele) */
export function semONome(texto: string, f: FichaPeca): string {
  // a primeira palavra do nome só sai quando nenhuma outra peça começa igual ("Viga" de "Viga secundária" fica:
  // a descrição fala das vigas principais, que são outra peça)
  const primeira = (n: string) => n.split(/[ (]/)[0].toLowerCase();
  const unica = BANCO_PECAS.filter((x) => primeira(x.nome) === primeira(f.nome)).length === 1;
  const nomes = [f.nome, ...(unica ? [f.nome.split(/[ (]/)[0]] : []), ...(f.tambem ?? '').split(',').map((x) => x.trim())].filter((x) => x.length >= 4);
  // o artigo junto do nome vira a forma certa: "a coluna" → "esta peça", "da coluna" → "desta peça"
  const troca: Record<string, string> = { a: 'esta', o: 'esta', as: 'estas', os: 'estas', uma: 'esta', um: 'esta', da: 'desta', do: 'desta', das: 'destas', dos: 'destas', de: 'desta', na: 'nesta', no: 'nesta', nas: 'nestas', nos: 'nestas', pela: 'por esta', pelo: 'por esta', à: 'a esta', ao: 'a esta' };
  let r = texto;
  for (const n of nomes.sort((a, b) => b.length - a.length))
    r = r.replace(new RegExp(`(^|[^\\p{L}])(?:(a|o|as|os|uma|um|da|do|das|dos|de|na|no|nas|nos|pela|pelo|à|ao)\\s+)?${escapar(n)}(e?s)?(?!\\p{L})`, 'giu'), (_m, antes: string, artigo: string | undefined, plural: string | undefined) => {
      const art = artigo?.toLowerCase();
      let base = art ? troca[art] : 'esta';
      if (plural && !base.endsWith('s')) base += 's';
      const novo = `${base} peça${base.endsWith('s') ? 's' : ''}`;
      const maiuscula = artigo ? artigo[0] !== artigo[0].toLowerCase() : false;
      return antes + (maiuscula ? novo[0].toUpperCase() + novo.slice(1) : novo);
    });
  return r;
}

/** Uma pergunta nova; `evitar` são nomes que acabaram de sair (para não repetir em seguida) */
export function gerarPergunta(r: Sorteio = Math.random, evitar: string[] = []): PerguntaQuiz {
  const candidatas = BANCO_PECAS.filter((f) => !evitar.includes(f.nome));
  const f = escolher(candidatas.length ? candidatas : BANCO_PECAS, r);
  const comOutroNome = !!f.tambem && r() < 0.5;
  const outros = embaralhar(
    BANCO_PECAS.filter((x) => x.nome !== f.nome),
    r,
  ).slice(0, 3);
  const opcoes = embaralhar([f, ...outros], r);
  if (comOutroNome) {
    const nome = escolher(f.tambem!.split(',').map((x) => x.trim()).filter(Boolean), r);
    return { enunciado: 'Na obra, no catálogo ou com o cliente, ela aparece com este nome. Qual é a peça?', pista: `"${nome}"`, opcoes, certa: opcoes.indexOf(f) };
  }
  const usarFuncao = r() < 0.5;
  return {
    enunciado: usarFuncao ? 'Para que serve esta peça? Qual é ela?' : 'Qual é a peça descrita?',
    pista: semONome(usarFuncao ? f.funcao : f.oQueE, f),
    opcoes,
    certa: opcoes.indexOf(f),
  };
}

/** Pergunta com uma imagem: a peça `f` em destaque na estrutura (as opções são ela e outras três) */
export function perguntaDeImagem(f: FichaPeca, r: Sorteio = Math.random): PerguntaQuiz {
  const outros = embaralhar(
    BANCO_PECAS.filter((x) => x.nome !== f.nome),
    r,
  ).slice(0, 3);
  const opcoes = embaralhar([f, ...outros], r);
  return { enunciado: 'Qual é a peça em destaque (rosa) na estrutura?', pista: '', opcoes, certa: opcoes.indexOf(f) };
}

/** Peças que aparecem no 3D (dá para fazer pergunta com imagem) */
export const pecasComImagem = (): FichaPeca[] => BANCO_PECAS.filter((f) => !!f.classe);
