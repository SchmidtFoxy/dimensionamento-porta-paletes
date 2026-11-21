// Tipos mínimos do executor de testes nativo do Node (node:test), só o que o projeto usa.
// Evita depender do pacote @types/node.
declare module 'node:test' {
  type Corpo = () => void | Promise<void>;
  export function describe(nome: string, corpo: Corpo): void;
  export function it(nome: string, corpo: Corpo): void;
  export function before(corpo: Corpo): void;
}
