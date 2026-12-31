// Lógica dos mini-jogos (sem tela): fácil de testar.

export function embaralhar(lista, rnd = Math.random) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Memória: cada figura aparece 2 vezes.
export function cartasMemoria(figuras, rnd) {
  return embaralhar(figuras.flatMap((f, i) => [{ id: i * 2, f }, { id: i * 2 + 1, f }]), rnd);
}

// Resolve uma jogada: recebe as cartas viradas (ids) e devolve o novo estado.
export function jogarMemoria(estado, id) {
  const { cartas, viradas, achadas } = estado;
  if (achadas.includes(id) || viradas.includes(id) || viradas.length >= 2) return estado;
  const novas = [...viradas, id];
  if (novas.length < 2) return { ...estado, viradas: novas };
  const [a, b] = novas.map((x) => cartas.find((c) => c.id === x));
  if (a.f === b.f) return { ...estado, viradas: [], achadas: [...achadas, a.id, b.id], jogadas: estado.jogadas + 1 };
  return { ...estado, viradas: novas, jogadas: estado.jogadas + 1 };
}
export const memoriaCompleta = (e) => e.achadas.length === e.cartas.length;

// Sequência de cores: confere o toque da criança.
export function conferirToque(sequencia, toques) {
  const i = toques.length - 1;
  if (toques[i] !== sequencia[i]) return 'errou';
  return toques.length === sequencia.length ? 'completou' : 'continua';
}

// Sorteia um alvo (diferente do anterior) e as opções, já embaralhadas, com o alvo entre elas.
export function rodadaEscolha(lista, quantas, anterior, rnd = Math.random) {
  const alvo = embaralhar(lista.filter((x) => x !== anterior), rnd)[0];
  const outras = embaralhar(lista.filter((x) => x !== alvo), rnd).slice(0, quantas - 1);
  return { alvo, opcoes: embaralhar([alvo, ...outras], rnd) };
}

// Contar: até 5 no começo, até 10 depois. As opções são números vizinhos, em ordem.
export function rodadaContar(rodada, anterior, rnd = Math.random) {
  const max = rodada < 4 ? 5 : 10;
  let n = 1 + Math.floor(rnd() * max);
  if (n === anterior) n = n === max ? 1 : n + 1;
  const ini = Math.min(Math.max(1, n - Math.floor(rnd() * 3)), max - 2);
  return { n, opcoes: [ini, ini + 1, ini + 2] };
}

// Catálogo por idade: faixa '4-6' mostra tudo o que serve a alguma criança desse grupo; '' mostra tudo.
export function jogosDaFaixa(lista, faixa) {
  if (!faixa) return lista;
  const [de, ate] = faixa.split('-').map(Number);
  return lista.filter((j) => j.idades[0] <= ate && j.idades[1] >= de);
}
export const textoIdade = ([de, ate]) => (ate >= 12 ? `A partir de ${de} anos` : `De ${de} a ${ate} anos`);
