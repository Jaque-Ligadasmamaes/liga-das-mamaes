export const ALERGENOS = [['leite', 'Leite'], ['ovo', 'Ovo'], ['trigo', 'Trigo/glúten'], ['aveia', 'Aveia'], ['amendoim', 'Amendoim'], ['castanhas', 'Castanhas'], ['soja', 'Soja'], ['peixe', 'Peixe/frutos do mar']];
export const FAIXAS = [[null, 'Todas as idades'], [6, 'A partir de 6 meses'], [12, 'A partir de 1 ano'], [24, 'A partir de 2 anos']];

export function idadeTexto(meses) {
  if (meses == null) return '';
  if (meses < 12) return `A partir de ${meses} meses`;
  const anos = Math.floor(meses / 12);
  return `A partir de ${anos} ${anos === 1 ? 'ano' : 'anos'}`;
}

// Filtro "a partir de X": mostra o que serve para uma criança daquela idade (idade mínima <= faixa).
export const serveParaIdade = (ideia, faixa) => faixa == null || ideia.idade_min_meses == null || ideia.idade_min_meses <= faixa;

export const linhas = (txt) => String(txt || '').split('\n').map((l) => l.replace(/^\s*[-•\d.)]+\s*/, '').trim()).filter(Boolean);
