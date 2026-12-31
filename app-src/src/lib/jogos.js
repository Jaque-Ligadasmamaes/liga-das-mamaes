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
