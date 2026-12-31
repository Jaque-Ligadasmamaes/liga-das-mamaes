import { describe, it, expect } from 'vitest';
import { quandoTexto, localInput, idade } from './tempo.js';

const agora = new Date(2027, 0, 1, 10, 0); // sexta, 1/1/2027 10:00
describe('quandoTexto', () => {
  it('hoje, amanhã e dia da semana', () => {
    expect(quandoTexto(new Date(2027, 0, 1, 15, 0).toISOString(), agora)).toBe('Hoje, 15:00');
    expect(quandoTexto(new Date(2027, 0, 1, 9, 0).toISOString(), agora)).toBe('Agora, desde 09:00');
    expect(quandoTexto(new Date(2027, 0, 2, 10, 30).toISOString(), agora)).toBe('Amanhã, 10:30');
    expect(quandoTexto(new Date(2027, 0, 4, 9, 0).toISOString(), agora)).toBe('Segunda, 09:00');
  });
});
describe('localInput', () => {
  it('arredonda para a próxima meia hora', () => {
    expect(localInput(2, new Date(2027, 0, 1, 10, 10))).toBe('2027-01-01T12:30');
    expect(localInput(2, new Date(2027, 0, 1, 10, 40))).toBe('2027-01-01T13:00');
  });
});
describe('idade', () => {
  it('meses até 2 anos, depois anos', () => {
    expect(idade('2026-07-01', agora)).toBe('6 meses');
    expect(idade('2023-12-15', agora)).toBe('3 anos');
    expect(idade('2026-12-01', agora)).toBe('1 mês');
  });
});
import { haQuanto } from './tempo.js';
describe('haQuanto', () => {
  it('minutos, horas, ontem', () => {
    expect(haQuanto(new Date(2027, 0, 1, 9, 50).toISOString(), agora)).toBe('há 10 min');
    expect(haQuanto(new Date(2027, 0, 1, 5, 0).toISOString(), agora)).toBe('há 5 h');
    expect(haQuanto(new Date(2026, 11, 31, 20, 0).toISOString(), agora)).toBe('ontem');
  });
});
