// Fala direto com o Google da mãe, pelo celular. Nada disso passa pelo servidor da Liga.
import { sb } from './dados.js';

const ESCOPOS = 'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/drive.file';
const NOME_PASTA = 'Liga – Minha Família';
const NOME_ARQ = 'liga-minha-familia.json';
const NOME_AGENDA = 'Liga – Minha Família';
let token = null;
let expira = 0;

export async function clientId() {
  const { data } = await sb.from('config').select('valor').eq('chave', 'google_client_id').maybeSingle();
  return (data?.valor || '').trim();
}

export function carregarGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = () => falha(new Error('sem internet'));
    document.head.appendChild(s);
  });
}

async function novoNonce() {
  const cru = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
  const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cru));
  return [cru, Array.from(new Uint8Array(resumo), (b) => b.toString(16).padStart(2, '0')).join('')];
}

// Botão oficial do Google. Devolve o comprovante de login, sem precisar do segredo da chave.
export async function botaoEntrar(el, aoEntrar) {
  const id = await clientId();
  if (!id) throw new Error('nao_configurado');
  const [[cru, resumo]] = await Promise.all([novoNonce(), carregarGis()]);
  window.google.accounts.id.initialize({
    client_id: id, nonce: resumo, ux_mode: 'popup', auto_select: false,
    callback: (r) => aoEntrar({ token: r.credential, nonce: cru }),
  });
  el.replaceChildren();
  window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', locale: 'pt-BR', width: Math.min(el.clientWidth || 320, 400) });
}

export const conectado = () => token && Date.now() < expira;

export async function conectar({ silencioso = false } = {}) {
  const id = await clientId();
  if (!id) throw new Error('nao_configurado');
  await carregarGis();
  return new Promise((ok, falha) => {
    const cliente = window.google.accounts.oauth2.initTokenClient({
      client_id: id, scope: ESCOPOS, prompt: silencioso ? '' : undefined,
      callback: (r) => {
        if (r.error) return falha(new Error(r.error));
        token = r.access_token; expira = Date.now() + (Number(r.expires_in) - 60) * 1000;
        try { localStorage.setItem('liga:familia_google', '1'); } catch {}
        ok();
      },
      error_callback: (e) => falha(new Error(e?.type || 'cancelado')),
    });
    cliente.requestAccessToken();
  });
}

export function desconectar() {
  if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token, () => {});
  token = null; expira = 0;
  try { localStorage.removeItem('liga:familia_google'); localStorage.removeItem('liga:familia_cache'); } catch {}
}

async function api(url, opcoes = {}) {
  if (!conectado()) throw new Error('desconectado');
  const r = await fetch(url, { ...opcoes, headers: { Authorization: `Bearer ${token}`, ...(opcoes.headers || {}) } });
  if (r.status === 401) { token = null; throw new Error('desconectado'); }
  if (!r.ok) throw new Error(`google_${r.status}`);
  return r.status === 204 ? null : r.json();
}
const json = (corpo) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });

/* ---------- Drive ---------- */
async function acharArquivo(q) {
  const r = await api(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q + ' and trashed=false')}&fields=files(id,name,webViewLink)&spaces=drive`);
  return r.files[0] || null;
}

async function pasta() {
  const achada = await acharArquivo(`name='${NOME_PASTA}' and mimeType='application/vnd.google-apps.folder'`);
  if (achada) return achada;
  return api('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', { method: 'POST', ...json({ name: NOME_PASTA, mimeType: 'application/vnd.google-apps.folder' }) });
}

async function enviarMultipart({ metadados, conteudo, tipo, id }) {
  const limite = 'liga' + Math.random().toString(36).slice(2);
  const corpo = new Blob([
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadados)}\r\n`,
    `--${limite}\r\nContent-Type: ${tipo}\r\n\r\n`, conteudo, `\r\n--${limite}--`,
  ]);
  const url = id ? `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=multipart&fields=id,name,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,mimeType,createdTime,appProperties';
  return api(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${limite}` }, body: corpo });
}

const VAZIO = { versao: 1, filhos: [], contatos: [], remedios: [], calendarId: null, pastaId: null, pastaLink: null };

// Carrega (ou cria) a pasta, o arquivo de dados e a agenda da família.
export async function abrirFamilia() {
  const p = await pasta();
  const arq = await acharArquivo(`name='${NOME_ARQ}' and '${p.id}' in parents`);
  let dados = { ...VAZIO };
  if (arq) dados = { ...VAZIO, ...(await api(`https://www.googleapis.com/drive/v3/files/${arq.id}?alt=media`)) };
  dados.pastaId = p.id; dados.pastaLink = p.webViewLink; dados._arquivoId = arq?.id || null;
  if (!dados.calendarId) {
    const cal = await api('https://www.googleapis.com/calendar/v3/calendars', { method: 'POST', ...json({ summary: NOME_AGENDA, timeZone: 'America/Sao_Paulo', description: 'Consultas, vacinas e remédios (app da Liga das Mamães)' }) });
    dados.calendarId = cal.id;
    dados = await salvarFamilia(dados);
  }
  guardarCache(dados);
  return dados;
}

export async function salvarFamilia(dados) {
  const { _arquivoId, ...limpo } = dados;
  const conteudo = new Blob([JSON.stringify(limpo)], { type: 'application/json' });
  const r = await enviarMultipart({ metadados: _arquivoId ? { name: NOME_ARQ } : { name: NOME_ARQ, parents: [dados.pastaId] }, conteudo, tipo: 'application/json', id: _arquivoId });
  const novo = { ...dados, _arquivoId: r.id };
  guardarCache(novo);
  return novo;
}

// Cópia no próprio celular para a ficha de emergência abrir sem internet.
function guardarCache(d) { try { localStorage.setItem('liga:familia_cache', JSON.stringify(d)); } catch {} }
export function familiaCache() { try { return JSON.parse(localStorage.getItem('liga:familia_cache')); } catch { return null; } }

export async function listarDocumentos(pastaId) {
  const q = encodeURIComponent(`'${pastaId}' in parents and trashed=false and name != '${NOME_ARQ}'`);
  const r = await api(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&fields=files(id,name,mimeType,webViewLink,thumbnailLink,createdTime,appProperties)`);
  return r.files;
}

export function enviarDocumento({ pastaId, arquivo, tipo, filho }) {
  return enviarMultipart({
    metadados: { name: arquivo.name, parents: [pastaId], appProperties: { tipo, filho: filho || '' } },
    conteudo: arquivo, tipo: arquivo.type || 'application/octet-stream',
  });
}

export const apagarDocumento = (id) => api(`https://www.googleapis.com/drive/v3/files/${id}`, { method: 'DELETE' });

/* ---------- Agenda ---------- */
export async function listarEventos(calendarId, dias = 45) {
  const ini = new Date(); ini.setHours(0, 0, 0, 0);
  const fim = new Date(ini.getTime() + dias * 864e5);
  const r = await api(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?singleEvents=true&orderBy=startTime&maxResults=80&timeMin=${ini.toISOString()}&timeMax=${fim.toISOString()}`);
  return r.items || [];
}

export const criarEvento = (calendarId, evento) =>
  api(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, { method: 'POST', ...json(evento) });
export const apagarEvento = (calendarId, id) =>
  api(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${id}`, { method: 'DELETE' });
