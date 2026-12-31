import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sb } from '../dados.js';
import { Vazio } from '../comuns.jsx';
import Portao from '../portao.jsx';
import { ListaJogos, Palco } from '../jogos.jsx';

export default function Kids() {
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') || 'videos';
  const jogo = busca.get('jogo');
  return (
    <div className="tela kids">
      <h1>Cantinho Kids</h1>
      <p className="sub">Vídeos escolhidos pela Jaque e joguinhos. A Liga não pede nenhum dado da criança.</p>
      <div className="segmento" role="group" aria-label="Escolha">
        <button aria-pressed={aba === 'videos'} onClick={() => setBusca({})}>Vídeos</button>
        <button aria-pressed={aba === 'jogos'} onClick={() => setBusca({ aba: 'jogos' })}>Joguinhos</button>
      </div>
      <Portao modulo="kids">
        {aba === 'videos' ? <Videos /> : jogo ? <Palco qual={jogo} sair={() => setBusca({ aba: 'jogos' })} /> : <ListaJogos abrir={(j) => setBusca({ aba: 'jogos', jogo: j })} />}
      </Portao>
    </div>
  );
}

/* ---------- Vídeos ---------- */
function Videos() {
  const [lista, setLista] = useState(null);
  const [faixa, setFaixa] = useState('');
  const [tocando, setTocando] = useState(null);
  useEffect(() => { sb.from('videos_kids').select('id,titulo,youtube_id,faixa').eq('ativo', true).order('ordem').then(({ data }) => setLista(data || []), () => setLista([])); }, []);
  if (lista === null) return <p className="sub">Carregando…</p>;
  if (!lista.length) return <Vazio emoji="🎬" titulo="A Jaque está escolhendo os vídeos">Logo aparecem aqui desenhos e músicas selecionados.</Vazio>;
  const itens = lista.filter((v) => !faixa || v.faixa === faixa || v.faixa === 'todas');
  if (tocando) return <Player video={tocando} lista={itens} trocar={setTocando} fechar={() => setTocando(null)} />;
  return (
    <>
      <div className="chips" role="group" aria-label="Idade">
        {[['', 'Todas as idades'], ['0-2', '0 a 2 anos'], ['3-6', '3 a 6 anos']].map(([k, n]) => <button key={k} className="chip" aria-pressed={faixa === k} onClick={() => setFaixa(k)}>{n}</button>)}
      </div>
      <div className="grade-videos">
        {itens.map((v) => (
          <button key={v.id} className="video" onClick={() => setTocando(v)}>
            <img src={`https://i.ytimg.com/vi/${v.youtube_id}/mqdefault.jpg`} alt="" loading="lazy" />
            <span>{v.titulo}</span>
          </button>
        ))}
      </div>
      <p className="peq" style={{ marginTop: 14 }}>Os vídeos tocam pelo YouTube e podem ter propaganda. A Sociedade Brasileira de Pediatria recomenda evitar telas antes dos 2 anos e, dos 2 aos 5, até 1 hora por dia com um adulto por perto.</p>
    </>
  );
}

function Player({ video, lista, trocar, fechar }) {
  const ref = useRef(null);
  const [acabou, setAcabou] = useState(false);
  useEffect(() => {
    setAcabou(false);
    // O YouTube avisa pelo postMessage quando o vídeo termina; aí cobrimos as sugestões de fora da lista.
    const ouvir = (e) => {
      if (!/youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) return;
      try { const d = JSON.parse(e.data); if (d?.info?.playerState === 0) setAcabou(true); } catch {}
    };
    window.addEventListener('message', ouvir);
    return () => window.removeEventListener('message', ouvir);
  }, [video.id]);
  const avisar = () => ref.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'liga' }), '*');
  const outros = lista.filter((v) => v.id !== video.id).slice(0, 6);
  const src = `https://www.youtube-nocookie.com/embed/${video.youtube_id}?rel=0&modestbranding=1&playsinline=1&enablejsapi=1&iv_load_policy=3&origin=${encodeURIComponent(window.location.origin)}`;
  return (
    <div>
      <div className="player">
        <iframe ref={ref} src={src} title={video.titulo} onLoad={avisar} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        {acabou && (
          <div className="fim">
            <b>Acabou! Escolha outro:</b>
            <div className="mini">{outros.slice(0, 4).map((v) => <button key={v.id} onClick={() => trocar(v)}><img src={`https://i.ytimg.com/vi/${v.youtube_id}/mqdefault.jpg`} alt={v.titulo} /></button>)}</div>
          </div>
        )}
      </div>
      <h3 style={{ margin: '12px 0' }}>{video.titulo}</h3>
      <div className="botoes"><button className="botao linha-b" onClick={fechar}>Ver todos os vídeos</button></div>
      {outros.length > 0 && <><h2>Próximos</h2><div className="grade-videos">{outros.map((v) => <button key={v.id} className="video" onClick={() => trocar(v)}><img src={`https://i.ytimg.com/vi/${v.youtube_id}/mqdefault.jpg`} alt="" loading="lazy" /><span>{v.titulo}</span></button>)}</div></>}
    </div>
  );
}
