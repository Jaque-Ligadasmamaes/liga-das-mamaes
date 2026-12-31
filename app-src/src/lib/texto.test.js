import { describe, it, expect } from 'vitest';
import { normalizar, buscar, waLink, safeUrl, instaUrl, validarCadastro } from './texto.js';

describe('normalizar e buscar', () => {
  it('ignora acento e maiúscula', () => {
    expect(normalizar('Pediátrica FONO')).toBe('pediatrica fono');
  });
  const itens = [
    { nome: 'Clínica Pediátrica Sol', categoria: 'Saúde', descricao: '' },
    { nome: 'Fono Kids', categoria: 'Saúde', descricao: 'fonoaudióloga infantil' },
    { nome: 'Bolo da Ana', categoria: 'Alimentação', descricao: 'bolos de aniversário' },
  ];
  it('encontra por parte da palavra sem acento', () => {
    expect(buscar(itens, 'pediatra', ['nome']).length).toBe(0);
    expect(buscar(itens, 'pediatr', ['nome']).map((i) => i.nome)).toEqual(['Clínica Pediátrica Sol']);
    expect(buscar(itens, 'FONOAUDIOLOGA', ['nome', 'descricao']).map((i) => i.nome)).toEqual(['Fono Kids']);
  });
  it('exige todas as palavras', () => {
    expect(buscar(itens, 'bolo aniversario', ['nome', 'descricao']).length).toBe(1);
    expect(buscar(itens, 'bolo fono', ['nome', 'descricao']).length).toBe(0);
  });
  it('termo vazio devolve tudo', () => {
    expect(buscar(itens, '  ', ['nome']).length).toBe(3);
  });
});

describe('links', () => {
  it('wa.me com máscara e DDI', () => {
    expect(waLink('(11) 98765-4321')).toBe('https://wa.me/5511987654321');
    expect(waLink('+55 11 98765 4321', 'Oi!')).toBe('https://wa.me/5511987654321?text=Oi!');
    expect(waLink('abc')).toBe('');
  });
  it('safeUrl só aceita http(s)', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('www.loja.com.br')).toBe('https://www.loja.com.br');
    expect(safeUrl('https://x.com/a')).toBe('https://x.com/a');
  });
  it('instagram', () => {
    expect(instaUrl('@bolo.da.ana')).toBe('https://instagram.com/bolo.da.ana');
    expect(instaUrl('https://instagram.com/x')).toBe('https://instagram.com/x');
    expect(instaUrl('')).toBe('');
  });
});

describe('validarCadastro', () => {
  it('exige nome, categoria e um contato', () => {
    const r = validarCadastro({ nome: 'A', categoria: '', whatsapp: '', instagram: '' });
    expect(r.ok).toBe(false);
    expect(Object.keys(r.erros).sort()).toEqual(['categoria', 'contato', 'nome']);
  });
  it('aceita cadastro completo', () => {
    expect(validarCadastro({ nome: 'Bolo da Ana', categoria: 'Alimentação', whatsapp: '11987654321' }).ok).toBe(true);
  });
});

import { buscarFlex } from './texto.js';
describe('buscarFlex', () => {
  const itens = [{ nome: 'Clínica Pediátrica Sol' }, { nome: 'Fotografia da Bia' }];
  it('acha "pediatra" em "Pediátrica" e "fotógrafa" em "Fotografia"', () => {
    expect(buscarFlex(itens, 'pediatra', ['nome']).length).toBe(1);
    expect(buscarFlex(itens, 'Fotógrafa', ['nome'])[0].nome).toBe('Fotografia da Bia');
  });
  it('prefere o resultado exato quando existe', () => {
    expect(buscarFlex(itens, 'sol', ['nome']).length).toBe(1);
  });
});
