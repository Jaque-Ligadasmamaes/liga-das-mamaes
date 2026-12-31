import { describe, it, expect } from 'vitest';
import { idadeTexto, serveParaIdade, linhas } from './ideias.js';
describe('ideias', () => {
  it('idade em meses e anos', () => {
    expect(idadeTexto(6)).toBe('A partir de 6 meses');
    expect(idadeTexto(12)).toBe('A partir de 1 ano');
    expect(idadeTexto(24)).toBe('A partir de 2 anos');
    expect(idadeTexto(null)).toBe('');
  });
  it('filtro por idade mostra o que serve para a criança', () => {
    expect(serveParaIdade({ idade_min_meses: 9 }, 6)).toBe(false);
    expect(serveParaIdade({ idade_min_meses: 6 }, 12)).toBe(true);
    expect(serveParaIdade({ idade_min_meses: null }, 6)).toBe(true);
  });
  it('linhas limpa marcadores', () => {
    expect(linhas('1. Cozinhe\n- Amasse\n\n• Sirva')).toEqual(['Cozinhe', 'Amasse', 'Sirva']);
  });
});
