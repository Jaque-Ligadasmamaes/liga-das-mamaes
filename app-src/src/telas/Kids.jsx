import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sb } from '../dados.js';
import { Vazio } from '../comuns.jsx';
import Portao from '../portao.jsx';
import { cartasMemoria, jogarMemoria, memoriaCompleta, conferirToque, embaralhar } from '../lib/jogos.js';

export default function Kids() {
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') || 'videos';
  const jogo = busca.get('jogo');
  return (
    <div className="tela kids">
      <h1>Cantinho Kids</h1>
      <p className="sub">Vídeos escolhidos pela Jaque e joguinhos para dar uma pausa aos pais. Sem anúncio e sem pedir nenhum dado da criança.</p>
      <div className="segmento" role="group" aria-label="Escolha">
        <button aria-pressed={aba === 'videos'} onClick={() => setBusca({})}>Vídeos</button>
        <button aria-pressed={aba === 'jogos'} onClick={() => setBusca({ aba: 'jogos' })}>Joguinhos</button>
      </div>
      <Portao modulo="kids">
        {aba === 'videos' ? <Videos /> : jogo ? <Jogo qual={jogo} sair={() => setBusca({ aba: 'jogos' })} /> : <ListaJogos abrir={(j) => setBusca({ aba: 'jogos', jogo: j })} />}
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

/* ---------- Joguinhos ---------- */
const JOGOS = [
  ['memoria', 'Jogo da memória', 'Ache os pares de bichinhos', '🐶', '#FDE3DF'],
  ['bolhas', 'Estoura bolhas', 'Toque nas bolhas antes que subam', '🫧', '#DCEFF5'],
  ['cores', 'Siga as cores', 'Repita a sequência de cores', '🌈', '#FCEBC4'],
];

function ListaJogos({ abrir }) {
  return (
    <div className="jogos">
      {JOGOS.map(([k, n, d, e, cor]) => (
        <button key={k} className="jogo-card" style={{ background: cor }} onClick={() => abrir(k)}>
          <span className="e" aria-hidden>{e}</span><b>{n}</b><span>{d}</span>
        </button>
      ))}
      <p className="peq">Funcionam sem internet. Dica: deixe o celular no modo avião para a criança não sair do jogo.</p>
    </div>
  );
}

function Jogo({ qual, sair }) {
  const J = { memoria: Memoria, bolhas: Bolhas, cores: Cores }[qual] || Memoria;
  return <div><button className="voltar" onClick={sair}>‹ Outros jogos</button><J /></div>;
}

let audio;
function bip(freq = 520, dur = 0.15) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(); const g = audio.createGain();
    o.frequency.value = freq; o.type = 'sine'; g.gain.setValueAtTime(0.15, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch {}
}

const BICHOS = ['🐶', '🐱', '🐰', '🦊', '🐼', '🐸', '🐵', '🦁', '🐷', '🐮'];
function Memoria() {
  const novo = () => ({ cartas: cartasMemoria(embaralhar(BICHOS).slice(0, 6)), viradas: [], achadas: [], jogadas: 0 });
  const [e, setE] = useState(novo);
  useEffect(() => {
    if (e.viradas.length === 2) { const t = setTimeout(() => setE((x) => ({ ...x, viradas: [] })), 900); return () => clearTimeout(t); }
  }, [e.viradas]);
  const tocar = (id) => { const n = jogarMemoria(e, id); if (n !== e) { bip(n.achadas.length > e.achadas.length ? 780 : 440); setE(n); } };
  if (memoriaCompleta(e)) return <Parabens texto={`Achou todos em ${e.jogadas} jogadas!`} denovo={() => setE(novo())} />;
  return (
    <div className="memoria">
      {e.cartas.map((c) => {
        const aberta = e.viradas.includes(c.id) || e.achadas.includes(c.id);
        return <button key={c.id} className={'carta' + (aberta ? ' aberta' : '') + (e.achadas.includes(c.id) ? ' achada' : '')} onClick={() => tocar(c.id)} aria-label={aberta ? c.f : 'carta virada'}>{aberta ? c.f : ''}</button>;
      })}
    </div>
  );
}

const FIGURAS_BOLHA = ['⭐', '🍓', '🐠', '🌸', '🎈', '🍎', '🦋', '🐞'];
function Bolhas() {
  const [bolhas, setBolhas] = useState([]);
  const [pontos, setPontos] = useState(0);
  useEffect(() => {
    let id = 0;
    const t = setInterval(() => {
      id += 1;
      const b = { id, x: 8 + Math.random() * 74, f: FIGURAS_BOLHA[id % FIGURAS_BOLHA.length], dur: 5 + Math.random() * 3 };
      setBolhas((l) => [...l.slice(-14), b]);
    }, 900);
    return () => clearInterval(t);
  }, []);
  const estourar = (id) => { bip(600 + Math.random() * 400, 0.1); setPontos((p) => p + 1); setBolhas((l) => l.filter((b) => b.id !== id)); };
  return (
    <div>
      <div className="placar">🫧 {pontos}</div>
      <div className="aquario">
        {bolhas.map((b) => <button key={b.id} className="bolha" style={{ left: b.x + '%', animationDuration: b.dur + 's' }} onPointerDown={() => estourar(b.id)} onAnimationEnd={() => setBolhas((l) => l.filter((x) => x.id !== b.id))} aria-label="bolha">{b.f}</button>)}
      </div>
    </div>
  );
}

const CORES = [['#E8746A', 330], ['#F2B84B', 392], ['#4FA3C7', 440], ['#7BC47F', 523]];
function Cores() {
  const [seq, setSeq] = useState([]);
  const [toques, setToques] = useState([]);
  const [acesa, setAcesa] = useState(-1);
  const [fase, setFase] = useState('inicio');
  const mostrar = async (s) => {
    setFase('mostrando');
    for (const c of s) { await new Promise((r) => setTimeout(r, 350)); setAcesa(c); bip(CORES[c][1], 0.35); await new Promise((r) => setTimeout(r, 450)); setAcesa(-1); }
    setFase('vez'); setToques([]);
  };
  const comecar = () => { const s = [Math.floor(Math.random() * 4)]; setSeq(s); mostrar(s); };
  const tocar = (i) => {
    if (fase !== 'vez') return;
    bip(CORES[i][1], 0.25); setAcesa(i); setTimeout(() => setAcesa(-1), 200);
    const t = [...toques, i]; setToques(t);
    const r = conferirToque(seq, t);
    if (r === 'errou') setFase('errou');
    if (r === 'completou') { const s = [...seq, Math.floor(Math.random() * 4)]; setSeq(s); setTimeout(() => mostrar(s), 600); }
  };
  return (
    <div>
      <div className="placar">{fase === 'inicio' ? 'Pronto?' : fase === 'errou' ? `Você chegou a ${seq.length - 1} 🌟` : fase === 'vez' ? 'Sua vez!' : 'Olhe as cores…'}</div>
      <div className="pads">{CORES.map(([c], i) => <button key={i} className={'pad' + (acesa === i ? ' acesa' : '')} style={{ background: c }} onPointerDown={() => tocar(i)} aria-label={`cor ${i + 1}`} />)}</div>
      {(fase === 'inicio' || fase === 'errou') && <div className="botoes"><button className="botao" onClick={comecar}>{fase === 'errou' ? 'Jogar de novo' : 'Começar'}</button></div>}
    </div>
  );
}

function Parabens({ texto, denovo }) {
  useEffect(() => { [523, 659, 784].forEach((f, i) => setTimeout(() => bip(f, 0.2), i * 160)); }, []);
  return <div className="ok"><div className="e">🎉</div><h1>Parabéns!</h1><p className="sub">{texto}</p><div className="botoes"><button className="botao" onClick={denovo}>Jogar de novo</button></div></div>;
}
