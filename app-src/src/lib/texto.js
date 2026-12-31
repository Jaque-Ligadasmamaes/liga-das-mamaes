// Funções puras do app (sem React, sem rede): fáceis de testar.

export const normalizar = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Todas as palavras do termo precisam aparecer em algum dos campos.
export function buscar(itens, termo, campos) {
  const palavras = normalizar(termo).split(' ').filter(Boolean);
  if (!palavras.length) return itens;
  return itens.filter((it) => {
    const alvo = normalizar(campos.map((c) => (Array.isArray(it[c]) ? it[c].join(' ') : it[c])).join(' '));
    return palavras.every((p) => alvo.includes(p));
  });
}

export function waLink(numero, msg) {
  let d = String(numero ?? '').replace(/\D/g, '');
  if (d.length < 10) return '';
  if (!d.startsWith('55')) d = '55' + d;
  return `https://wa.me/${d}${msg ? '?text=' + encodeURIComponent(msg) : ''}`;
}

export function safeUrl(u) {
  const s = String(u ?? '').trim();
  if (!s) return '';
  const comProto = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s;
  try {
    const url = new URL(comProto);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href.replace(/\/$/, s.endsWith('/') ? '/' : '') : '';
  } catch { return ''; }
}

export function instaUrl(h) {
  const s = String(h ?? '').trim();
  if (!s) return '';
  if (/instagram\.com/i.test(s)) return safeUrl(s);
  return 'https://instagram.com/' + s.replace(/^@/, '').replace(/[^\w.]/g, '');
}

export function validarCadastro(d) {
  const erros = {};
  const nome = String(d.nome ?? '').trim();
  if (nome.length < 2 || nome.length > 120) erros.nome = 'Escreva o nome do negócio (2 a 120 letras).';
  if (!String(d.categoria ?? '').trim()) erros.categoria = 'Escolha uma categoria.';
  if (!String(d.whatsapp ?? '').replace(/\D/g, '') && !String(d.instagram ?? '').trim())
    erros.contato = 'Deixe pelo menos um WhatsApp ou Instagram.';
  return { ok: !Object.keys(erros).length, erros };
}

// Busca tolerante: se não achar nada, tenta pelo começo das palavras (pediatra → pediat…).
export function buscarFlex(itens, termo, campos) {
  const exato = buscar(itens, termo, campos);
  if (exato.length || !normalizar(termo)) return exato;
  const raiz = normalizar(termo).split(' ').map((p) => (p.length > 5 ? p.slice(0, Math.max(5, p.length - 3)) : p)).join(' ');
  return buscar(itens, raiz, campos);
}
