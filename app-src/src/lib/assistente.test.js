import { describe, expect, it } from 'vitest';
import { responder, palavras, procurar } from './assistente.js';

const dados = {
  negocios: [
    { id: 1, nome: 'Óticas Luri', categoria: 'Saúde', cidade: 'Atibaia', descricao: 'Parceira amiga da Liga' },
    { id: 2, nome: 'Dra. Ana', categoria: 'Saúde', cidade: 'Atibaia', descricao: 'Pediatra, atende recém-nascido' },
    { id: 3, nome: 'Bolos da Bia', categoria: 'Alimentação', cidade: 'Bragança Paulista', descricao: 'Bolo de aniversário' },
    { id: 4, nome: 'Restaurante Nordestinos', categoria: 'Alimentação', cidade: 'Atibaia', descricao: '' },
  ],
  lugares: [
    { id: 'a', nome: 'Parque Edmundo Zanoni', tipo: 'parque', cidade: 'Atibaia', comodidades: ['area_externa', 'trocador'] },
    { id: 'b', nome: 'Cantina', tipo: 'restaurante', cidade: 'Bragança Paulista', comodidades: ['brinquedoteca'] },
  ],
  achadinhos: [{ id: 'o', titulo: '[TESTE] Fralda' }, { id: 'p', titulo: 'Fralda G' }],
  eventos: [{ id: 'x', titulo: 'Feira velha', data: '2026-12-01' }, { id: 'y', titulo: 'Feira', data: '2027-01-10' }],
  perguntas: [{ id: 'q', texto: 'Alguém usou fonoaudióloga?' }],
};
const r = (t) => responder(t, dados, new Date(2026, 11, 31));
const ids = (l) => l.map((x) => x.id);

describe('assistente', () => {
  it('acha a pediatra e não oferece a ótica', () => expect(ids(r('Alguém indica um pediatra em Atibaia?').negocios)).toEqual([2]));
  it('sem indicação, não inventa e manda para as Perguntas', () => {
    const x = r('preciso de um dentista'); expect(x.negocios).toEqual([]);
    expect(x.acoes[0].para).toBe('/perguntas?nova=preciso%20de%20um%20dentista');
  });
  it('categoria ampla mostra todos da categoria', () => expect(ids(r('médico').negocios).sort()).toEqual([1, 2]));
  it('lugar por comodidade e por cidade', () => {
    expect(ids(r('restaurante com brinquedoteca').lugares)).toEqual(['b']);
    expect(ids(r('lugar para ir hoje em Atibaia').lugares)).toEqual(['a']);
  });
  it('lugar que não existe oferece indicar', () => expect(r('parque com brinquedoteca').acoes.map((a) => a.rotulo)).toContain('Indicar um lugar'));
  it('sintoma não vira conselho, só indicação', () => {
    const x = r('meu bebê está com febre, qual a dose de dipirona?'); expect(x.fala).toMatch(/não posso orientar/); expect(ids(x.negocios)).toEqual([2]);
  });
  it('urgência vem antes de tudo', () => {
    expect(r('ele engasgou no restaurante').acoes[0].tel).toBe('192');
    expect(r('não aguento, quero morrer').acoes[0].tel).toBe('188');
    expect(r('meu marido me bateu').acoes[0].tel).toBe('180');
  });
  it('ofertas sem os itens de teste', () => expect(ids(r('oferta de fralda').ofertas)).toEqual(['p']));
  it('agenda só com o que vem', () => expect(ids(r('quando é a feira?').eventos)).toEqual(['y']));
  it('usa conversas das mães quando não há cadastro', () => expect(ids(r('fonoaudióloga').perguntas)).toEqual(['q']));
  it('atalhos por assunto', () => {
    expect(r('papinha 6 meses').acoes[0].para).toMatch(/receita/); expect(r('ideia de cabelo maluco').acoes[0].para).toMatch(/escola/);
    expect(r('lembrar do remédio').acoes[0].para).toBe('/familia');
  });
  it('aguenta vazio, só símbolos e listas que não vieram', () => {
    expect(r('').fala).toBeTruthy(); expect(r('???').fala).toBeTruthy(); expect(responder('bolo').negocios).toEqual([]);
  });
  it('não confunde assuntos parecidos', () => {
    expect(r('consulta com dentista').acoes[0].para).toMatch(/perguntas/);
    expect(r('meu filho não quer comer').lugares).toEqual([]);
    expect(r('loja de brinquedo').lugares).toEqual([]);
  });
  it('entende sinônimos', () => expect(ids(r('óculos infantil').negocios)).toEqual([1]));
  it('palavra só conta no começo', () => expect(procurar([{ n: 'Ano novo' }], palavras('ovo'), ['n'])).toEqual([]));
});
