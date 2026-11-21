// Empacotador do projeto (substitui o Vite). Sem pacotes de terceiros: só o Node.
//
//   node ferramentas/empacotar.mjs          gera dist/ (index.html único + arquivos de public/)
//   node ferramentas/empacotar.mjs --lib    gera dist-lib/ (rack-configurator.iife.js, .es.js e .css)
//
// Como funciona: parte do arquivo de entrada, segue os `import` relativos, tira os tipos do
// TypeScript com o próprio Node (module.stripTypeScriptTypes) e embrulha cada módulo numa função,
// em ordem de dependência. O CSS importado vai para um <style>. O resultado é um script comum,
// que abre até com duplo clique (file://), sem servidor.
//
// Regras para o código-fonte (checadas aqui; o build para com erro claro se forem quebradas):
//  - imports relativos com extensão (.ts ou .css); nada de import default nem import dinâmico;
//  - exportações nomeadas: export function/class/const/let, export { a, b } e export { a } from;
//  - sem dependência circular entre módulos.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => relative(RAIZ, p).replace(/\\/g, '/');

class ErroEmpacotar extends Error {}

/** Lê um módulo .ts e o converte em { codigo, deps, exportados } já sem tipos. */
function transformar(arquivo, idDe) {
  let fonte = readFileSync(arquivo, 'utf8');
  let codigo;
  try {
    codigo = stripTypeScriptTypes(fonte, { mode: 'strip' });
  } catch (e) {
    throw new ErroEmpacotar(`${rel(arquivo)}: ${e.message}`);
  }
  const deps = [];
  const css = [];
  const exportados = []; // [nomeExterno, expressãoInterna]
  const dir = dirname(arquivo);
  const resolver = (esp) => {
    if (!esp.startsWith('.')) throw new ErroEmpacotar(`${rel(arquivo)}: import de pacote externo não permitido ("${esp}")`);
    const alvo = resolve(dir, esp);
    if (!existsSync(alvo)) throw new ErroEmpacotar(`${rel(arquivo)}: não encontrei "${esp}"`);
    return alvo;
  };
  const ligacoes = (lista) =>
    lista
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const m = s.match(/^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/);
        if (!m) throw new ErroEmpacotar(`${rel(arquivo)}: não entendi "${s}"`);
        return [m[1], m[2] ?? m[1]];
      });

  // export { a, b as c } from './x.ts'
  codigo = codigo.replace(/^[ \t]*export\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2;?/gm, (_, lista, __, esp) => {
    const alvo = resolver(esp);
    deps.push(alvo);
    for (const [orig, nome] of ligacoes(lista)) exportados.push([nome, `${idDe(alvo)}.${orig}`]);
    return '';
  });
  // import ... from './x.ts'
  codigo = codigo.replace(/^[ \t]*import\s+([^'";]*?)\s*from\s*(['"])([^'"]+)\2;?/gm, (_, clausula, __, esp) => {
    const alvo = resolver(esp);
    deps.push(alvo);
    const id = idDe(alvo);
    const c = clausula.trim();
    let m;
    if ((m = c.match(/^\*\s+as\s+([A-Za-z_$][\w$]*)$/))) return `const ${m[1]} = ${id};`;
    if ((m = c.match(/^\{([^}]*)\}$/))) {
      const b = ligacoes(m[1]);
      return b.length ? `const { ${b.map(([o, n]) => (o === n ? o : `${o}: ${n}`)).join(', ')} } = ${id};` : '';
    }
    throw new ErroEmpacotar(`${rel(arquivo)}: forma de import não suportada: import ${c} from '${esp}'`);
  });
  // import './x.css'  (ou import só pelo efeito)
  codigo = codigo.replace(/^[ \t]*import\s*(['"])([^'"]+)\1;?/gm, (_, __, esp) => {
    const alvo = resolver(esp);
    if (alvo.endsWith('.css')) css.push(alvo);
    else deps.push(alvo);
    return '';
  });
  if (/^[ \t]*import\s*\(/m.test(codigo) || /\bimport\s*\(\s*['"]/.test(codigo)) throw new ErroEmpacotar(`${rel(arquivo)}: import dinâmico não suportado`);
  // export { a, b as c }
  codigo = codigo.replace(/^[ \t]*export\s*\{([^}]*)\}\s*;?/gm, (_, lista) => {
    for (const [orig, nome] of ligacoes(lista)) exportados.push([nome, orig]);
    return '';
  });
  // export function / class / const / let
  codigo = codigo.replace(/^([ \t]*)export\s+((?:async\s+)?function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (_, ind, tipo, nome) => {
    exportados.push([nome, nome]);
    return `${ind}${tipo} ${nome}`;
  });
  const sobra = codigo.match(/^[ \t]*export\b.*$/m);
  if (sobra) throw new ErroEmpacotar(`${rel(arquivo)}: exportação não suportada: ${sobra[0].trim()}`);
  return { codigo, deps, css, exportados };
}

/** Junta os módulos a partir da entrada. Devolve { js, css, idEntrada }. */
export function empacotar(entrada) {
  const ids = new Map();
  const idDe = (arq) => {
    if (!ids.has(arq)) ids.set(arq, `__m${ids.size}`);
    return ids.get(arq);
  };
  const ordem = [];
  const estado = new Map(); // arquivo -> 'visitando' | 'pronto'
  const modulos = new Map();
  const cssArquivos = [];
  const visitar = (arq, cadeia) => {
    if (estado.get(arq) === 'pronto') return;
    if (estado.get(arq) === 'visitando') throw new ErroEmpacotar(`dependência circular: ${[...cadeia, arq].map(rel).join(' -> ')}`);
    estado.set(arq, 'visitando');
    const m = transformar(arq, idDe);
    modulos.set(arq, m);
    for (const d of m.deps) visitar(d, [...cadeia, arq]);
    for (const c of m.css) if (!cssArquivos.includes(c)) cssArquivos.push(c);
    estado.set(arq, 'pronto');
    ordem.push(arq);
  };
  const ent = resolve(RAIZ, entrada);
  visitar(ent, []);

  const partes = ordem.map((arq) => {
    const m = modulos.get(arq);
    const ret = m.exportados.map(([n, e]) => (n === e ? n : `${n}: ${e}`)).join(', ');
    return `// ---- ${rel(arq)}\nconst ${idDe(arq)} = (() => {\n${m.codigo.trim()}\nreturn { ${ret} };\n})();\n`;
  });
  const css = cssArquivos.map((c) => `/* ${rel(c)} */\n${readFileSync(c, 'utf8')}`).join('\n');
  return { js: partes.join('\n'), css, idEntrada: idDe(ent), arquivos: [...ordem, ...cssArquivos] };
}

const versao = () => JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
const definicoes = () => `const __VERSAO__ = ${JSON.stringify(versao())};\n`;
/** Evita que um "</script" dentro do código feche a tag antes da hora. */
const seguroEmScript = (js) => js.replace(/<\/script/gi, '<\\/script');

/** Página única: o index.html da raiz com o CSS e o JS embutidos. `extraJs` é colado no fim (servidor de dev). */
export function gerarPagina(extraJs = '') {
  const { js, css, arquivos } = empacotar('src/main.ts');
  const modelo = readFileSync(join(RAIZ, 'index.html'), 'utf8');
  const script = `(() => {\n"use strict";\n${definicoes()}${js}\n})();\n${extraJs}`;
  const tag = /<script type="module" src="\/src\/main\.ts"><\/script>/;
  if (!tag.test(modelo)) throw new ErroEmpacotar('index.html: não achei a tag <script type="module" src="/src/main.ts">');
  const html = modelo
    .replace('</head>', () => `  <style>\n${css}\n</style>\n  </head>`)
    .replace(tag, () => `<script>\n${seguroEmScript(script)}</script>`);
  return { html, arquivos };
}

function copiarPasta(origem, destino) {
  mkdirSync(destino, { recursive: true });
  for (const nome of readdirSync(origem)) {
    const o = join(origem, nome);
    const d = join(destino, nome);
    if (statSync(o).isDirectory()) copiarPasta(o, d);
    else copyFileSync(o, d);
  }
}

function construirSite() {
  const { html } = gerarPagina();
  const dist = join(RAIZ, 'dist');
  mkdirSync(dist, { recursive: true });
  copiarPasta(join(RAIZ, 'public'), dist);
  writeFileSync(join(dist, 'index.html'), html);
  return [`dist/index.html (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`];
}

function construirBiblioteca() {
  const { js, css, idEntrada } = empacotar('src/app.ts');
  const corpo = `"use strict";\n${definicoes()}${js}`;
  const dir = join(RAIZ, 'dist-lib');
  mkdirSync(dir, { recursive: true });
  const iife = `var RackConfigurator = (() => {\n${corpo}\nreturn ${idEntrada};\n})();\n`;
  // versão ES: reexporta cada nome exportado pela entrada
  const nomesEntrada = [...readFileSync(join(RAIZ, 'src/app.ts'), 'utf8').matchAll(/^export\s+(?:(?:async\s+)?function|class|const|let)\s+([A-Za-z_$][\w$]*)|^export\s*\{([^}]*)\}/gm)]
    .flatMap((m) => (m[1] ? [m[1]] : m[2].split(',').map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean)));
  const es = `const __entrada = (() => {\n${corpo}\nreturn ${idEntrada};\n})();\nexport const { ${nomesEntrada.join(', ')} } = __entrada;\n`;
  writeFileSync(join(dir, 'rack-configurator.iife.js'), iife);
  writeFileSync(join(dir, 'rack-configurator.es.js'), es);
  writeFileSync(join(dir, 'rack-configurator.css'), css);
  return ['dist-lib/rack-configurator.iife.js', 'dist-lib/rack-configurator.es.js', 'dist-lib/rack-configurator.css'];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const t0 = Date.now();
    const gerados = process.argv.includes('--lib') ? construirBiblioteca() : construirSite();
    console.log(`empacotado em ${Date.now() - t0} ms:\n  ${gerados.join('\n  ')}`);
  } catch (e) {
    if (e instanceof ErroEmpacotar) {
      console.error(`erro no empacotamento: ${e.message}`);
      process.exit(1);
    }
    throw e;
  }
}
