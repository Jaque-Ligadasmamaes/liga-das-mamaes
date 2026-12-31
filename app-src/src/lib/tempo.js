// Datas em português, no fuso do aparelho.
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export function quandoTexto(iso, agora = new Date()) {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia0 = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - dia0) / 864e5);
  if (diff === 0) return d < agora ? `Agora, desde ${hora}` : `Hoje, ${hora}`;
  if (diff === 1) return `Amanhã, ${hora}`;
  if (diff > 1 && diff < 7) return `${DIAS[d.getDay()][0].toUpperCase() + DIAS[d.getDay()].slice(1)}, ${hora}`;
  return `${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}, ${hora}`;
}

// Valor para <input type="datetime-local"> daqui a N horas, arredondado para a meia hora.
export function localInput(horas = 2, agora = new Date()) {
  const d = new Date(agora.getTime() + horas * 36e5);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const idade = (nasc, agora = new Date()) => {
  if (!nasc) return '';
  const n = new Date(nasc + 'T12:00:00');
  let meses = (agora.getFullYear() - n.getFullYear()) * 12 + agora.getMonth() - n.getMonth() - (agora.getDate() < n.getDate() ? 1 : 0);
  if (meses < 0) return '';
  if (meses < 24) return meses <= 1 ? `${meses} mês` : `${meses} meses`;
  return `${Math.floor(meses / 12)} anos`;
};

// Para coisas que já aconteceram: "há 5 min", "há 3 h", "ontem", "28 de dez."
export function haQuanto(iso, agora = new Date()) {
  const min = Math.round((agora - new Date(iso)) / 6e4);
  if (min < 1) return 'agora mesmo';
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60 && new Date(iso).getDate() === agora.getDate()) return `há ${Math.floor(min / 60)} h`;
  if (min < 48 * 60) return 'ontem';
  return new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
}
