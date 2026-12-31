import { describe, it, expect } from 'vitest';
import { embaralhar, cartasMemoria, jogarMemoria, memoriaCompleta, conferirToque } from './jogos.js';

describe('memória', () => {
  const cartas = cartasMemoria(['🐶', '🐱'], () => 0.5);
  const inicio = { cartas, viradas: [], achadas: [], jogadas: 0 };
  const par = (f) => cartas.filter((c) => c.f === f).map((c) => c.id);
  it('tem cada figura duas vezes', () => {
    expect(cartas.length).toBe(4);
    expect(par('🐶').length).toBe(2);
  });
  it('acertar um par guarda as duas cartas', () => {
    const [a, b] = par('🐶');
    const e = jogarMemoria(jogarMemoria(inicio, a), b);
    expect(e.achadas.sort()).toEqual([a, b].sort());
    expect(e.viradas).toEqual([]);
  });
  it('errar deixa as duas viradas e não aceita terceira', () => {
    const e = jogarMemoria(jogarMemoria(inicio, par('🐶')[0]), par('🐱')[0]);
    expect(e.viradas.length).toBe(2);
    expect(jogarMemoria(e, par('🐶')[1])).toBe(e);
  });
  it('completa quando acha tudo', () => {
    let e = inicio;
    for (const f of ['🐶', '🐱']) for (const id of par(f)) e = jogarMemoria(e, id);
    expect(memoriaCompleta(e)).toBe(true);
  });
  it('embaralhar não perde itens', () => {
    expect(embaralhar([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
  });
});

describe('sequência de cores', () => {
  it('confere cada toque', () => {
    expect(conferirToque([0, 2, 1], [0])).toBe('continua');
    expect(conferirToque([0, 2, 1], [0, 2, 1])).toBe('completou');
    expect(conferirToque([0, 2, 1], [0, 3])).toBe('errou');
  });
});

import { rodadaEscolha, rodadaContar } from './jogos.js';
describe('jogos de tocar no certo', () => {
  it('o alvo está entre as opções, sem repetir', () => {
    const l = ['a', 'b', 'c', 'd', 'e']; let ant;
    for (let i = 0; i < 200; i++) {
      const r = rodadaEscolha(l, 4, ant);
      expect(r.opcoes).toContain(r.alvo); expect(new Set(r.opcoes).size).toBe(4); expect(r.alvo).not.toBe(ant); ant = r.alvo;
    }
  });
  it('contar fica no limite e sempre tem a resposta', () => {
    let ant;
    for (let i = 0; i < 400; i++) {
      const rod = i % 8; const max = rod < 4 ? 5 : 10; const r = rodadaContar(rod, ant);
      expect(r.opcoes).toContain(r.n); expect(r.n).not.toBe(ant);
      expect(Math.min(...r.opcoes)).toBeGreaterThan(0); expect(Math.max(...r.opcoes)).toBeLessThanOrEqual(max); ant = r.n;
    }
  });
});

import { jogosDaFaixa, textoIdade } from './jogos.js';
describe('catálogo por idade', () => {
  const l = [{ id: 'bebe', idades: [2, 3] }, { id: 'kart', idades: [4, 12] }, { id: 'pintar', idades: [2, 12] }, { id: 'contar', idades: [4, 7] }];
  const ids = (f) => jogosDaFaixa(l, f).map((j) => j.id);
  it('mostra só o que serve para a idade', () => {
    expect(ids('')).toHaveLength(4);
    expect(ids('2-3')).toEqual(['bebe', 'pintar']);
    expect(ids('4-6')).toEqual(['kart', 'pintar', 'contar']);
    expect(ids('7-12')).toEqual(['kart', 'pintar', 'contar']);
  });
  it('escreve a idade em português simples', () => {
    expect(textoIdade([4, 12])).toBe('A partir de 4 anos');
    expect(textoIdade([2, 3])).toBe('De 2 a 3 anos');
  });
});
