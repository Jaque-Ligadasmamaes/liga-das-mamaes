import { describe, it, expect } from 'vitest';
import { planoRemedio, eventoGoogle, proximaDose } from './remedio.js';

const inicio = new Date('2027-01-04T08:00:00-03:00');
describe('planoRemedio', () => {
  it('8 em 8 horas por 7 dias vira 3 eventos diários', () => {
    const p = planoRemedio({ inicio, intervaloH: 8, dias: 7 });
    expect(p.length).toBe(3);
    expect(p.map((e) => e.start.getUTCHours())).toEqual([11, 19, 3]);
    expect(p.every((e) => e.rrule === 'RRULE:FREQ=DAILY;COUNT=7')).toBe(true);
  });
  it('de 5 em 5 horas por 2 dias vira 10 eventos avulsos', () => {
    const p = planoRemedio({ inicio, intervaloH: 5, dias: 2 });
    expect(p.length).toBe(10);
    expect(p[1].start - p[0].start).toBe(5 * 36e5);
    expect(p[0].rrule).toBeNull();
  });
  it('recusa intervalo inválido', () => {
    expect(() => planoRemedio({ inicio, intervaloH: 0, dias: 1 })).toThrow();
  });
});
describe('eventoGoogle', () => {
  it('tem alarme na hora e fuso de São Paulo', () => {
    const ev = eventoGoogle({ titulo: '💊 Amoxicilina 5ml (Léo)', start: inicio, rrule: 'RRULE:FREQ=DAILY;COUNT=7' });
    expect(ev.reminders).toEqual({ useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] });
    expect(ev.start.timeZone).toBe('America/Sao_Paulo');
    expect(ev.recurrence).toEqual(['RRULE:FREQ=DAILY;COUNT=7']);
  });
});
describe('proximaDose', () => {
  it('sem dose dada, é o início; depois soma o intervalo', () => {
    expect(proximaDose({ inicio, intervaloH: 8 }, inicio).quando.getTime()).toBe(inicio.getTime());
    const r = proximaDose({ inicio, intervaloH: 8, doses: ['2027-01-04T08:10:00-03:00'] }, new Date('2027-01-04T17:00:00-03:00'));
    expect(r.quando.toISOString()).toBe('2027-01-04T19:10:00.000Z');
    expect(r.atrasada).toBe(true);
  });
});
