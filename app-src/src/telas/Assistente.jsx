import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { sb, listarNegocios, listarLugares, listarAchadinhos, listarEventos } from '../dados.js';
import { useSessao } from '../sessao.jsx';
import { responder } from '../lib/assistente.js';
import { LinhaNegocio, CartaoLugar } from '../comuns.jsx';
import { CartaoOferta } from './Achadinhos.jsx';
import { Voltar } from './Catalogo.jsx';
import Figura from '../figura.jsx';

const BOTOES = ['Indicação de pediatra', 'Lugar para ir hoje', 'Quem faz bolo?', 'Ideia de lanche', 'Próximos encontros', 'Cupom de desconto'];

// Só na memória: sobrevive ao abrir um perfil e voltar, some ao fechar o app.
let memoria = [];

export default function Assistente() {
  const s = useSessao();
  const navegar = useNavigate();
  const [busca, setBusca] = useSearchParams();
  const [dados, setDados] = useState(null);
  const [conversa, setConversa] = useState(memoria);
  const [texto, setTexto] = useState('');
  const fim = useRef(null);
  const verPerguntas = !s.carregando && s.pode('perguntas');

  useEffect(() => {
    if (s.carregando) return undefined;
    let vivo = true;
    Promise.all([listarNegocios(), listarLugares(), listarAchadinhos(), listarEventos(),
      verPerguntas ? sb.rpc('listar_perguntas').then((r) => r.data || [], () => []) : []])
      .then(([n, l, a, e, p]) => vivo && setDados({ negocios: n.itens, lugares: l.itens, achadinhos: a.itens, eventos: e.itens, perguntas: p, offline: n.offline }));
    return () => { vivo = false; };
  }, [s.carregando, verPerguntas]);

  const enviar = useCallback((t) => {
    const limpo = t.trim().slice(0, 300);
    if (!limpo || !dados) return;
    setConversa((c) => [...c, { id: c.length, pedido: limpo, r: responder(limpo, dados) }]);
    setTexto('');
  }, [dados]);

  // Veio da tela inicial com um pedido pronto.
  useEffect(() => {
    const q = busca.get('q');
    if (q && dados) { enviar(q); setBusca({}, { replace: true }); }
  }, [busca, dados, enviar, setBusca]);
  useEffect(() => { memoria = conversa; }, [conversa]);
  useEffect(() => { if (conversa.length) fim.current?.scrollIntoView({ block: 'start' }); }, [conversa.length]);

  return (
    <div className="tela conversa">
      <Voltar para="/" />
      <div className="quem"><Figura tamanho={64} /><div><h1>Assistente da Liga</h1><p className="peq">Assistente virtual. Procura nas indicações das mães.</p></div></div>
      <div className="fala">Oi! Me conta o que você precisa ou toque em um dos botões.</div>
      <div className="falas" aria-live="polite">
        {conversa.map((m, i) => (
          <div key={m.id} ref={i === conversa.length - 1 ? fim : null} className="troca">
            <div className="fala minha">{m.pedido}</div>
            <Resposta r={m.r} navegar={navegar} />
          </div>
        ))}
      </div>
      {!dados && <p className="sub" role="status">Só um instante, estou abrindo as indicações…</p>}
      {dados?.offline && <p className="peq">Sem internet agora. Respondo com o que ficou salvo no celular.</p>}
      <div className="chips" role="group" aria-label="Pedidos prontos">{BOTOES.map((b) => <button key={b} className="chip" disabled={!dados} onClick={() => enviar(b)}>{b}</button>)}</div>
      <p className="peq">A Liga não guarda esta conversa. Não escreva dados pessoais ou de saúde do seu filho.</p>
      <form className="escrever" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} enterKeyHint="send" placeholder="Escreva aqui" aria-label="O que você precisa" />
        <button className="botao" disabled={!dados || !texto.trim()}>Enviar</button>
      </form>
    </div>
  );
}

function Resposta({ r, navegar }) {
  return (
    <div className="resposta-liga">
      <div className="fala">{r.fala}</div>
      {r.negocios.length > 0 && <div className="lista">{r.negocios.map((n) => <LinhaNegocio key={n.id} n={n} onClick={() => navegar('/maes/' + n.id)} />)}</div>}
      {r.lugares.length > 0 && <div className="carrossel">{r.lugares.map((l) => <CartaoLugar key={l.id} l={l} onClick={() => navegar('/lugares/' + l.id)} />)}</div>}
      {r.ofertas.length > 0 && <div className="carrossel">{r.ofertas.map((o) => <CartaoOferta key={o.id} o={o} />)}</div>}
      {r.eventos.map((e) => <div key={e.id} className="bloco"><h3>{e.titulo}</h3><p className="peq">{[e.data && new Date(e.data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }), e.hora, e.local].filter(Boolean).join(', ') || 'Data a confirmar'}</p></div>)}
      {r.perguntas.map((p) => <Link key={p.id} className="bloco conversa-mae" to="/perguntas"><h3>{p.texto}</h3><p className="peq">{p.respostas?.length || 0} respostas nas Perguntas da Liga</p></Link>)}
      {r.acoes.length > 0 && <div className="acoes">{r.acoes.map((a) => (a.tel ? <a key={a.rotulo} className="botao" href={'tel:' + a.tel}>{a.rotulo}</a> : <Link key={a.rotulo} className="botao linha-b" to={a.para}>{a.rotulo}</Link>))}</div>}
    </div>
  );
}
