import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { listarLugares, sugerirLugar, registrarClique, TIPOS_LUGAR, COMODIDADES, CIDADES } from '../dados.js';
import { waLink, instaUrl } from '../lib/texto.js';
import { useLista, CartaoLugar, Vazio, AvisoOffline, tipoLugar, comodidade } from '../comuns.jsx';
import { Voltar } from './Catalogo.jsx';

export function Lugares() {
  const lug = useLista(listarLugares);
  const [tipo, setTipo] = useState('');
  const [tem, setTem] = useState([]);
  const navegar = useNavigate();
  const itens = useMemo(() => lug.itens.filter((l) => (!tipo || l.tipo === tipo) && tem.every((c) => (l.comodidades || []).includes(c))), [lug.itens, tipo, tem]);
  const alterna = (c) => setTem(tem.includes(c) ? tem.filter((x) => x !== c) : [...tem, c]);
  return (
    <div className="tela">
      <h1>Lugares kids</h1>
      <p className="sub">Onde as mães da Liga levam as crianças, com o que cada lugar tem.</p>
      <AvisoOffline ativo={lug.offline} />
      <div className="chips" role="group" aria-label="Tipo de lugar" style={{ marginTop: 12 }}>
        <button className="chip" aria-pressed={!tipo} onClick={() => setTipo('')}>Todos</button>
        {TIPOS_LUGAR.map(([k, n, e]) => <button key={k} className="chip" aria-pressed={tipo === k} onClick={() => setTipo(tipo === k ? '' : k)}>{e} {n}</button>)}
      </div>
      <div className="chips" role="group" aria-label="Precisa ter" style={{ marginTop: 6 }}>
        {COMODIDADES.map(([k, n, e]) => <button key={k} className="chip" aria-pressed={tem.includes(k)} onClick={() => alterna(k)}>{e} {n}</button>)}
      </div>
      <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
        {lug.carregando ? <p className="sub">Carregando…</p>
          : itens.length ? itens.map((l) => <CartaoLugar key={l.id} l={l} onClick={() => navegar('/lugares/' + l.id)} />)
          : <Vazio emoji="🌳" titulo={lug.itens.length ? 'Nenhum lugar com tudo isso' : 'O guia está começando'}>{lug.itens.length ? 'Tire algum filtro para ver mais opções.' : 'Indique o primeiro lugar que você gosta de ir com as crianças.'}</Vazio>}
      </div>
      <div className="botoes"><Link className="botao" to="/lugares/sugerir">Indicar um lugar</Link></div>
      <style>{'.tela .lugar{width:auto}'}</style>
    </div>
  );
}

export function Lugar() {
  const { id } = useParams();
  const lug = useLista(listarLugares);
  const l = lug.itens.find((x) => x.id === id);
  if (lug.carregando) return <div className="tela"><Voltar para="/lugares" /><p className="sub">Carregando…</p></div>;
  if (!l) return <div className="tela"><Voltar para="/lugares" /><Vazio emoji="🤔" titulo="Não achei esse lugar">Ele pode ter saído do guia.</Vazio></div>;
  const mapa = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([l.nome, l.endereco, l.cidade].filter(Boolean).join(', '))}`;
  return (
    <div className="tela">
      <Voltar para="/lugares" />
      <div className="perfil-topo">
        <div className="avatar">{tipoLugar(l.tipo)[2]}</div>
        <div><h1>{l.nome}</h1><p className="sub" style={{ margin: '4px 0 0' }}>{[tipoLugar(l.tipo)[1].replace(/s$/, ''), l.cidade].filter(Boolean).join(', ')}</p></div>
      </div>
      {l.descricao && <p style={{ fontSize: 16 }}>{l.descricao}</p>}
      {(l.comodidades || []).length > 0 && <div className="bloco"><h3>Tem por lá</h3><div className="icones" style={{ marginTop: 10 }}>{l.comodidades.map((c) => comodidade(c) && <span key={c}>{comodidade(c)[2]} {comodidade(c)[1]}</span>)}</div></div>}
      <div className="botoes">
        <a className="botao" href={mapa} target="_blank" rel="noopener" onClick={() => registrarClique('lugar_mapa', l.id)}>Como chegar</a>
        {waLink(l.whatsapp) && <a className="botao zap" href={waLink(l.whatsapp)} target="_blank" rel="noopener" onClick={() => registrarClique('lugar_whats', l.id)}>WhatsApp</a>}
        {l.instagram && <a className="botao linha-b" href={instaUrl(l.instagram)} target="_blank" rel="noopener">Instagram</a>}
      </div>
      {l.endereco && <p className="peq">{l.endereco}</p>}
    </div>
  );
}

export function SugerirLugar() {
  const [d, setD] = useState({ nome: '', tipo: 'restaurante', cidade: 'Atibaia', endereco: '', descricao: '', comodidades: [], instagram: '', sugerido_por: '' });
  const [estado, setEstado] = useState('');
  const [erro, setErro] = useState('');
  const muda = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const alterna = (c) => setD({ ...d, comodidades: d.comodidades.includes(c) ? d.comodidades.filter((x) => x !== c) : [...d.comodidades, c] });
  async function enviar(e) {
    e.preventDefault();
    if (d.nome.trim().length < 2) return setErro('Escreva o nome do lugar.');
    setErro(''); setEstado('enviando');
    try { await sugerirLugar(d); setEstado('ok'); } catch { setEstado('falhou'); }
  }
  if (estado === 'ok') return (
    <div className="tela"><div className="ok"><div className="e">🌳</div><h1>Obrigada!</h1>
      <p className="sub">A Jaque confere e coloca no guia. Outra mãe vai agradecer.</p>
      <div className="botoes"><Link className="botao" to="/lugares">Ver os lugares</Link></div></div></div>
  );
  return (
    <div className="tela">
      <Voltar para="/lugares" />
      <h1>Indicar um lugar</h1>
      <p className="sub">Restaurante, parque ou espaço bom para ir com criança.</p>
      <form onSubmit={enviar} noValidate>
        <label htmlFor="l-nome">Nome do lugar</label>
        <input id="l-nome" value={d.nome} onChange={muda('nome')} maxLength={120} />
        {erro && <div className="erro">{erro}</div>}
        <label htmlFor="l-tipo">Tipo</label>
        <select id="l-tipo" value={d.tipo} onChange={muda('tipo')}>{TIPOS_LUGAR.map(([k, n, e]) => <option key={k} value={k}>{e} {n.replace(/s$/, '')}</option>)}</select>
        <label>O que tem lá</label>
        <div className="marcar">{COMODIDADES.map(([k, n, e]) => <button type="button" key={k} className="chip" aria-pressed={d.comodidades.includes(k)} onClick={() => alterna(k)}>{e} {n}</button>)}</div>
        <label htmlFor="l-desc">Por que você indica</label>
        <textarea id="l-desc" value={d.descricao} onChange={muda('descricao')} maxLength={600} placeholder="Ex.: tem monitora no fim de semana e o espaço é coberto." />
        <label htmlFor="l-cid">Cidade</label>
        <select id="l-cid" value={d.cidade} onChange={muda('cidade')}>{CIDADES.map((c) => <option key={c}>{c}</option>)}</select>
        <label htmlFor="l-end">Endereço ou bairro</label>
        <input id="l-end" value={d.endereco} onChange={muda('endereco')} maxLength={200} />
        <label htmlFor="l-ig">Instagram do lugar</label>
        <input id="l-ig" value={d.instagram} onChange={muda('instagram')} maxLength={80} autoCapitalize="none" placeholder="@lugar" />
        <label htmlFor="l-quem">Seu nome</label>
        <input id="l-quem" value={d.sugerido_por} onChange={muda('sugerido_por')} maxLength={80} autoComplete="name" />
        {estado === 'falhou' && <div className="aviso" style={{ marginTop: 14 }}>Não deu para enviar. Confira a internet e toque em Enviar de novo.</div>}
        <div className="botoes"><button className="botao" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Enviar indicação'}</button></div>
      </form>
    </div>
  );
}
