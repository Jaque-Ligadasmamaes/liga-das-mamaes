// Monta os eventos de um remédio para o Google Agenda.
// Intervalos que dividem 24h (4, 6, 8, 12, 24) viram eventos diários repetidos (um por horário do dia);
// outros intervalos viram eventos avulsos (até 60).
export function planoRemedio({ inicio, intervaloH, dias }) {
  const h = Number(intervaloH); const d = Math.max(1, Math.min(90, Number(dias) || 1));
  if (!(h >= 1 && h <= 48)) throw new Error('intervalo inválido');
  const comeco = new Date(inicio);
  if (24 % h === 0) {
    const porDia = 24 / h;
    return Array.from({ length: porDia }, (_, i) => ({ start: new Date(comeco.getTime() + i * h * 36e5), rrule: `RRULE:FREQ=DAILY;COUNT=${d}` }));
  }
  const total = Math.min(60, Math.ceil((d * 24) / h));
  return Array.from({ length: total }, (_, i) => ({ start: new Date(comeco.getTime() + i * h * 36e5), rrule: null }));
}

export function eventoGoogle({ titulo, descricao, start, minutos = 15, rrule, lembretes = [0], fuso = 'America/Sao_Paulo', local }) {
  const fim = new Date(new Date(start).getTime() + minutos * 6e4);
  return {
    summary: titulo, description: descricao || undefined, location: local || undefined,
    start: { dateTime: new Date(start).toISOString(), timeZone: fuso }, end: { dateTime: fim.toISOString(), timeZone: fuso },
    recurrence: rrule ? [rrule] : undefined,
    reminders: { useDefault: false, overrides: lembretes.map((m) => ({ method: 'popup', minutes: m })) },
  };
}

// Próxima dose a partir das doses dadas (✓) e do intervalo.
export function proximaDose({ inicio, intervaloH, doses = [] }, agora = new Date()) {
  const base = doses.length ? new Date(doses[doses.length - 1]) : new Date(inicio);
  const prox = doses.length ? new Date(base.getTime() + intervaloH * 36e5) : base;
  return { quando: prox, atrasada: prox < agora };
}
