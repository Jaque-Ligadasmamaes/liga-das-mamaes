import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sb } from '../dados.js';
import { Vazio } from '../comuns.jsx';
import Portao from '../portao.jsx';
import { Voltar } from './Catalogo.jsx';
import { buscarFlex } from '../lib/texto.js';
import { haQuanto } from '../lib/tempo.js';

export const TEMAS = [['geral', 'Geral', '💬'], ['saude', 'Saúde', '🩺'], ['escola', 'Escola', '🎒'], ['maternidade', 'Maternidade', '🤱'], ['rotina', 'Rotina e sono', '🌙'], ['servicos', 'Indicações', '🤝']];
const tema = (t) => TEMAS.find(([k]) => k === t) || TEMAS[0];

export default function Perguntas() {
  return (
    <div className="tela">
      <Voltar para="/" />
      <h1>Perguntas da Liga</h1>
      <p className="sub">Pergunte com seu nome ou anônima. Quem já passou por isso responde.</p>
      <Portao modulo="perguntas"><Mural /></Portao>
    </div>
  );
}

function Mural() {
  const [lista, setLista] = useState(null);
  const [filtro, setFiltro] = useState('');
  const [termo, setTermo] = useState('');
  const [params, setParams] = useSearchParams();
  const pronta = params.get('nova') || '';
  const [nova, setNova] = useState(!!pronta);
  const [aberta, setAberta] = useState(null);
  const carregar = useCallback(async () => { const { data } = await sb.rpc('listar_perguntas'); setLista(data || []); }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const itens = useMemo(() => buscarFlex((lista || []).filter((p) => !filtro || p.tema === filtro), termo, ['texto']), [lista, filtro, termo]);
  if (nova) return <NovaPergunta inicial={pronta} aoTerminar={() => { setNova(false); setParams({}, { replace: true }); carregar(); }} />;
  return (
    <div>
      <button className="botao" style={{ width: '100%', marginTop: 12 }} onClick={() => setNova(true)}>Fazer uma pergunta</button>
      <label className="busca" style={{ background: '#fff', boxShadow: 'var(--sombra)', margin: '14px 0 10px' }}>
        <input type="search" placeholder="Procurar nas perguntas" value={termo} onChange={(e) => setTermo(e.target.value)} aria-label="Procurar nas perguntas" />
      </label>
      <div className="chips" role="group" aria-label="Temas">
        <button className="chip" aria-pressed={!filtro} onClick={() => setFiltro('')}>Todas</button>
        {TEMAS.map(([k, n, e]) => <button key={k} className="chip" aria-pressed={filtro === k} onClick={() => setFiltro(filtro === k ? '' : k)}>{e} {n}</button>)}
      </div>
      <div style={{ marginTop: 12 }}>
        {lista === null ? <p className="sub">Carregando…</p> : itens.length === 0 ? (
          <Vazio emoji="💬" titulo="Nenhuma pergunta por aqui">Faça a primeira. Dá para perguntar sem mostrar seu nome.</Vazio>
        ) : itens.map((p) => <Pergunta key={p.id} p={p} aberta={aberta === p.id} abrir={() => setAberta(aberta === p.id ? null : p.id)} recarregar={carregar} />)}
      </div>
      <p className="peq" style={{ marginTop: 14 }}>Aqui é troca de experiência entre mães. Para saúde, sempre confirme com um profissional.</p>
    </div>
  );
}

function Pergunta({ p, aberta, abrir, recarregar }) {
  const [texto, setTexto] = useState('');
  const [anonima, setAnonima] = useState(false);
  const [enviando, setEnviando] = useState(false);
  async function responder(e) {
    e.preventDefault();
    if (texto.trim().length < 2) return;
    setEnviando(true);
    await sb.from('respostas').insert({ pergunta_id: p.id, texto: texto.trim(), anonima });
    setEnviando(false); setTexto(''); recarregar();
  }
  async function denunciar(tipo, id) {
    if (!window.confirm('Denunciar para a Jaque? Com 2 denúncias o texto some até ela revisar.')) return;
    await sb.from('denuncias').insert({ alvo_tipo: tipo, alvo_id: id });
    window.alert('Obrigada. A Jaque vai olhar.');
    recarregar();
  }
  return (
    <div className="bloco pergunta">
      <button className="abre" onClick={abrir} aria-expanded={aberta}>
        <span className="tema">{tema(p.tema)[2]} {tema(p.tema)[1]}</span>
        <h3>{p.texto}</h3>
        <span className="peq">{p.autora || 'Anônima'} · {haQuanto(p.criado_em)} · {p.respostas.length} {p.respostas.length === 1 ? 'resposta' : 'respostas'}</span>
      </button>
      {aberta && (
        <div className="respostas">
          {p.respostas.map((r) => (
            <div key={r.id} className="resposta">
              <p>{r.texto}</p>
              <span className="peq">{r.autora || 'Anônima'}{!r.minha && <> · <button className="link" onClick={() => denunciar('resposta', r.id)}>denunciar</button></>}</span>
            </div>
          ))}
          <form onSubmit={responder}>
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={800} placeholder="Conte sua experiência" aria-label="Sua resposta" />
            <label className="check"><input type="checkbox" checked={anonima} onChange={(e) => setAnonima(e.target.checked)} /> Responder sem mostrar meu nome</label>
            <div className="botoes" style={{ margin: '10px 0 0' }}><button className="botao" disabled={enviando || texto.trim().length < 2}>Responder</button></div>
          </form>
          {!p.minha && <button className="link peq" style={{ marginTop: 10 }} onClick={() => denunciar('pergunta', p.id)}>Denunciar esta pergunta</button>}
        </div>
      )}
    </div>
  );
}

function NovaPergunta({ inicial = '', aoTerminar }) {
  const [d, setD] = useState({ texto: inicial.slice(0, 600), tema: 'geral', anonima: false });
  const [erro, setErro] = useState('');
  async function enviar(e) {
    e.preventDefault();
    if (d.texto.trim().length < 10) return setErro('Escreva um pouco mais para as mães entenderem (mínimo 10 letras).');
    const { error } = await sb.from('perguntas').insert({ texto: d.texto.trim(), tema: d.tema, anonima: d.anonima });
    if (error) return setErro('Não deu para enviar. Tente de novo.');
    aoTerminar();
  }
  return (
    <form onSubmit={enviar}>
      <h2>Fazer uma pergunta</h2>
      <label htmlFor="p-t">Sua pergunta</label>
      <textarea id="p-t" value={d.texto} onChange={(e) => setD({ ...d, texto: e.target.value })} maxLength={600} placeholder="Ex.: Meu filho de 2 anos não quer dormir sozinho. O que funcionou com vocês?" />
      <label htmlFor="p-tema">Tema</label>
      <select id="p-tema" value={d.tema} onChange={(e) => setD({ ...d, tema: e.target.value })}>{TEMAS.map(([k, n, e]) => <option key={k} value={k}>{e} {n}</option>)}</select>
      <label className="check" style={{ marginTop: 14 }}><input type="checkbox" checked={d.anonima} onChange={(e) => setD({ ...d, anonima: e.target.checked })} /> Perguntar sem mostrar meu nome</label>
      <p className="peq">Anônima: nenhuma mãe vê quem perguntou. A Jaque só consulta se houver denúncia de abuso.</p>
      {erro && <div className="erro">{erro}</div>}
      <div className="botoes"><button className="botao">Publicar pergunta</button><button type="button" className="botao linha-b" onClick={aoTerminar}>Voltar</button></div>
    </form>
  );
}
