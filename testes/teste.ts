// Mini biblioteca de testes do projeto: describe/it vêm do executor nativo do Node (node:test);
// o expect() é nosso, com só os verificadores que os testes usam. Sem pacotes de terceiros.

import { before, describe, it } from 'node:test';

export { describe, it, before as beforeAll };

const mostrar = (v: unknown): string => {
  try {
    return typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? `${x}n` : x)) ?? String(v);
  } catch {
    return String(v);
  }
};

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Igualdade profunda; propriedades com valor undefined contam como ausentes. */
function iguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!ehObjeto(a) || !ehObjeto(b)) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    const x = a as unknown as ArrayLike<number>;
    const y = b as unknown as ArrayLike<number>;
    return x.length === y.length && Array.from(x).every((v, i) => v === y[i]);
  }
  if (Array.isArray(a)) return a.length === (b as unknown as unknown[]).length && a.every((v, i) => iguais(v, (b as unknown as unknown[])[i]));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => iguais(a[k], b[k]));
}

/** `atual` contém tudo o que está em `esperado` (objetos: subconjunto; arrays: mesmo tamanho). */
function contemObjeto(atual: unknown, esperado: unknown): boolean {
  if (Array.isArray(esperado)) return Array.isArray(atual) && atual.length === esperado.length && esperado.every((v, i) => contemObjeto(atual[i], v));
  if (ehObjeto(esperado)) return ehObjeto(atual) && Object.keys(esperado).every((k) => contemObjeto(atual[k], esperado[k]));
  return iguais(atual, esperado);
}

class Verificacao {
  private readonly atual: unknown;
  private readonly negado: boolean;
  private readonly rotulo: string;
  constructor(atual: unknown, negado = false, rotulo = '') {
    this.atual = atual;
    this.negado = negado;
    this.rotulo = rotulo;
  }

  get not(): Verificacao {
    return new Verificacao(this.atual, !this.negado, this.rotulo);
  }

  private conferir(ok: boolean, descricao: string): void {
    if (ok === this.negado) throw new Error(`${this.rotulo ? this.rotulo + ': ' : ''}esperado ${mostrar(this.atual)} ${this.negado ? 'não ' : ''}${descricao}`);
  }

  toBe(v: unknown): void {
    this.conferir(Object.is(this.atual, v), `ser ${mostrar(v)}`);
  }
  toEqual(v: unknown): void {
    this.conferir(iguais(this.atual, v), `igual a ${mostrar(v)}`);
  }
  toMatchObject(v: unknown): void {
    this.conferir(contemObjeto(this.atual, v), `conter ${mostrar(v)}`);
  }
  toBeNull(): void {
    this.conferir(this.atual === null, 'ser null');
  }
  toBeCloseTo(v: number, casas = 2): void {
    this.conferir(Math.abs((this.atual as number) - v) < 10 ** -casas / 2, `ser próximo de ${v} (${casas} casas)`);
  }
  toBeGreaterThan(v: number): void {
    this.conferir((this.atual as number) > v, `ser maior que ${v}`);
  }
  toBeGreaterThanOrEqual(v: number): void {
    this.conferir((this.atual as number) >= v, `ser maior ou igual a ${v}`);
  }
  toBeLessThan(v: number): void {
    this.conferir((this.atual as number) < v, `ser menor que ${v}`);
  }
  toBeLessThanOrEqual(v: number): void {
    this.conferir((this.atual as number) <= v, `ser menor ou igual a ${v}`);
  }
  toContain(v: unknown): void {
    const a = this.atual;
    const ok = typeof a === 'string' ? a.includes(String(v)) : Array.isArray(a) && a.includes(v);
    this.conferir(ok, `conter ${mostrar(v)}`);
  }
  toHaveLength(n: number): void {
    this.conferir((this.atual as { length?: number })?.length === n, `ter tamanho ${n}`);
  }
  toMatch(v: RegExp | string): void {
    const s = String(this.atual);
    this.conferir(typeof v === 'string' ? s.includes(v) : v.test(s), `casar com ${v}`);
  }
}

/** `rotulo` (opcional) aparece na mensagem de falha. */
export const expect = (atual: unknown, rotulo = ''): Verificacao => new Verificacao(atual, false, rotulo);
