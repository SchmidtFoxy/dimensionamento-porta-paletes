// Compactação DEFLATE (RFC 1951) e arquivos ZIP, escritos do zero, sem bibliotecas.
// Usado no link do projeto (DEFLATE puro) e nos documentos .docx/.xlsx (que são ZIPs).
// Tudo síncrono e sem dependência do navegador: roda igual no Node (testes e ferramentas).

// ---------------------------------------------------------------- tabelas do DEFLATE

const BASE_COMP = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const EXTRA_COMP = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const BASE_DIST = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const EXTRA_DIST = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
/** Ordem em que chegam os comprimentos do código dos comprimentos (bloco dinâmico) */
const ORDEM_CL = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** Vetor de bytes que cresce conforme a necessidade. */
class Bytes {
  buf: Uint8Array;
  n = 0;
  constructor(inicial = 1 << 16) {
    this.buf = new Uint8Array(inicial);
  }
  private garantir(extra: number): void {
    if (this.n + extra <= this.buf.length) return;
    let tam = this.buf.length * 2;
    while (tam < this.n + extra) tam *= 2;
    const novo = new Uint8Array(tam);
    novo.set(this.buf.subarray(0, this.n));
    this.buf = novo;
  }
  byte(b: number): void {
    this.garantir(1);
    this.buf[this.n++] = b;
  }
  todos(b: Uint8Array): void {
    this.garantir(b.length);
    this.buf.set(b, this.n);
    this.n += b.length;
  }
  u16(v: number): void {
    this.byte(v & 255);
    this.byte((v >>> 8) & 255);
  }
  u32(v: number): void {
    this.u16(v & 0xffff);
    this.u16((v >>> 16) & 0xffff);
  }
  fim(): Uint8Array {
    return this.buf.slice(0, this.n);
  }
}

// ---------------------------------------------------------------- descompactação

interface Huffman {
  /** Quantos códigos há de cada comprimento (1..15) */
  conta: Uint16Array;
  /** Símbolos ordenados pelo código canônico */
  simbolos: Uint16Array;
}

function huffman(comprimentos: ArrayLike<number>, n: number): Huffman {
  const conta = new Uint16Array(16);
  for (let i = 0; i < n; i++) conta[comprimentos[i]]++;
  conta[0] = 0;
  const desloc = new Uint16Array(16);
  for (let c = 1; c < 15; c++) desloc[c + 1] = desloc[c] + conta[c];
  const simbolos = new Uint16Array(n);
  for (let s = 0; s < n; s++) if (comprimentos[s]) simbolos[desloc[comprimentos[s]]++] = s;
  return { conta, simbolos };
}

let FIXO_LIT: Huffman | null = null;
let FIXO_DIST: Huffman | null = null;
function tabelasFixas(): [Huffman, Huffman] {
  if (!FIXO_LIT || !FIXO_DIST) {
    const c = new Uint8Array(288);
    c.fill(8, 0, 144);
    c.fill(9, 144, 256);
    c.fill(7, 256, 280);
    c.fill(8, 280, 288);
    FIXO_LIT = huffman(c, 288);
    FIXO_DIST = huffman(new Uint8Array(30).fill(5), 30);
  }
  return [FIXO_LIT, FIXO_DIST];
}

/** Descompacta um fluxo DEFLATE puro (sem cabeçalho zlib/gzip). */
export function descompactar(dados: Uint8Array): Uint8Array {
  const saida = new Bytes(Math.max(1024, dados.length * 4));
  let pos = 0;
  let acum = 0;
  let nBits = 0;

  const bits = (n: number): number => {
    while (nBits < n) {
      if (pos >= dados.length) throw new Error('dados compactados incompletos');
      acum |= dados[pos++] << nBits;
      nBits += 8;
    }
    const v = acum & ((1 << n) - 1);
    acum >>>= n;
    nBits -= n;
    return v;
  };

  const decodificar = (h: Huffman): number => {
    let codigo = 0;
    let primeiro = 0;
    let indice = 0;
    for (let c = 1; c < 16; c++) {
      codigo |= bits(1);
      const qtd = h.conta[c];
      if (codigo - qtd < primeiro) return h.simbolos[indice + (codigo - primeiro)];
      indice += qtd;
      primeiro = (primeiro + qtd) << 1;
      codigo <<= 1;
    }
    throw new Error('código de Huffman inválido');
  };

  let final = 0;
  do {
    final = bits(1);
    const tipo = bits(2);
    if (tipo === 0) {
      // bloco sem compactação: descarta o resto do byte atual
      acum = 0;
      nBits = 0;
      if (pos + 4 > dados.length) throw new Error('dados compactados incompletos');
      const len = dados[pos] | (dados[pos + 1] << 8);
      pos += 4;
      if (pos + len > dados.length) throw new Error('dados compactados incompletos');
      saida.todos(dados.subarray(pos, pos + len));
      pos += len;
      continue;
    }
    let lit: Huffman;
    let dist: Huffman;
    if (tipo === 1) [lit, dist] = tabelasFixas();
    else if (tipo === 2) {
      const nLit = bits(5) + 257;
      const nDist = bits(5) + 1;
      const nCl = bits(4) + 4;
      const cl = new Uint8Array(19);
      for (let i = 0; i < nCl; i++) cl[ORDEM_CL[i]] = bits(3);
      const hcl = huffman(cl, 19);
      const comp = new Uint8Array(nLit + nDist);
      for (let i = 0; i < nLit + nDist; ) {
        const s = decodificar(hcl);
        if (s < 16) comp[i++] = s;
        else {
          let rep = 0;
          let val = 0;
          if (s === 16) {
            if (!i) throw new Error('repetição sem valor anterior');
            val = comp[i - 1];
            rep = 3 + bits(2);
          } else if (s === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          if (i + rep > nLit + nDist) throw new Error('comprimentos demais');
          comp.fill(val, i, i + rep);
          i += rep;
        }
      }
      lit = huffman(comp.subarray(0, nLit), nLit);
      dist = huffman(comp.subarray(nLit), nDist);
    } else throw new Error('tipo de bloco inválido');

    for (;;) {
      const s = decodificar(lit);
      if (s < 256) saida.byte(s);
      else if (s === 256) break;
      else {
        const k = s - 257;
        if (k >= 29) throw new Error('comprimento inválido');
        const len = BASE_COMP[k] + bits(EXTRA_COMP[k]);
        const d = decodificar(dist);
        if (d >= 30) throw new Error('distância inválida');
        const dst = BASE_DIST[d] + bits(EXTRA_DIST[d]);
        if (dst > saida.n) throw new Error('distância antes do início');
        // a cópia pode se sobrepor ao que está sendo escrito: byte a byte
        for (let i = 0; i < len; i++) saida.byte(saida.buf[saida.n - dst]);
      }
    }
  } while (!final);
  return saida.fim();
}

// ---------------------------------------------------------------- compactação

/** Inverte os n bits de v (os códigos de Huffman vão do bit mais alto para o mais baixo). */
function inverter(v: number, n: number): number {
  let r = 0;
  for (let i = 0; i < n; i++) {
    r = (r << 1) | (v & 1);
    v >>>= 1;
  }
  return r;
}

/** Códigos canônicos a partir dos comprimentos, já invertidos para escrita. */
function codigosCanonicos(comp: ArrayLike<number>): Uint16Array {
  const conta = new Uint16Array(16);
  for (let i = 0; i < comp.length; i++) conta[comp[i]]++;
  conta[0] = 0;
  const prox = new Uint16Array(16);
  let c = 0;
  for (let b = 1; b < 16; b++) {
    c = (c + conta[b - 1]) << 1;
    prox[b] = c;
  }
  const cod = new Uint16Array(comp.length);
  for (let s = 0; s < comp.length; s++) if (comp[s]) cod[s] = inverter(prox[comp[s]]++, comp[s]);
  return cod;
}

/**
 * Comprimentos de Huffman ótimos limitados a `max` bits (algoritmo package-merge).
 * Símbolos de frequência zero ficam com comprimento 0.
 */
function comprimentosHuffman(freq: ArrayLike<number>, max: number): Uint8Array {
  const n = freq.length;
  const comp = new Uint8Array(n);
  const usados: number[] = [];
  for (let i = 0; i < n; i++) if (freq[i] > 0) usados.push(i);
  if (usados.length === 0) return comp;
  if (usados.length === 1) {
    // o DEFLATE precisa de pelo menos um código de 1 bit
    comp[usados[0]] = 1;
    return comp;
  }
  type Pacote = { peso: number; simbolos: number[] };
  const folhas: Pacote[] = usados.map((s) => ({ peso: freq[s], simbolos: [s] })).sort((a, b) => a.peso - b.peso);
  let lista: Pacote[] = folhas.slice();
  for (let nivel = 1; nivel < max; nivel++) {
    const pares: Pacote[] = [];
    for (let i = 0; i + 1 < lista.length; i += 2) pares.push({ peso: lista[i].peso + lista[i + 1].peso, simbolos: lista[i].simbolos.concat(lista[i + 1].simbolos) });
    // intercala as folhas com os pacotes, em ordem de peso
    const nova: Pacote[] = [];
    let a = 0;
    let b = 0;
    while (a < folhas.length || b < pares.length) {
      if (b >= pares.length || (a < folhas.length && folhas[a].peso <= pares[b].peso)) nova.push(folhas[a++]);
      else nova.push(pares[b++]);
    }
    lista = nova;
  }
  for (let i = 0; i < 2 * usados.length - 2; i++) for (const s of lista[i].simbolos) comp[s]++;
  return comp;
}

class EscritorBits {
  saida = new Bytes();
  private acum = 0;
  private n = 0;
  escrever(v: number, n: number): void {
    this.acum |= v << this.n;
    this.n += n;
    while (this.n >= 8) {
      this.saida.byte(this.acum & 255);
      this.acum >>>= 8;
      this.n -= 8;
    }
  }
  fim(): Uint8Array {
    if (this.n > 0) this.saida.byte(this.acum & 255);
    this.acum = 0;
    this.n = 0;
    return this.saida.fim();
  }
}

/** Índice do código de comprimento (0..28) para cada comprimento 3..258 */
const IDX_COMP = new Uint8Array(259);
for (let k = 0; k < 29; k++) for (let l = BASE_COMP[k]; l < (k < 28 ? BASE_COMP[k + 1] : 259); l++) IDX_COMP[l] = k;
IDX_COMP[258] = 28;
function idxDist(d: number): number {
  let k = 29;
  while (BASE_DIST[k] > d) k--;
  return k;
}

const JANELA = 32768;
const TAM_HASH = 1 << 15;

/**
 * Compacta em DEFLATE puro, num único bloco com Huffman dinâmico (LZ77 com cadeia de hash).
 * `esforco` (1..9) controla o tamanho da busca: mais esforço, arquivo menor e mais lento.
 */
export function compactar(dados: Uint8Array, esforco = 6): Uint8Array {
  const n = dados.length;
  const cadeiaMax = 4 << Math.max(1, Math.min(9, esforco));
  // 1) LZ77: sequência de literais (0..255) e pares (comprimento, distância)
  const sLit: number[] = [];
  const sDist: number[] = [];
  const cabeca = new Int32Array(TAM_HASH).fill(-1);
  const anterior = new Int32Array(JANELA).fill(-1);
  const hash = (p: number): number => ((dados[p] << 10) ^ (dados[p + 1] << 5) ^ dados[p + 2]) & (TAM_HASH - 1);
  const inserir = (p: number): void => {
    if (p + 2 >= n) return;
    const h = hash(p);
    anterior[p & (JANELA - 1)] = cabeca[h];
    cabeca[h] = p;
  };
  let i = 0;
  while (i < n) {
    let melhor = 0;
    let dist = 0;
    if (i + 2 < n) {
      const max = Math.min(258, n - i);
      let j = cabeca[hash(i)];
      let resta = cadeiaMax;
      while (j >= 0 && i - j <= JANELA && resta-- > 0) {
        if (dados[j + melhor] === dados[i + melhor] && dados[j] === dados[i]) {
          let l = 0;
          while (l < max && dados[j + l] === dados[i + l]) l++;
          if (l > melhor) {
            melhor = l;
            dist = i - j;
            if (l === max) break;
          }
        }
        const prox = anterior[j & (JANELA - 1)];
        if (prox >= j) break; // entrada sobrescrita por posição mais nova
        j = prox;
      }
    }
    if (melhor >= 3) {
      sLit.push(257 + IDX_COMP[melhor]);
      sDist.push(melhor, dist);
      for (let k = 0; k < melhor; k++) inserir(i + k);
      i += melhor;
    } else {
      sLit.push(dados[i]);
      inserir(i);
      i++;
    }
  }
  sLit.push(256);

  // 2) frequências e códigos dinâmicos
  const fLit = new Uint32Array(286);
  const fDist = new Uint32Array(30);
  let q = 0;
  for (const s of sLit) {
    fLit[s]++;
    if (s > 256) {
      fDist[idxDist(sDist[q + 1])]++;
      q += 2;
    }
  }
  if (!fDist.some((f) => f)) fDist[0] = 1;
  const cLit = comprimentosHuffman(fLit, 15);
  const cDist = comprimentosHuffman(fDist, 15);
  let nLit = 286;
  while (nLit > 257 && !cLit[nLit - 1]) nLit--;
  let nDist = 30;
  while (nDist > 1 && !cDist[nDist - 1]) nDist--;

  // comprimentos em sequência, com as repetições 16/17/18
  const todos = [...cLit.subarray(0, nLit), ...cDist.subarray(0, nDist)];
  const rle: [number, number, number][] = []; // símbolo, extra, bits do extra
  for (let k = 0; k < todos.length; ) {
    const v = todos[k];
    let r = 1;
    while (k + r < todos.length && todos[k + r] === v) r++;
    k += r;
    if (v === 0) {
      while (r >= 11) {
        const x = Math.min(138, r);
        rle.push([18, x - 11, 7]);
        r -= x;
      }
      if (r >= 3) {
        rle.push([17, r - 3, 3]);
        r = 0;
      }
    } else {
      rle.push([v, 0, 0]);
      r--;
      while (r >= 3) {
        const x = Math.min(6, r);
        rle.push([16, x - 3, 2]);
        r -= x;
      }
    }
    while (r-- > 0) rle.push([v, 0, 0]);
  }
  const fCl = new Uint32Array(19);
  for (const [s] of rle) fCl[s]++;
  const cCl = comprimentosHuffman(fCl, 7);
  let nCl = 19;
  while (nCl > 4 && !cCl[ORDEM_CL[nCl - 1]]) nCl--;

  const codLit = codigosCanonicos(cLit);
  const codDist = codigosCanonicos(cDist);
  const codCl = codigosCanonicos(cCl);

  // 3) escrita
  const w = new EscritorBits();
  w.escrever(1, 1); // último bloco
  w.escrever(2, 2); // Huffman dinâmico
  w.escrever(nLit - 257, 5);
  w.escrever(nDist - 1, 5);
  w.escrever(nCl - 4, 4);
  for (let k = 0; k < nCl; k++) w.escrever(cCl[ORDEM_CL[k]], 3);
  for (const [s, x, b] of rle) {
    w.escrever(codCl[s], cCl[s]);
    if (b) w.escrever(x, b);
  }
  q = 0;
  for (const s of sLit) {
    w.escrever(codLit[s], cLit[s]);
    if (s > 256) {
      const len = sDist[q];
      const d = sDist[q + 1];
      q += 2;
      const k = s - 257;
      if (EXTRA_COMP[k]) w.escrever(len - BASE_COMP[k], EXTRA_COMP[k]);
      const kd = idxDist(d);
      w.escrever(codDist[kd], cDist[kd]);
      if (EXTRA_DIST[kd]) w.escrever(d - BASE_DIST[kd], EXTRA_DIST[kd]);
    }
  }
  return w.fim();
}

// ---------------------------------------------------------------- texto

const codificador = new TextEncoder();
const decodificador = new TextDecoder();
export const textoParaBytes = (s: string): Uint8Array => codificador.encode(s);
export const bytesParaTexto = (b: Uint8Array): string => decodificador.decode(b);

// ---------------------------------------------------------------- ZIP

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type ArquivosZip = Record<string, Uint8Array>;

/** Monta um ZIP. Cada arquivo vai compactado, ou guardado como está se isso ficar menor. */
export function zipar(arquivos: ArquivosZip, esforco = 6): Uint8Array {
  const zip = new Bytes();
  const central = new Bytes(4096);
  const DATA_DOS = (0 << 9) | (1 << 5) | 1; // 01/01/1980: arquivo reprodutível
  let qtd = 0;
  for (const [nome, dados] of Object.entries(arquivos)) {
    const bNome = textoParaBytes(nome);
    const crc = crc32(dados);
    let metodo = 8;
    let corpo = dados.length ? compactar(dados, esforco) : dados;
    if (!dados.length || corpo.length >= dados.length) {
      metodo = 0;
      corpo = dados;
    }
    const desloc = zip.n;
    zip.u32(0x04034b50);
    zip.u16(20);
    zip.u16(0x0800); // nomes em UTF-8
    zip.u16(metodo);
    zip.u16(0);
    zip.u16(DATA_DOS);
    zip.u32(crc);
    zip.u32(corpo.length);
    zip.u32(dados.length);
    zip.u16(bNome.length);
    zip.u16(0);
    zip.todos(bNome);
    zip.todos(corpo);

    central.u32(0x02014b50);
    central.u16(20);
    central.u16(20);
    central.u16(0x0800);
    central.u16(metodo);
    central.u16(0);
    central.u16(DATA_DOS);
    central.u32(crc);
    central.u32(corpo.length);
    central.u32(dados.length);
    central.u16(bNome.length);
    central.u16(0);
    central.u16(0);
    central.u16(0);
    central.u16(0);
    central.u32(0);
    central.u32(desloc);
    central.todos(bNome);
    qtd++;
  }
  const inicioCentral = zip.n;
  const bCentral = central.fim();
  zip.todos(bCentral);
  zip.u32(0x06054b50);
  zip.u16(0);
  zip.u16(0);
  zip.u16(qtd);
  zip.u16(qtd);
  zip.u32(bCentral.length);
  zip.u32(inicioCentral);
  zip.u16(0);
  return zip.fim();
}

/** Lê um ZIP (métodos "guardado" e DEFLATE). Pastas aparecem como entradas vazias. */
export function deszipar(zip: Uint8Array): ArquivosZip {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let fimCentral = -1;
  for (let p = zip.length - 22; p >= Math.max(0, zip.length - 22 - 65535); p--) {
    if (v.getUint32(p, true) === 0x06054b50) {
      fimCentral = p;
      break;
    }
  }
  if (fimCentral < 0) throw new Error('arquivo ZIP inválido');
  const qtd = v.getUint16(fimCentral + 10, true);
  let p = v.getUint32(fimCentral + 16, true);
  const saida: ArquivosZip = {};
  for (let k = 0; k < qtd; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('diretório do ZIP corrompido');
    const metodo = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const tamC = v.getUint32(p + 20, true);
    const nNome = v.getUint16(p + 28, true);
    const nExtra = v.getUint16(p + 30, true);
    const nComent = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nome = bytesParaTexto(zip.subarray(p + 46, p + 46 + nNome));
    p += 46 + nNome + nExtra + nComent;

    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const corpo = zip.subarray(inicio, inicio + tamC);
    let dados: Uint8Array;
    if (metodo === 0) dados = corpo.slice();
    else if (metodo === 8) dados = descompactar(corpo);
    else throw new Error(`método de compactação ${metodo} não suportado (${nome})`);
    if (crc32(dados) !== crc) throw new Error(`arquivo corrompido dentro do ZIP: ${nome}`);
    saida[nome] = dados;
  }
  return saida;
}
