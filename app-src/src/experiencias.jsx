import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sb } from './dados.js';
import { useSessao } from './sessao.jsx';
import { haQuanto } from './lib/tempo.js';

// "Como foi": cada mãe conta a experiência dela no lugar. Só aparece depois que a Jaque aprova.
export default function Experiencias({ lugar }) {
  const s = useSessao();
  const [lista, setLista] = useState(null);
  const [abre, setAbre] = useState(false);
  const carregar = useCallback(async () => {
    const { data, error } = await sb.rpc('listar_experiencias', { p_lugar: lugar.id });
    setLista(error ? null : data || []);
  }, [lugar.id]);
  useEffect(() => { carregar(); }, [carregar, s.usuario]);
  if (!lista) return null;

  const membra = s.admin || s.nivel !== 'visitante';
  const minha = lista.find((e) => e.minha);
  const publicadas = lista.filter((e) => e.publicada);
  const sim = publicadas.filter((e) => e.voltaria).length;
  async function apagar() {
    if (!window.confirm('Apagar o que você escreveu?')) return;
    await sb.from('experiencias').delete().eq('id', minha.id);
    carregar();
  }
  return (
    <section className="bloco como-foi">
      <h2>Como foi para as mães</h2>
      {publicadas.length > 0
        ? <p className="quantas"><b>{sim} de {publicadas.length}</b> {publicadas.length === 1 ? 'mãe voltaria' : 'mães voltariam'}</p>
        : !minha && <p className="sub">Ninguém contou ainda. Já foi com as crianças?</p>}
      {lista.map((e) => (
        <div key={e.id} className="resposta">
          <p>{e.texto}</p>
          <span className="peq">{e.voltaria ? '👍 Voltaria' : '👎 Não voltaria'} · {e.minha ? 'Você' : e.autora || 'Mãe da Liga'} · {haQuanto(e.criado_em)}</span>
          {e.minha && !e.publicada && <p className="peq espera">Só você vê por enquanto. A Jaque lê antes de publicar.</p>}
          {e.minha && !abre && <div className="minha"><button className="link" onClick={() => setAbre(true)}>Mudar</button><button className="link" onClick={apagar}>Apagar</button></div>}
        </div>
      ))}
      {!membra ? <p className="peq" style={{ marginTop: 12 }}><Link to="/entrar">Entre na Liga</Link> para contar como foi.</p>
        : abre ? <Formulario lugar={lugar} inicial={minha} aoTerminar={() => { setAbre(false); carregar(); }} />
        : !minha && <button className="botao" onClick={() => setAbre(true)}>Contar como foi</button>}
    </section>
  );
}

function Formulario({ lugar, inicial, aoTerminar }) {
  const [voltaria, setVoltaria] = useState(inicial ? inicial.voltaria : null);
  const [texto, setTexto] = useState(inicial?.texto || '');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function enviar(e) {
    e.preventDefault();
    if (voltaria === null) return setErro('Marque se você voltaria.');
    if (texto.trim().length < 10) return setErro('Conte um pouco mais, em uma frase.');
    setErro(''); setEnviando(true);
    const { error } = await sb.rpc('contar_experiencia', { p_lugar: lugar.id, p_voltaria: voltaria, p_texto: texto.trim() });
    setEnviando(false);
    if (error) return setErro('Não deu para enviar. Confira a internet e tente de novo.');
    aoTerminar();
  }
  return (
    <form onSubmit={enviar} noValidate>
      <label>Você voltaria com as crianças?</label>
      <div className="marcar">
        <button type="button" className="chip" aria-pressed={voltaria === true} onClick={() => setVoltaria(true)}>👍 Voltaria</button>
        <button type="button" className="chip" aria-pressed={voltaria === false} onClick={() => setVoltaria(false)}>👎 Não voltaria</button>
      </div>
      <label htmlFor="e-texto">Como foi</label>
      <textarea id="e-texto" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} placeholder="Ex.: o brinquedão é grande e dá para ver da mesa. No domingo enche." />
      <p className="peq">Seu primeiro nome aparece só para as mães da Liga. Não escreva nome de criança nem de funcionário.</p>
      {erro && <div className="erro">{erro}</div>}
      <div className="botoes"><button className="botao" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar'}</button><button type="button" className="botao linha-b" onClick={aoTerminar}>Cancelar</button></div>
    </form>
  );
}
