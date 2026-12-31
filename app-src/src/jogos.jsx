import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { jogosDaFaixa, textoIdade, cartasMemoria, jogarMemoria, memoriaCompleta, conferirToque, embaralhar, rodadaEscolha, rodadaContar } from './lib/jogos.js';

/* Joguinhos do Cantinho Kids. Não pedem nem enviam nada da criança. */
// idades: [de, até]. `src` = página própria em public/jogos (abre numa moldura); `J` = joguinho feito aqui.
export const JOGOS = [
  { id: 'kart', nome: 'Corrida de kart', dica: 'Quatro pistas e surpresas no caminho', tipo: 'corrida', idades: [4, 12], src: 'corridas/index.html?jogo=kart', novo: true },
  { id: 'blocos', nome: 'Derruba tudo!', dica: 'Carrinho contra torres de blocos', tipo: 'corrida', idades: [4, 12], src: 'corridas/index.html?jogo=blocos', novo: true },
  { id: 'morros', nome: 'Turma nos morros', dica: 'Acelere sem capotar', tipo: 'corrida', idades: [5, 12], src: 'morros.html', novo: true },
  { id: 'penaltis', nome: 'Pênaltis', dica: 'Faça o gol no urso Beto', tipo: 'esporte', idades: [4, 12], src: 'penaltis.html', novo: true },
  { id: 'basquete', nome: 'Basquete do Leo', dica: 'Mire e arremesse', tipo: 'esporte', idades: [4, 12], src: 'basquete.html', novo: true },
  { id: 'estrelinhas', nome: 'Estrelinhas', dica: 'Tocou, virou festa', tipo: 'tocar', idades: [2, 3], src: 'estrelinhas.html', novo: true },
  { id: 'bolhas', nome: 'Estoura bolhas', dica: 'Toque antes que subam', e: '🫧', cor: '#DCEFF5', tipo: 'tocar', idades: [2, 5], J: Bolhas },
  { id: 'cade', nome: 'Cadê o bicho?', dica: 'Ouça e ache o bichinho', e: '🐮', cor: '#E4F4E5', tipo: 'tocar', idades: [2, 4], J: Cade },
  { id: 'pintar', nome: 'Pintar', dica: 'Desenhe com o dedo', e: '🎨', cor: '#FDE3DF', tipo: 'criar', idades: [2, 12], J: Pintar },
  { id: 'musica', nome: 'Musiquinha', dica: 'Toque o xilofone', e: '🎵', cor: '#FCEBC4', tipo: 'criar', idades: [2, 8], J: Musica },
  { id: 'sombra', nome: 'De quem é a sombra?', dica: 'Descubra pela forma', e: '🦕', cor: '#E4F4E5', tipo: 'pensar', idades: [4, 7], J: Sombra },
  { id: 'contar', nome: 'Quantos são?', dica: 'Conte de 1 a 10', e: '🍓', cor: '#FDE3DF', tipo: 'pensar', idades: [4, 7], J: Contar },
  { id: 'memoria', nome: 'Jogo da memória', dica: 'Ache os pares', e: '🐶', cor: '#FCEBC4', tipo: 'pensar', idades: [4, 12], J: Memoria },
  { id: 'cores', nome: 'Siga as cores', dica: 'Repita a sequência', e: '🌈', cor: '#DCEFF5', tipo: 'pensar', idades: [5, 12], J: Cores },
];
const TIPOS = [['corrida', 'Corrida'], ['esporte', 'Esporte'], ['tocar', 'Toque e descubra'], ['criar', 'Criar e tocar música'], ['pensar', 'Pensar']];
const FAIXAS = [['', 'Todos'], ['2-3', '2 e 3 anos'], ['4-6', '4 a 6 anos'], ['7-12', '7 anos ou mais']];
const RAIZ = import.meta.env.BASE_URL + 'jogos/';
let faixaEscolhida = '';

export function ListaJogos({ abrir }) {
  const [faixa, setFaixa] = useState(faixaEscolhida);
  const escolher = (f) => { faixaEscolhida = f; setFaixa(f); };
  const lista = jogosDaFaixa(JOGOS, faixa);
  return (
    <div>
      <div className="chips" role="group" aria-label="Idade da criança">
        {FAIXAS.map(([k, n]) => <button key={k} className="chip" aria-pressed={faixa === k} onClick={() => escolher(k)}>{n}</button>)}
      </div>
      {TIPOS.filter(([t]) => lista.some((j) => j.tipo === t)).map(([t, titulo]) => (
        <section key={t}>
          <h2>{titulo}</h2>
          <div className="jogos">
            {lista.filter((j) => j.tipo === t).map((j) => (
              <button key={j.id} className={'jogo-card' + (j.src ? ' capa' : '')} style={{ background: j.cor }} onClick={() => abrir(j.id)}>
                {j.src ? <span className="foto"><img src={`${RAIZ}capas/${j.id}.webp`} alt="" loading="lazy" width="480" height="320" />{j.novo && <i>Novo</i>}</span> : <span className="e" aria-hidden>{j.e}</span>}
                <b>{j.nome}</b><span>{j.dica}</span><small>{textoIdade(j.idades)}</small>
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="peq" style={{ marginTop: 14 }}>Sem anúncio e sem pedir dados. Os jogos com foto precisam de internet na primeira vez. O jogo ocupa a tela toda, e para sair é preciso segurar o botão.</p>
    </div>
  );
}

// Tela cheia por cima das abas, para a criança não sair sem querer.
export function Palco({ qual, sair }) {
  const jogo = JOGOS.find((j) => j.id === qual) || JOGOS[0];
  useEffect(() => {
    document.body.classList.add('jogando');
    return () => { document.body.classList.remove('jogando'); window.speechSynthesis?.cancel(); };
  }, []);
  return createPortal(
    <div className={'palco' + (jogo.src ? ' moldura' : '')} role="dialog" aria-modal="true" aria-label={jogo.nome}>
      <div className="palco-topo"><Sair sair={sair} /><b>{jogo.nome}</b></div>
      {jogo.src ? <Moldura jogo={jogo} /> : <div className="palco-jogo"><jogo.J /></div>}
    </div>, document.body);
}

function Moldura({ jogo }) {
  const [pronto, setPronto] = useState(false);
  return (
    <div className="palco-moldura">
      {!pronto && <p>{navigator.onLine ? 'Abrindo o jogo…' : 'Sem internet. Este jogo abre sem internet só depois da primeira vez.'}</p>}
      <iframe src={RAIZ + jogo.src} title={jogo.nome} allow="autoplay" onLoad={() => setPronto(true)} />
    </div>
  );
}

function Sair({ sair }) {
  const [segurando, setSegurando] = useState(false);
  const t = useRef(0);
  const soltar = () => { clearTimeout(t.current); setSegurando(false); };
  const segurar = () => { setSegurando(true); clearTimeout(t.current); t.current = setTimeout(sair, 900); };
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <button className={'sair-jogo' + (segurando ? ' segurando' : '')} onPointerDown={segurar} onPointerUp={soltar} onPointerLeave={soltar} onPointerCancel={soltar}
      onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (e.detail === 0) sair(); }}><span>Segure para sair</span></button>
  );
}

/* ---------- Som, voz e acerto ---------- */
let audio;
function bip(freq = 520, dur = 0.15, tipo = 'sine') {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const o = audio.createOscillator(); const g = audio.createGain();
    o.frequency.value = freq; o.type = tipo; g.gain.setValueAtTime(0.18, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch {}
}
const acorde = () => [523, 659, 784].forEach((f, i) => setTimeout(() => bip(f, 0.2), i * 110));
function falar(texto) {
  try {
    const f = new SpeechSynthesisUtterance(texto); f.lang = 'pt-BR'; f.rate = 0.9;
    const v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-') === 'pt-BR'); if (v) f.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(f);
  } catch {}
}

function Parabens({ texto, denovo }) {
  useEffect(() => { acorde(); falar('Parabéns!'); }, []);
  return <div className="ok"><div className="e">🎉</div><h1>Parabéns!</h1><p className="sub">{texto}</p><div className="botoes"><button className="botao" onClick={denovo}>Jogar de novo</button></div></div>;
}

const TOTAL = 8;
const Estrelas = ({ n }) => <div className="estrelas" role="img" aria-label={`${n} de ${TOTAL}`}>{Array.from({ length: TOTAL }, (_, i) => <span key={i} className={i < n ? 'cheia' : ''}>★</span>)}</div>;

// Rodadas de "toque no certo": errou só balança, sem perder nada.
function useRodadas(nova) {
  const [s, setS] = useState(() => ({ n: 0, r: nova(0) }));
  const [certo, setCerto] = useState(false);
  const [errada, setErrada] = useState(null);
  const t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const responder = (op, acertou, fala) => {
    if (certo) return;
    if (!acertou) { bip(220, 0.2); setErrada(null); requestAnimationFrame(() => setErrada(op)); return; }
    setCerto(true); setErrada(null); acorde(); if (fala) falar(fala);
    t.current = setTimeout(() => { setCerto(false); setS((x) => ({ n: x.n + 1, r: x.n + 1 < TOTAL ? nova(x.n + 1, x.r) : x.r })); }, 1300);
  };
  return { ...s, certo, errada, responder, acabou: s.n >= TOTAL, denovo: () => setS({ n: 0, r: nova(0) }) };
}

/* ---------- Pintar ---------- */
const TINTAS = [['#E8746A', 'coral'], ['#F2B84B', 'amarelo'], ['#7BC47F', 'verde'], ['#4FA3C7', 'azul'], ['#9B72C4', 'roxo'], ['#8A5A3C', 'marrom'], ['#22343B', 'preto']];
const CARIMBOS = ['⭐', '❤️', '🌸', '🦋'];
function Pintar() {
  const tela = useRef(null);
  const riscos = useRef([]);
  const atual = useRef(null);
  const [cor, setCor] = useState(TINTAS[0][0]);
  const [carimbo, setCarimbo] = useState('');
  const [tem, setTem] = useState(false);
  const redesenhar = () => {
    const c = tela.current; if (!c) return;
    const k = window.devicePixelRatio || 1; const { width, height } = c.getBoundingClientRect();
    if (c.width !== Math.round(width * k) || c.height !== Math.round(height * k)) { c.width = Math.round(width * k); c.height = Math.round(height * k); }
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, width, height);
    riscos.current.forEach((r) => traco(g, r));
  };
  useEffect(() => { redesenhar(); window.addEventListener('resize', redesenhar); return () => window.removeEventListener('resize', redesenhar); }, []);
  const ponto = (e) => { const b = tela.current.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const comecar = (e) => {
    if (atual.current) return;
    const p = ponto(e);
    const r = carimbo ? { carimbo, pts: [p] } : { cor, pts: [p] };
    riscos.current.push(r); setTem(true);
    if (carimbo) bip(700, 0.1); else { atual.current = { id: e.pointerId, r }; tela.current.setPointerCapture?.(e.pointerId); }
    redesenhar();
  };
  const mover = (e) => {
    if (atual.current?.id !== e.pointerId) return;
    const { r } = atual.current; r.pts.push(ponto(e));
    traco(tela.current.getContext('2d'), { ...r, pts: r.pts.slice(-2) });
  };
  const parar = (e) => { if (atual.current?.id === e.pointerId) atual.current = null; };
  const mudar = (f) => { atual.current = null; riscos.current = f; setTem(f.length > 0); redesenhar(); };
  return (
    <div className="pintar">
      <canvas ref={tela} aria-label="Folha para desenhar" onPointerDown={comecar} onPointerMove={mover} onPointerUp={parar} onPointerCancel={parar} />
      <div className="tintas">
        {TINTAS.map(([c, n]) => <button key={c} style={{ background: c }} aria-label={n} aria-pressed={!carimbo && cor === c} onClick={() => { setCor(c); setCarimbo(''); }} />)}
        {CARIMBOS.map((c) => <button key={c} aria-label={'carimbo ' + c} aria-pressed={carimbo === c} onClick={() => setCarimbo(c)}>{c}</button>)}
      </div>
      <div className="botoes"><button className="botao linha-b" disabled={!tem} onClick={() => mudar(riscos.current.slice(0, -1))}>Desfazer</button><button className="botao linha-b" disabled={!tem} onClick={() => mudar([])}>Folha nova</button></div>
    </div>
  );
}
function traco(g, r) {
  if (r.carimbo) { g.font = '56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillText(r.carimbo, ...r.pts[0]); return; }
  g.strokeStyle = r.cor; g.lineWidth = 14; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(...r.pts[0]); (r.pts.length > 1 ? r.pts.slice(1) : r.pts).forEach((p) => g.lineTo(...p)); g.stroke();
}

/* ---------- Bolhas ---------- */
const FIGURAS_BOLHA = ['⭐', '🍓', '🐠', '🌸', '🎈', '🍎', '🦋', '🐞'];
function Bolhas() {
  const [bolhas, setBolhas] = useState([]);
  const [pontos, setPontos] = useState(0);
  useEffect(() => {
    let id = 0;
    const t = setInterval(() => {
      id += 1;
      const b = { id, x: 4 + Math.random() * 72, f: FIGURAS_BOLHA[id % FIGURAS_BOLHA.length], dur: 6 + Math.random() * 3 };
      setBolhas((l) => [...l.slice(-14), b]);
    }, 900);
    return () => clearInterval(t);
  }, []);
  const estourar = (id) => { bip(600 + Math.random() * 400, 0.1); setPontos((p) => p + 1); setBolhas((l) => l.filter((b) => b.id !== id)); };
  return (
    <>
      <div className="placar">🫧 {pontos}</div>
      <div className="aquario">
        {bolhas.map((b) => <button key={b.id} className="bolha" style={{ left: b.x + '%', animationDuration: b.dur + 's' }} onPointerDown={() => estourar(b.id)} onAnimationEnd={() => setBolhas((l) => l.filter((x) => x.id !== b.id))} aria-label="bolha">{b.f}</button>)}
      </div>
    </>
  );
}

/* ---------- Musiquinha ---------- */
const NOTAS = [['Dó', 262, '#E8746A'], ['Ré', 294, '#F09A5B'], ['Mi', 330, '#F2B84B'], ['Fá', 349, '#7BC47F'], ['Sol', 392, '#4FB3A5'], ['Lá', 440, '#4FA3C7'], ['Si', 494, '#7C86D1'], ['Dó', 523, '#9B72C4']];
function Musica() {
  const [tocando, setTocando] = useState(-1);
  const tocar = (i) => { bip(NOTAS[i][1], 0.9, 'triangle'); setTocando(i); setTimeout(() => setTocando((x) => (x === i ? -1 : x)), 180); };
  return (
    <div className="xilofone">
      {NOTAS.map(([n, , c], i) => <button key={i} className={tocando === i ? 'toca' : ''} style={{ background: c, width: 100 - i * 5 + '%' }} onPointerDown={() => tocar(i)} onClick={(e) => { if (e.detail === 0) tocar(i); }}>{n}</button>)}
    </div>
  );
}

/* ---------- Cadê o bicho? ---------- */
const BICHOS = [['🐶', 'o cachorro'], ['🐱', 'o gato'], ['🐰', 'o coelho'], ['🐼', 'o panda'], ['🐸', 'o sapo'], ['🐵', 'o macaco'], ['🦁', 'o leão'], ['🐷', 'o porquinho'], ['🐮', 'a vaca'], ['🐔', 'a galinha'], ['🐟', 'o peixe'], ['🐘', 'o elefante']];
function Cade() {
  const j = useRodadas((n, a) => rodadaEscolha(BICHOS, n < 3 ? 2 : 4, a?.alvo));
  const [bicho, nome] = j.r.alvo;
  const pergunta = `Cadê ${nome}?`;
  useEffect(() => { if (!j.acabou) falar(pergunta); }, [j.n, j.acabou]); // eslint-disable-line
  if (j.acabou) return <Parabens texto="Você achou todos os bichinhos!" denovo={j.denovo} />;
  return (
    <div className="escolha">
      <Estrelas n={j.n} />
      <button className="ouvir" onClick={() => falar(pergunta)}><span aria-hidden>🔊</span> {pergunta}</button>
      <div className="opcoes">
        {j.r.opcoes.map((o) => <button key={o[0]} className={classe(j, o[0], bicho)} onClick={() => j.responder(o[0], o[0] === bicho, 'Achou!')} aria-label={o[1]}>{o[0]}</button>)}
      </div>
    </div>
  );
}
const classe = (j, op, alvo) => 'opcao' + (j.certo && op === alvo ? ' certa' : '') + (j.errada === op ? ' errada' : '');

/* ---------- De quem é a sombra? ---------- */
const FORMAS = [['🐘', 'elefante'], ['🦒', 'girafa'], ['🐢', 'tartaruga'], ['🦋', 'borboleta'], ['🦀', 'caranguejo'], ['🐙', 'polvo'], ['🐇', 'coelho'], ['🦆', 'pato'], ['🐊', 'jacaré'], ['🦕', 'dinossauro'], ['🐓', 'galo'], ['🐳', 'baleia']];
function Sombra() {
  const j = useRodadas((n, a) => rodadaEscolha(FORMAS, n < 3 ? 3 : 4, a?.alvo));
  const [bicho, nome] = j.r.alvo;
  if (j.acabou) return <Parabens texto="Você descobriu todas as sombras!" denovo={j.denovo} />;
  return (
    <div className="escolha">
      <Estrelas n={j.n} />
      <div className={'sombra' + (j.certo ? ' aberta' : '')} role="img" aria-label="sombra de um bicho">{bicho}</div>
      <div className="opcoes">
        {j.r.opcoes.map((o) => <button key={o[0]} className={classe(j, o[0], bicho)} onClick={() => j.responder(o[0], o[0] === bicho, nome)} aria-label={o[1]}>{o[0]}</button>)}
      </div>
    </div>
  );
}

/* ---------- Quantos são? ---------- */
const COISAS = ['🍓', '🍌', '🐥', '⚽', '🚗', '🌻', '🍎', '🐝'];
function Contar() {
  const j = useRodadas((n, a) => ({ ...rodadaContar(n, a?.n), coisa: COISAS[n % COISAS.length] }));
  const { n, opcoes, coisa } = j.r;
  if (j.acabou) return <Parabens texto="Você contou tudo certinho!" denovo={j.denovo} />;
  return (
    <div className="escolha">
      <Estrelas n={j.n} />
      <div className="coisas" role="img" aria-label={`Conte as figuras ${coisa}`}>{Array.from({ length: n }, (_, i) => <span key={i}>{coisa}</span>)}</div>
      <div className="opcoes numeros">
        {opcoes.map((o) => <button key={o} className={classe(j, o, n)} onClick={() => j.responder(o, o === n, String(n))}>{o}</button>)}
      </div>
    </div>
  );
}

/* ---------- Memória ---------- */
function Memoria() {
  const novo = (pares) => ({ pares, cartas: cartasMemoria(embaralhar(BICHOS.map((b) => b[0])).slice(0, pares)), viradas: [], achadas: [], jogadas: 0 });
  const [e, setE] = useState(() => novo(3));
  useEffect(() => {
    if (e.viradas.length === 2) { const t = setTimeout(() => setE((x) => ({ ...x, viradas: [] })), 900); return () => clearTimeout(t); }
  }, [e.viradas]);
  const tocar = (id) => { const n = jogarMemoria(e, id); if (n !== e) { bip(n.achadas.length > e.achadas.length ? 780 : 440); setE(n); } };
  if (memoriaCompleta(e)) return <Parabens texto={`Achou todos em ${e.jogadas} jogadas!`} denovo={() => setE(novo(e.pares))} />;
  return (
    <>
      <div className="segmento" role="group" aria-label="Tamanho do jogo">
        {[[3, 'Fácil'], [6, 'Médio'], [10, 'Difícil']].map(([p, n]) => <button key={p} aria-pressed={e.pares === p} onClick={() => setE(novo(p))}>{n}</button>)}
      </div>
      <div className={'memoria m' + e.pares}>
        {e.cartas.map((c) => {
          const aberta = e.viradas.includes(c.id) || e.achadas.includes(c.id);
          return <button key={c.id} className={'carta' + (aberta ? ' aberta' : '') + (e.achadas.includes(c.id) ? ' achada' : '')} onClick={() => tocar(c.id)} aria-label={aberta ? c.f : 'carta virada'}>{aberta ? c.f : ''}</button>;
        })}
      </div>
    </>
  );
}

/* ---------- Siga as cores ---------- */
const CORES = [['#E8746A', 330], ['#F2B84B', 392], ['#4FA3C7', 440], ['#7BC47F', 523]];
function Cores() {
  const [seq, setSeq] = useState([]);
  const [toques, setToques] = useState([]);
  const [acesa, setAcesa] = useState(-1);
  const [fase, setFase] = useState('inicio');
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const mostrar = async (s) => {
    setFase('mostrando');
    for (const c of s) {
      await new Promise((r) => setTimeout(r, 350)); if (!vivo.current) return;
      setAcesa(c); bip(CORES[c][1], 0.35);
      await new Promise((r) => setTimeout(r, 450)); setAcesa(-1);
    }
    setFase('vez'); setToques([]);
  };
  const comecar = () => { const s = [Math.floor(Math.random() * 4)]; setSeq(s); mostrar(s); };
  const tocar = (i) => {
    if (fase !== 'vez') return;
    bip(CORES[i][1], 0.25); setAcesa(i); setTimeout(() => setAcesa(-1), 200);
    const t = [...toques, i]; setToques(t);
    const r = conferirToque(seq, t);
    if (r === 'errou') setFase('errou');
    if (r === 'completou') { setFase('mostrando'); const s = [...seq, Math.floor(Math.random() * 4)]; setSeq(s); setTimeout(() => mostrar(s), 600); }
  };
  return (
    <>
      <div className="placar">{fase === 'inicio' ? 'Pronto?' : fase === 'errou' ? `Você chegou a ${seq.length - 1} 🌟` : fase === 'vez' ? 'Sua vez!' : 'Olhe as cores…'}</div>
      <div className="pads">{CORES.map(([c], i) => <button key={i} className={'pad' + (acesa === i ? ' acesa' : '')} style={{ background: c }} onPointerDown={() => tocar(i)} aria-label={`cor ${i + 1}`} />)}</div>
      {(fase === 'inicio' || fase === 'errou') && <div className="botoes"><button className="botao" onClick={comecar}>{fase === 'errou' ? 'Jogar de novo' : 'Começar'}</button></div>}
    </>
  );
}
