import { createClient } from '@supabase/supabase-js';

// Chaves públicas (as mesmas do site). A segurança vem das regras do banco (RLS).
export const SUPABASE_URL = 'https://hrgvtdfsqtjlfzhsdcnk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_WK084yz0hOSX7uVE79YNHw_GcPJiBRR';
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, flowType: 'pkce', detectSessionInUrl: true } });

export const CATEGORIAS = [
  ['Escolas e berçários', '🎒'], ['Saúde', '🩺'], ['Convênios', '🛡️'], ['Festas e buffets', '🎈'],
  ['Fotografia', '📸'], ['Alimentação', '🍰'], ['Moda e enxoval', '👗'], ['Casa e serviços', '🏡'],
  ['Beleza e bem-estar', '💅'], ['Atividades infantis', '🧩'], ['Outros', '✨'],
];
export const emojiCategoria = (c) => (CATEGORIAS.find(([n]) => n === c) || [, '✨'])[1];
export const CIDADES = ['Atibaia', 'Bom Jesus dos Perdões', 'Nazaré Paulista', 'Piracaia', 'Bragança Paulista', 'Mairiporã', 'Itatiba', 'Jarinu', 'Outra'];
export const TIPOS_LUGAR = [['restaurante', 'Restaurantes', '🍝'], ['parque', 'Parques', '🌳'], ['espaco', 'Espaços kids', '🎠'], ['outro', 'Outros', '📍']];
export const COMODIDADES = [
  ['brinquedoteca', 'Brinquedoteca', '🧸'], ['trocador', 'Trocador', '🚼'], ['cardapio_kids', 'Cardápio kids', '🍟'],
  ['area_externa', 'Área ao ar livre', '🌤️'], ['cadeirao', 'Cadeirão', '🪑'], ['acessivel', 'Acessível p/ carrinho', '♿'],
  ['estacionamento', 'Estacionamento', '🚗'], ['monitor', 'Monitor(a)', '🙋'],
];

// Guarda a última resposta no aparelho: o app abre mesmo sem internet.
const guardar = (k, v) => { try { localStorage.setItem('liga:' + k, JSON.stringify(v)); } catch {} };
const lembrar = (k) => { try { return JSON.parse(localStorage.getItem('liga:' + k)); } catch { return null; } };

async function lista(chave, consulta) {
  try {
    const { data, error } = await consulta;
    if (error) throw error;
    guardar(chave, data);
    return { itens: data, offline: false };
  } catch (e) {
    const salvo = lembrar(chave);
    return { itens: salvo || [], offline: true, erro: e };
  }
}

export const listarNegocios = () => lista('negocios',
  sb.from('negocios').select('id,nome,categoria,cidade,descricao,whatsapp,instagram,site,endereco,foto_url,de_mae,indicado_por,plano').eq('status', 'aprovado').order('nome'));
// Tira a dúvida interna do painel, se alguém publicar sem resolver.
const semDuvida = (t) => (t || '').replace(/^DÚVIDA:[\s\S]*?(\n---\n|$)/, '');
export const listarLugares = () => lista('lugares',
  sb.from('lugares').select('id,nome,tipo,cidade,endereco,descricao,comodidades,instagram,whatsapp,foto_url,parceiro').eq('status', 'aprovado').order('nome')).then((r) => ({ ...r, itens: r.itens.map((l) => ({ ...l, descricao: semDuvida(l.descricao) })) }));
export const listarAchadinhos = () => lista('achadinhos',
  sb.from('achadinhos').select('id,titulo,descricao,loja,preco,preco_antigo,cupom,link,imagem_url,categoria,publicado_em').eq('status', 'publicado').order('publicado_em', { ascending: false }).limit(40));
export const listarEventos = () => lista('eventos',
  sb.from('eventos').select('id,titulo,tipo,data,hora,local').eq('publicado', true).order('data'));
export const listarEpisodios = () => lista('episodios',
  sb.from('episodios').select('id,numero,titulo,convidada,negocio_id,resumo,link,capa_url,data').eq('publicado', true).order('data', { ascending: false }));

export async function cadastrarNegocio(d) {
  const linha = {
    nome: d.nome.trim(), categoria: d.categoria, cidade: d.cidade || null, descricao: d.descricao?.trim() || null,
    whatsapp: d.whatsapp?.trim() || null, instagram: d.instagram?.trim() || null, site: d.site?.trim() || null,
    de_mae: true, indicado_por: d.responsavel?.trim() || null, status: 'pendente', plano: 'gratis',
  };
  const { error } = await sb.from('negocios').insert(linha);
  if (error) throw error;
}

export async function sugerirLugar(d) {
  const linha = {
    nome: d.nome.trim(), tipo: d.tipo, cidade: d.cidade || null, endereco: d.endereco?.trim() || null,
    descricao: d.descricao?.trim() || null, comodidades: d.comodidades || [], instagram: d.instagram?.trim() || null,
    sugerido_por: d.sugerido_por?.trim() || null, status: 'pendente',
  };
  const { error } = await sb.from('lugares').insert(linha);
  if (error) throw error;
}

export function registrarClique(alvo, refId) {
  sb.from('metricas').insert({ tipo: 'clique', alvo: String(alvo).slice(0, 40), ref_id: refId || null }).then(() => {}, () => {});
}
export function registrarVisita(alvo) {
  sb.from('metricas').insert({ tipo: 'visita', alvo: String(alvo).slice(0, 40) }).then(() => {}, () => {});
}
