// Motor 3D próprio sobre WebGL2 (nativo do navegador), sem bibliotecas.
//
// O que ele desenha:
//  - Lote3D: muitas cópias (instâncias) de uma geometria, cada uma com posição, escala, rotação e
//    cor próprias, numa única chamada de desenho. É o que deixa leve desenhar milhares de peças.
//  - Linhas3D: segmentos coloridos (grade do piso, cotas, contornos).
//  - Rotulo3D: texto desenhado num canvas 2D, sempre de frente para a câmera.
// Iluminação: luz de céu/chão (hemisfério) + uma luz direcional com sombra (mapa de sombra com
// filtragem PCF), neblina linear e saída em sRGB.

import type { Geometria } from './geometrias.ts';
import { type M4, type Quat, type V3, QUAT_ID, inverter, multiplicar, normalizar, olharPara, ortografica, perspectiva, subtrair, transformarPonto } from './matematica.ts';

export interface Material {
  /** Cor base em RGB linear (multiplica a cor de cada instância) */
  cor: V3;
  metal: number;
  rugosidade: number;
  opacidade: number;
  transparente: boolean;
  /** Sem iluminação: a cor sai como está (faixas, telas, marcações) */
  semLuz: boolean;
  escreveProfundidade: boolean;
}

export function material(p: Partial<Material> = {}): Material {
  return { cor: [1, 1, 1], metal: 0, rugosidade: 0.8, opacidade: 1, transparente: false, semLuz: false, escreveProfundidade: true, ...p };
}

/** Floats por instância: posição (3), escala (3), rotação em quatérnio (4), cor (3) */
const FLOATS = 13;

export class Lote3D {
  dados: Float32Array;
  n = 0;
  visivel = true;
  projetaSombra = true;
  /** Ordem de desenho entre objetos do mesmo tipo (menor primeiro) */
  ordem = 0;
  /** true quando os dados mudaram e precisam subir para a placa de vídeo */
  sujo = true;
  vao: WebGLVertexArrayObject | null = null;
  buffer: WebGLBuffer | null = null;
  capacidadeGpu = 0;
  readonly geometria: Geometria;
  readonly material: Material;

  constructor(geometria: Geometria, mat: Material, capacidade = 16) {
    this.geometria = geometria;
    this.material = mat;
    this.dados = new Float32Array(Math.max(1, capacidade) * FLOATS);
  }

  limpar(): void {
    this.n = 0;
    this.sujo = true;
  }

  /** Acrescenta uma instância e devolve o índice dela. */
  adicionar(pos: V3, esc: V3, rot: Quat = QUAT_ID, cor: V3 = [1, 1, 1]): number {
    if ((this.n + 1) * FLOATS > this.dados.length) {
      const novo = new Float32Array(this.dados.length * 2);
      novo.set(this.dados);
      this.dados = novo;
    }
    this.definir(this.n, pos, esc, rot, cor);
    return this.n++;
  }

  /** Altera uma instância existente (para objetos que se movem). */
  definir(i: number, pos: V3, esc: V3, rot: Quat = QUAT_ID, cor?: V3): void {
    const d = this.dados;
    const o = i * FLOATS;
    d[o] = pos[0];
    d[o + 1] = pos[1];
    d[o + 2] = pos[2];
    d[o + 3] = esc[0];
    d[o + 4] = esc[1];
    d[o + 5] = esc[2];
    d[o + 6] = rot[0];
    d[o + 7] = rot[1];
    d[o + 8] = rot[2];
    d[o + 9] = rot[3];
    if (cor) {
      d[o + 10] = cor[0];
      d[o + 11] = cor[1];
      d[o + 12] = cor[2];
    }
    this.sujo = true;
  }
}

export class Linhas3D {
  /** x,y,z de cada ponta; cada par de pontos é um segmento */
  pontos: number[] = [];
  cores: number[] = [];
  visivel = true;
  /** false: aparece por cima de tudo (cotas) */
  testeProfundidade = true;
  ordem = 0;
  sujo = true;
  vao: WebGLVertexArrayObject | null = null;
  buffers: WebGLBuffer[] = [];
  nGpu = 0;

  segmento(a: V3, b: V3, cor: V3): void {
    this.pontos.push(...a, ...b);
    this.cores.push(...cor, ...cor);
    this.sujo = true;
  }

  /** Contorno de uma caixa alinhada aos eixos. */
  contornoCaixa(min: V3, max: V3, cor: V3): void {
    const c = (i: number): V3 => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
    for (const [a, b] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) this.segmento(c(a), c(b), cor);
  }
}

export class Rotulo3D {
  visivel = true;
  textura: WebGLTexture | null = null;
  readonly canvas: HTMLCanvasElement;
  posicao: V3;
  /** Tamanho em metros na cena */
  largura: number;
  altura: number;
  constructor(canvas: HTMLCanvasElement, posicao: V3, largura: number, altura: number) {
    this.canvas = canvas;
    this.posicao = posicao;
    this.largura = largura;
    this.altura = altura;
  }
}

export type Objeto3D = Lote3D | Linhas3D | Rotulo3D;

export interface Camera {
  posicao: V3;
  alvo: V3;
  /** Abertura vertical, em graus */
  fov: number;
  perto: number;
  longe: number;
  aspecto: number;
}

// ---------------------------------------------------------------- shaders

const COMUM_FRAG = `
uniform vec3 uNeblinaCor;
uniform vec2 uNeblina; // perto, longe
uniform vec3 uCamPos;
vec3 neblina(vec3 c, vec3 p) {
  return mix(c, uNeblinaCor, smoothstep(uNeblina.x, uNeblina.y, distance(p, uCamPos)));
}
vec3 paraSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}`;

const VS_LOTE = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 iPos;
layout(location = 3) in vec3 iEsc;
layout(location = 4) in vec4 iRot;
layout(location = 5) in vec3 iCor;
uniform mat4 uVP;
uniform mat4 uLuzVP;
out vec3 vNormal;
out vec3 vMundo;
out vec3 vCor;
out vec4 vLuz;
vec3 girar(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 p = girar(iRot, aPos * iEsc) + iPos;
  vNormal = girar(iRot, aNormal / max(abs(iEsc), vec3(1e-6)));
  vMundo = p;
  vCor = iCor;
  vLuz = uLuzVP * vec4(p, 1.0);
  gl_Position = uVP * vec4(p, 1.0);
}`;

const FS_LOTE = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vNormal;
in vec3 vMundo;
in vec3 vCor;
in vec4 vLuz;
uniform vec3 uCor;
uniform float uOpacidade;
uniform float uMetal;
uniform float uRug;
uniform int uSemLuz;
uniform vec3 uCeu;
uniform vec3 uChao;
uniform vec3 uLuzDir;
uniform vec3 uLuzCor;
uniform int uUsaSombra;
uniform sampler2DShadow uSombra;
uniform float uTexel;
uniform float uVies;
${COMUM_FRAG}
out vec4 corSaida;
float sombra(vec3 n) {
  vec3 p = vLuz.xyz / vLuz.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float vies = uVies * (1.0 + 2.0 * (1.0 - max(dot(n, uLuzDir), 0.0)));
  float s = 0.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++) s += texture(uSombra, vec3(p.xy + vec2(x, y) * uTexel, p.z - vies));
  return s / 9.0;
}
void main() {
  vec3 base = uCor * vCor;
  vec3 c;
  if (uSemLuz == 1) c = base;
  else {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 amb = mix(uChao, uCeu, n.y * 0.5 + 0.5);
    float ndl = max(dot(n, uLuzDir), 0.0);
    float sh = (uUsaSombra == 1 && ndl > 0.0) ? sombra(n) : 1.0;
    vec3 v = normalize(uCamPos - vMundo);
    vec3 h = normalize(uLuzDir + v);
    float brilho = exp2(11.0 * (1.0 - uRug) + 1.0);
    float esp = pow(max(dot(n, h), 0.0), brilho) * (brilho + 8.0) / 25.13;
    vec3 f0 = mix(vec3(0.04), base, uMetal);
    vec3 dif = base * (1.0 - uMetal);
    const float INV_PI = 0.31830989;
    c = dif * INV_PI * (amb + uLuzCor * ndl * sh)
      + f0 * esp * uLuzCor * ndl * sh * (1.0 - uRug * 0.6)
      + f0 * amb * INV_PI * 0.6; // reflexo difuso do ambiente nos metais
  }
  corSaida = vec4(paraSrgb(neblina(c, vMundo)), uOpacidade);
}`;

const VS_SOMBRA = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec3 iPos;
layout(location = 3) in vec3 iEsc;
layout(location = 4) in vec4 iRot;
uniform mat4 uLuzVP;
vec3 girar(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() { gl_Position = uLuzVP * vec4(girar(iRot, aPos * iEsc) + iPos, 1.0); }`;

const FS_SOMBRA = `#version 300 es
precision mediump float;
out vec4 c;
void main() { c = vec4(1.0); }`;

const VS_LINHA = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aCor;
uniform mat4 uVP;
out vec3 vCor;
out vec3 vMundo;
void main() { vCor = aCor; vMundo = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;

const FS_LINHA = `#version 300 es
precision highp float;
in vec3 vCor;
in vec3 vMundo;
${COMUM_FRAG}
out vec4 c;
void main() { c = vec4(paraSrgb(neblina(vCor, vMundo)), 1.0); }`;

const VS_ROTULO = `#version 300 es
layout(location = 0) in vec2 aCanto;
uniform mat4 uVP;
uniform vec3 uCentro;
uniform vec2 uTamanho;
uniform vec3 uDireita;
uniform vec3 uCima;
out vec2 vUv;
void main() {
  vUv = vec2(aCanto.x + 0.5, 0.5 - aCanto.y);
  vec3 p = uCentro + uDireita * aCanto.x * uTamanho.x + uCima * aCanto.y * uTamanho.y;
  gl_Position = uVP * vec4(p, 1.0);
}`;

const FS_ROTULO = `#version 300 es
precision mediump float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 c;
void main() { c = texture(uTex, vUv); }`;

type Uniformes = Record<string, WebGLUniformLocation | null>;
interface Programa {
  p: WebGLProgram;
  u: Uniformes;
}

export class Motor {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly objetos: Objeto3D[] = [];
  camera: Camera = { posicao: [-8, 7, 14], alvo: [0, 0, 0], fov: 45, perto: 0.1, longe: 500, aspecto: 1 };
  /** Cor de fundo (sRGB, 0..1); a neblina usa a mesma cor em linear */
  fundo: V3 = [0.1, 0.12, 0.16];
  neblina = { cor: [0.01, 0.013, 0.02] as V3, perto: 60, longe: 220 };
  hemisferio = { ceu: [1, 1, 1] as V3, chao: [0.2, 0.2, 0.2] as V3 };
  luz = { posicao: [5, 10, 5] as V3, alvo: [0, 0, 0] as V3, cor: [2, 2, 2] as V3 };
  sombra = { ativa: true, tamanho: 2048, esq: -10, dir: 10, baixo: -10, cima: 10, perto: 0.5, longe: 60, vies: 0.0006 };

  private progLote: Programa;
  private progSombra: Programa;
  private progLinha: Programa;
  private progRotulo: Programa;
  private geoBuffers = new Map<Geometria, { pos: WebGLBuffer; nor: WebGLBuffer; idx: WebGLBuffer }>();
  private fboSombra: WebGLFramebuffer | null = null;
  private texSombra: WebGLTexture | null = null;
  private tamSombra = 0;
  private vaoRotulo: WebGLVertexArrayObject;
  private vp: M4 = new Float32Array(16);
  private luzVP: M4 = new Float32Array(16);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 indisponível');
    this.gl = gl;
    this.progLote = this.programa(VS_LOTE, FS_LOTE);
    this.progSombra = this.programa(VS_SOMBRA, FS_SOMBRA);
    this.progLinha = this.programa(VS_LINHA, FS_LINHA);
    this.progRotulo = this.programa(VS_ROTULO, FS_ROTULO);

    this.vaoRotulo = gl.createVertexArray()!;
    gl.bindVertexArray(this.vaoRotulo);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  private programa(vs: string, fs: string): Programa {
    const gl = this.gl;
    const compilar = (tipo: number, fonte: string): WebGLShader => {
      const s = gl.createShader(tipo)!;
      gl.shaderSource(s, fonte);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, compilar(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compilar(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`programa: ${gl.getProgramInfoLog(p)}`);
    const u: Uniformes = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i)!;
      u[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, u };
  }

  adicionar<T extends Objeto3D>(o: T): T {
    this.objetos.push(o);
    return o;
  }

  /** Tira o objeto da cena e libera o que ele ocupava na placa de vídeo. */
  remover(o: Objeto3D): void {
    const i = this.objetos.indexOf(o);
    if (i >= 0) this.objetos.splice(i, 1);
    const gl = this.gl;
    if (o instanceof Lote3D) {
      gl.deleteVertexArray(o.vao);
      gl.deleteBuffer(o.buffer);
      o.vao = null;
      o.buffer = null;
      o.capacidadeGpu = 0;
      o.sujo = true;
    } else if (o instanceof Linhas3D) {
      gl.deleteVertexArray(o.vao);
      o.buffers.forEach((b) => gl.deleteBuffer(b));
      o.vao = null;
      o.buffers = [];
      o.sujo = true;
    } else {
      gl.deleteTexture(o.textura);
      o.textura = null;
    }
  }

  redimensionar(largura: number, altura: number, densidade: number): void {
    const w = Math.max(1, Math.round(largura * densidade));
    const h = Math.max(1, Math.round(altura * densidade));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.canvas.style.width = `${largura}px`;
    this.canvas.style.height = `${altura}px`;
    this.camera.aspecto = largura / Math.max(1, altura);
  }

  private matrizes(): { v: M4; p: M4 } {
    const c = this.camera;
    return { v: olharPara(c.posicao, c.alvo), p: perspectiva((c.fov * Math.PI) / 180, c.aspecto, c.perto, c.longe) };
  }

  /** Raio que sai da câmera passando por um ponto da tela (coordenadas normalizadas -1..1). */
  raio(ndcX: number, ndcY: number): { origem: V3; direcao: V3 } {
    const { v, p } = this.matrizes();
    const inv = inverter(multiplicar(p, v));
    const a = transformarPonto(inv, [ndcX, ndcY, -1]);
    const b = transformarPonto(inv, [ndcX, ndcY, 1]);
    return { origem: a, direcao: normalizar(subtrair(b, a)) };
  }

  /** Eixos direita/cima da câmera no mundo (para arrastar a vista e virar os rótulos). */
  eixosCamera(): { direita: V3; cima: V3; frente: V3 } {
    const v = olharPara(this.camera.posicao, this.camera.alvo);
    return { direita: [v[0], v[4], v[8]], cima: [v[1], v[5], v[9]], frente: [-v[2], -v[6], -v[10]] };
  }

  private prepararGeometria(g: Geometria): { pos: WebGLBuffer; nor: WebGLBuffer; idx: WebGLBuffer } {
    let b = this.geoBuffers.get(g);
    if (b) return b;
    const gl = this.gl;
    const criar = (alvo: number, dados: BufferSource): WebGLBuffer => {
      const buf = gl.createBuffer()!;
      gl.bindBuffer(alvo, buf);
      gl.bufferData(alvo, dados, gl.STATIC_DRAW);
      return buf;
    };
    b = { pos: criar(gl.ARRAY_BUFFER, g.posicoes), nor: criar(gl.ARRAY_BUFFER, g.normais), idx: criar(gl.ELEMENT_ARRAY_BUFFER, g.indices) };
    this.geoBuffers.set(g, b);
    return b;
  }

  private enviarLote(l: Lote3D): void {
    const gl = this.gl;
    if (!l.vao) {
      const g = this.prepararGeometria(l.geometria);
      l.vao = gl.createVertexArray();
      gl.bindVertexArray(l.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.pos);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.nor);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
      l.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, l.buffer);
      const passo = FLOATS * 4;
      for (const [loc, tam, desl] of [[2, 3, 0], [3, 3, 3], [4, 4, 6], [5, 3, 10]]) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, tam, gl.FLOAT, false, passo, desl * 4);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.bindVertexArray(null);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, l.buffer);
    const usado = l.dados.subarray(0, Math.max(1, l.n) * FLOATS);
    if (Math.max(1, l.n) > l.capacidadeGpu) {
      gl.bufferData(gl.ARRAY_BUFFER, l.dados.byteLength, gl.DYNAMIC_DRAW);
      l.capacidadeGpu = l.dados.length / FLOATS;
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, usado);
    l.sujo = false;
  }

  private enviarLinhas(l: Linhas3D): void {
    const gl = this.gl;
    if (!l.vao) {
      l.vao = gl.createVertexArray();
      l.buffers = [gl.createBuffer()!, gl.createBuffer()!];
      gl.bindVertexArray(l.vao);
      for (let k = 0; k < 2; k++) {
        gl.bindBuffer(gl.ARRAY_BUFFER, l.buffers[k]);
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 0, 0);
      }
      gl.bindVertexArray(null);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, l.buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l.pontos), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, l.buffers[1]);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l.cores), gl.DYNAMIC_DRAW);
    l.nGpu = l.pontos.length / 3;
    l.sujo = false;
  }

  private prepararSombra(): void {
    const gl = this.gl;
    const tam = this.sombra.tamanho;
    if (this.texSombra && this.tamSombra === tam) return;
    gl.deleteTexture(this.texSombra);
    gl.deleteFramebuffer(this.fboSombra);
    this.texSombra = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texSombra);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, tam, tam);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.fboSombra = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboSombra);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.texSombra, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.tamSombra = tam;
  }

  private desenharLote(l: Lote3D): void {
    if (!l.n) return;
    const gl = this.gl;
    gl.bindVertexArray(l.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, l.geometria.indices.length, gl.UNSIGNED_SHORT, 0, l.n);
  }

  renderizar(): void {
    const gl = this.gl;
    const { v, p } = this.matrizes();
    this.vp = multiplicar(p, v);
    const s = this.sombra;
    this.luzVP = multiplicar(ortografica(s.esq, s.dir, s.baixo, s.cima, s.perto, s.longe), olharPara(this.luz.posicao, this.luz.alvo, [0, 1, 0]));

    const lotes: Lote3D[] = [];
    const linhas: Linhas3D[] = [];
    const rotulos: Rotulo3D[] = [];
    for (const o of this.objetos) {
      if (!o.visivel) continue;
      if (o instanceof Lote3D) {
        if (o.sujo || !o.vao) this.enviarLote(o);
        lotes.push(o);
      } else if (o instanceof Linhas3D) {
        if (o.sujo || !o.vao) this.enviarLinhas(o);
        linhas.push(o);
      } else rotulos.push(o);
    }
    lotes.sort((a, b) => a.ordem - b.ordem);
    linhas.sort((a, b) => a.ordem - b.ordem);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    // 1) mapa de sombra, visto da luz
    if (s.ativa) {
      this.prepararSombra();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboSombra);
      gl.viewport(0, 0, this.tamSombra, this.tamSombra);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.5, 3);
      gl.useProgram(this.progSombra.p);
      gl.uniformMatrix4fv(this.progSombra.u.uLuzVP, false, this.luzVP);
      for (const l of lotes) if (l.projetaSombra && !l.material.transparente) this.desenharLote(l);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // 2) cena
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(this.fundo[0], this.fundo[1], this.fundo[2], 1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const pl = this.progLote;
    gl.useProgram(pl.p);
    gl.uniformMatrix4fv(pl.u.uVP, false, this.vp);
    gl.uniformMatrix4fv(pl.u.uLuzVP, false, this.luzVP);
    this.uniformesComuns(pl);
    gl.uniform3fv(pl.u.uCeu, this.hemisferio.ceu);
    gl.uniform3fv(pl.u.uChao, this.hemisferio.chao);
    gl.uniform3fv(pl.u.uLuzDir, normalizar(subtrair(this.luz.posicao, this.luz.alvo)));
    gl.uniform3fv(pl.u.uLuzCor, this.luz.cor);
    gl.uniform1i(pl.u.uUsaSombra, s.ativa ? 1 : 0);
    gl.uniform1f(pl.u.uTexel, 1 / Math.max(1, this.tamSombra));
    gl.uniform1f(pl.u.uVies, s.vies);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.ativa ? this.texSombra : null);
    gl.uniform1i(pl.u.uSombra, 0);

    const usarMaterial = (m: Material): void => {
      gl.uniform3fv(pl.u.uCor, m.cor);
      gl.uniform1f(pl.u.uOpacidade, m.opacidade);
      gl.uniform1f(pl.u.uMetal, m.metal);
      gl.uniform1f(pl.u.uRug, m.rugosidade);
      gl.uniform1i(pl.u.uSemLuz, m.semLuz ? 1 : 0);
    };

    // opacos
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    for (const l of lotes) {
      if (l.material.transparente) continue;
      usarMaterial(l.material);
      this.desenharLote(l);
    }
    gl.disable(gl.CULL_FACE);

    // linhas com profundidade (grade do piso)
    const desenharLinhas = (lista: Linhas3D[]): void => {
      if (!lista.length) return;
      gl.useProgram(this.progLinha.p);
      gl.uniformMatrix4fv(this.progLinha.u.uVP, false, this.vp);
      this.uniformesComuns(this.progLinha);
      for (const l of lista) {
        if (!l.nGpu) continue;
        if (l.testeProfundidade) gl.enable(gl.DEPTH_TEST);
        else gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(l.vao);
        gl.drawArrays(gl.LINES, 0, l.nGpu);
      }
      gl.enable(gl.DEPTH_TEST);
    };
    desenharLinhas(linhas.filter((l) => l.testeProfundidade));

    // transparentes, sem escrever profundidade quando pedido
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pl.p);
    for (const l of lotes) {
      if (!l.material.transparente) continue;
      gl.depthMask(l.material.escreveProfundidade);
      usarMaterial(l.material);
      this.desenharLote(l);
    }
    gl.depthMask(true);

    // por cima de tudo: linhas de cota e rótulos
    desenharLinhas(linhas.filter((l) => !l.testeProfundidade));
    if (rotulos.length) {
      const pr = this.progRotulo;
      gl.useProgram(pr.p);
      gl.disable(gl.DEPTH_TEST);
      gl.uniformMatrix4fv(pr.u.uVP, false, this.vp);
      const { direita, cima } = this.eixosCamera();
      gl.uniform3fv(pr.u.uDireita, direita);
      gl.uniform3fv(pr.u.uCima, cima);
      gl.uniform1i(pr.u.uTex, 0);
      gl.bindVertexArray(this.vaoRotulo);
      for (const r of rotulos) {
        if (!r.textura) {
          r.textura = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, r.textura);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.canvas);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }
        gl.bindTexture(gl.TEXTURE_2D, r.textura);
        gl.uniform3fv(pr.u.uCentro, r.posicao);
        gl.uniform2f(pr.u.uTamanho, r.largura, r.altura);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      gl.enable(gl.DEPTH_TEST);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  private uniformesComuns(pr: Programa): void {
    const gl = this.gl;
    gl.uniform3fv(pr.u.uNeblinaCor, this.neblina.cor);
    gl.uniform2f(pr.u.uNeblina, this.neblina.perto, this.neblina.longe);
    gl.uniform3fv(pr.u.uCamPos, this.camera.posicao);
  }

  destruir(): void {
    for (const o of [...this.objetos]) this.remover(o);
    const gl = this.gl;
    for (const b of this.geoBuffers.values()) [b.pos, b.nor, b.idx].forEach((x) => gl.deleteBuffer(x));
    this.geoBuffers.clear();
    gl.deleteTexture(this.texSombra);
    gl.deleteFramebuffer(this.fboSombra);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
