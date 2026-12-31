import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { listarNegocios, listarEpisodios, cadastrarNegocio, registrarClique, CATEGORIAS, CIDADES, emojiCategoria } from '../dados.js';
import { buscarFlex, waLink, instaUrl, safeUrl, validarCadastro } from '../lib/texto.js';
import { useLista, LinhaNegocio, Avatar, Vazio, AvisoOffline } from '../comuns.jsx';
import { Lupa, Seta } from '../icones.jsx';

export function Voltar({ para }) {
  const navegar = useNavigate();
  return <button className="voltar" onClick={() => (window.history.state?.idx > 0 ? navegar(-1) : navegar(para))}><Seta />Voltar</button>;
}

export function Catalogo() {
  const neg = useLista(listarNegocios);
  const [cat, setCat] = useState('');
  const [termo, setTermo] = useState('');
  const navegar = useNavigate();
  const itens = useMemo(() => buscarFlex(neg.itens.filter((n) => !cat || n.categoria === cat), termo, ['nome', 'categoria', 'descricao', 'cidade']), [neg.itens, cat, termo]);
  // Destaques pagos primeiro, depois ordem alfabética
  const ordenados = [...itens].sort((a, b) => (b.plano !== 'gratis') - (a.plano !== 'gratis') || a.nome.localeCompare(b.nome, 'pt-BR'));
  const usadas = CATEGORIAS.filter(([c]) => neg.itens.some((n) => n.categoria === c));
  return (
    <div className="tela">
      <h1>Quem faz</h1>
      <p className="sub">Negócios das mães da Liga e serviços da região.</p>
      <AvisoOffline ativo={neg.offline} />
      <label className="busca" style={{ background: '#fff', boxShadow: 'var(--sombra)', margin: '14px 0 12px' }}>
        <Lupa /><input type="search" placeholder="Buscar por nome ou serviço" value={termo} onChange={(e) => setTermo(e.target.value)} aria-label="Buscar no catálogo" />
      </label>
      <div className="chips" role="group" aria-label="Categorias">
        <button className="chip" aria-pressed={!cat} onClick={() => setCat('')}>Todas</button>
        {usadas.map(([c, e]) => <button key={c} className="chip" aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}>{e} {c}</button>)}
      </div>
      <div style={{ marginTop: 12 }}>
        {neg.carregando ? <p className="sub">Carregando…</p>
          : ordenados.length ? <div className="lista">{ordenados.map((n) => <LinhaNegocio key={n.id} n={n} onClick={() => navegar('/maes/' + n.id)} />)}</div>
          : <Vazio emoji="🔎" titulo="Nada por aqui ainda">Seja a primeira desta categoria.</Vazio>}
      </div>
      <div className="botoes"><Link className="botao" to="/maes/cadastrar">Cadastrar meu negócio</Link></div>
    </div>
  );
}

export function Perfil() {
  const { id } = useParams();
  const neg = useLista(listarNegocios);
  const eps = useLista(listarEpisodios);
  const n = neg.itens.find((x) => x.id === id);
  if (neg.carregando) return <div className="tela"><Voltar para="/maes" /><p className="sub">Carregando…</p></div>;
  if (!n) return <div className="tela"><Voltar para="/maes" /><Vazio emoji="🤔" titulo="Não achei esse cadastro">Ele pode ter saído do catálogo.</Vazio></div>;
  const ep = eps.itens.find((e) => e.negocio_id === n.id);
  const zap = waLink(n.whatsapp, `Oi! Te achei no app da Liga das Mamães 💗`);
  return (
    <div className="tela">
      <Voltar para="/maes" />
      <div className="perfil-topo">
        <Avatar foto={n.foto_url} emoji={emojiCategoria(n.categoria)} />
        <div>
          <h1>{n.nome}</h1>
          <p className="sub" style={{ margin: '4px 0 0' }}>{[n.categoria, n.cidade].filter(Boolean).join(', ')}</p>
          {n.de_mae && <span className="selo" style={{ marginLeft: 0, marginTop: 6 }}>mãe da Liga</span>}
        </div>
      </div>
      {n.descricao && <p style={{ fontSize: 16 }}>{n.descricao}</p>}
      <div className="botoes">
        {zap && <a className="botao zap" href={zap} target="_blank" rel="noopener" onClick={() => registrarClique('negocio_whats', n.id)}>WhatsApp</a>}
        {n.instagram && <a className="botao linha-b" href={instaUrl(n.instagram)} target="_blank" rel="noopener" onClick={() => registrarClique('negocio_insta', n.id)}>Instagram</a>}
        {safeUrl(n.site) && <a className="botao linha-b" href={safeUrl(n.site)} target="_blank" rel="noopener" onClick={() => registrarClique('negocio_site', n.id)}>Site</a>}
      </div>
      {n.endereco && <div className="bloco"><h3>Onde fica</h3><p className="sub" style={{ margin: '4px 0 0' }}>{n.endereco}</p></div>}
      {n.indicado_por && <div className="bloco"><h3>{n.de_mae ? 'Quem está por trás' : 'Quem indicou'}</h3><p className="sub" style={{ margin: '4px 0 0' }}>{n.indicado_por}</p></div>}
      {!n.de_mae && !n.indicado_por && <p className="peq">Contato público da região. Nenhuma mãe da Liga indicou ainda.</p>}
      {ep && (
        <a className="bloco cafe" href={safeUrl(ep.link) || undefined} target="_blank" rel="noopener" style={{ display: 'block', textDecoration: 'none' }}>
          <h3>☕ No Café com a Liga</h3>
          <p style={{ margin: '6px 0 0' }}>{ep.titulo}{ep.convidada ? `, com ${ep.convidada}` : ''}</p>
        </a>
      )}
    </div>
  );
}

export function Cadastro() {
  const [d, setD] = useState({ nome: '', categoria: '', cidade: 'Atibaia', descricao: '', whatsapp: '', instagram: '', site: '', responsavel: '' });
  const [erros, setErros] = useState({});
  const [estado, setEstado] = useState('');
  const muda = (k) => (e) => setD({ ...d, [k]: e.target.value });
  async function enviar(e) {
    e.preventDefault();
    const v = validarCadastro(d);
    setErros(v.erros);
    if (!v.ok) return;
    setEstado('enviando');
    try { await cadastrarNegocio(d); setEstado('ok'); } catch { setEstado('falhou'); }
  }
  if (estado === 'ok') return (
    <div className="tela"><div className="ok"><div className="e">💗</div><h1>Recebido!</h1>
      <p className="sub">A Jaque confere e publica. Quando aparecer aqui, você já pode mandar o link para as clientes.</p>
      <div className="botoes"><Link className="botao" to="/maes">Ver o catálogo</Link></div></div></div>
  );
  return (
    <div className="tela">
      <Voltar para="/maes" />
      <h1>Cadastrar meu negócio</h1>
      <p className="sub">É grátis. Aparece para as mães da Liga depois que a Jaque aprovar.</p>
      <form onSubmit={enviar} noValidate>
        <label htmlFor="c-nome">Nome do negócio</label>
        <input id="c-nome" value={d.nome} onChange={muda('nome')} maxLength={120} autoComplete="organization" />
        {erros.nome && <div className="erro">{erros.nome}</div>}
        <label htmlFor="c-cat">O que você faz</label>
        <select id="c-cat" value={d.categoria} onChange={muda('categoria')}>
          <option value="">Escolha a categoria</option>
          {CATEGORIAS.map(([c, e]) => <option key={c} value={c}>{e} {c}</option>)}
        </select>
        {erros.categoria && <div className="erro">{erros.categoria}</div>}
        <label htmlFor="c-desc">Conte em poucas palavras</label>
        <textarea id="c-desc" value={d.descricao} onChange={muda('descricao')} maxLength={600} placeholder="Ex.: bolos de aniversário sob encomenda, entrego em Atibaia." />
        <label htmlFor="c-cid">Cidade</label>
        <select id="c-cid" value={d.cidade} onChange={muda('cidade')}>{CIDADES.map((c) => <option key={c}>{c}</option>)}</select>
        <label htmlFor="c-zap">WhatsApp do negócio</label>
        <input id="c-zap" value={d.whatsapp} onChange={muda('whatsapp')} inputMode="tel" placeholder="(11) 90000-0000" maxLength={30} />
        <label htmlFor="c-ig">Instagram</label>
        <input id="c-ig" value={d.instagram} onChange={muda('instagram')} placeholder="@seunegocio" maxLength={80} autoCapitalize="none" />
        {erros.contato && <div className="erro">{erros.contato}</div>}
        <label htmlFor="c-site">Site (se tiver)</label>
        <input id="c-site" value={d.site} onChange={muda('site')} inputMode="url" maxLength={200} autoCapitalize="none" />
        <label htmlFor="c-resp">Seu nome</label>
        <input id="c-resp" value={d.responsavel} onChange={muda('responsavel')} maxLength={80} autoComplete="name" />
        {estado === 'falhou' && <div className="aviso" style={{ marginTop: 14 }}>Não deu para enviar. Confira a internet e toque em Enviar de novo.</div>}
        <div className="botoes"><button className="botao" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Enviar cadastro'}</button></div>
      </form>
    </div>
  );
}
