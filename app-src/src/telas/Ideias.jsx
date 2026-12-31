import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { sb } from '../dados.js';
import { useSessao } from '../sessao.jsx';
import Portao from '../portao.jsx';
import { Vazio } from '../comuns.jsx';
import { Voltar } from './Catalogo.jsx';
import { ALERGENOS, FAIXAS, idadeTexto, serveParaIdade, linhas } from '../lib/ideias.js';
import { buscarFlex, safeUrl } from '../lib/texto.js';

export default function Ideias() {
  return (
    <div className="tela">
      <Voltar para="/" />
      <h1>Ideias da Liga</h1>
      <p className="sub">Receitinhas por idade e ideias para a escola, mandadas pelas mães da Liga.</p>
      <Portao modulo="ideias"><Conteudo /></Portao>
    </div>
  );
}

function Conteudo() {
  const [busca, setBusca] = useSearchParams();
  const tipo = busca.get('tipo') || 'receita';
  const aberta = busca.get('id');
  const [lista, setLista] = useState(null);
  const [faixa, setFaixa] = useState(null);
  const [termo, setTermo] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { sb.from('ideias_maes').select('*').eq('status', 'aprovada').order('criado_em', { ascending: false }).then(({ data }) => setLista(data || []), () => setLista([])); }, []);
  const itens = useMemo(() => buscarFlex((lista || []).filter((i) => i.tipo === tipo && (tipo !== 'receita' || serveParaIdade(i, faixa))), termo, ['titulo', 'resumo', 'itens']), [lista, tipo, faixa, termo]);
  const ideia = aberta && (lista || []).find((i) => i.id === aberta);
  if (enviando) return <Enviar tipoInicial={tipo} aoTerminar={() => setEnviando(false)} />;
  if (ideia) return <Detalhe i={ideia} voltar={() => setBusca({ tipo })} />;
  return (
    <div>
      <div className="segmento" role="group" aria-label="Escolha">
        <button aria-pressed={tipo === 'receita'} onClick={() => setBusca({})}>🥣 Receitinhas</button>
        <button aria-pressed={tipo === 'escola'} onClick={() => setBusca({ tipo: 'escola' })}>🎒 Para a escola</button>
      </div>
      <label className="busca" style={{ background: '#fff', boxShadow: 'var(--sombra)', marginBottom: 10 }}>
        <input type="search" placeholder={tipo === 'receita' ? 'Papinha, bolo, lancheira…' : 'Cabelo maluco, fantasia…'} value={termo} onChange={(e) => setTermo(e.target.value)} aria-label="Procurar ideias" />
      </label>
      {tipo === 'receita' && <div className="chips" role="group" aria-label="Idade">{FAIXAS.map(([k, n]) => <button key={n} className="chip" aria-pressed={faixa === k} onClick={() => setFaixa(k)}>{n}</button>)}</div>}
      <div className="grade-ideias">
        {lista === null ? <p className="sub">Carregando…</p> : itens.length === 0 ? <Vazio emoji="💡" titulo="Nenhuma ideia aqui ainda">Mande a sua: a Jaque aprova e ela aparece para todas.</Vazio>
          : itens.map((i) => (
            <button key={i.id} className="ideia" onClick={() => setBusca({ tipo, id: i.id })}>
              <div className="foto">{safeUrl(i.foto_url) ? <img src={safeUrl(i.foto_url)} alt="" loading="lazy" /> : <span aria-hidden>{i.emoji || '✨'}</span>}</div>
              <div className="txt"><h3>{i.titulo}</h3><span className="peq">{[idadeTexto(i.idade_min_meses), i.tempo_min ? `${i.tempo_min} min` : ''].filter(Boolean).join(' · ')}</span></div>
            </button>))}
      </div>
      <div className="botoes"><button className="botao" onClick={() => setEnviando(true)}>Mandar minha ideia</button></div>
    </div>
  );
}

function Detalhe({ i, voltar }) {
  const alerg = (i.alergenos || []).map((a) => (ALERGENOS.find(([k]) => k === a) || [a, a])[1]);
  return (
    <div className="detalhe-ideia">
      <button className="voltar" onClick={voltar}>‹ Todas as ideias</button>
      <div className="capa">{safeUrl(i.foto_url) ? <img src={safeUrl(i.foto_url)} alt="" /> : <span aria-hidden>{i.emoji || '✨'}</span>}</div>
      <h2 style={{ marginTop: 16 }}>{i.titulo}</h2>
      {i.resumo && <p className="sub">{i.resumo}</p>}
      <div className="icones" style={{ margin: '10px 0' }}>
        {i.idade_min_meses != null && <span>👶 {idadeTexto(i.idade_min_meses)}</span>}
        {i.tempo_min && <span>⏱️ {i.tempo_min} min</span>}
        {alerg.map((a) => <span key={a} className="alergeno">⚠️ {a}</span>)}
      </div>
      {i.tipo === 'receita' && <div className="aviso">Cada bebê tem seu tempo. Confirme com o pediatra antes de oferecer alimentos novos{alerg.length ? ', principalmente os alergênicos' : ''}. Para menores de 1 ano: sem sal, sem açúcar e sem mel.</div>}
      {linhas(i.itens).length > 0 && <div className="bloco"><h3>{i.tipo === 'receita' ? 'Ingredientes' : 'Você vai precisar'}</h3><ul>{linhas(i.itens).map((l, k) => <li key={k}>{l}</li>)}</ul></div>}
      {linhas(i.passos).length > 0 && <div className="bloco"><h3>Como fazer</h3><ol>{linhas(i.passos).map((l, k) => <li key={k}>{l}</li>)}</ol></div>}
      <p className="peq" style={{ marginTop: 12 }}>Ideia de {i.autora_nome || 'uma mãe da Liga'}.</p>
    </div>
  );
}

async function fotoMenor(arquivo, max = 1280) {
  try {
    const img = await createImageBitmap(arquivo);
    const esc = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b || arquivo), 'image/jpeg', 0.82));
  } catch { return arquivo; }
}

function Enviar({ tipoInicial, aoTerminar }) {
  const s = useSessao();
  const [d, setD] = useState({ tipo: tipoInicial, titulo: '', resumo: '', idade: '', alergenos: [], itens: '', passos: '', tempo: '' });
  const [foto, setFoto] = useState(null);
  const [estado, setEstado] = useState('');
  const [erro, setErro] = useState('');
  const muda = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const alterna = (a) => setD({ ...d, alergenos: d.alergenos.includes(a) ? d.alergenos.filter((x) => x !== a) : [...d.alergenos, a] });
  async function enviar(e) {
    e.preventDefault();
    if (d.titulo.trim().length < 3) return setErro('Dê um nome para a ideia.');
    if (linhas(d.passos).length === 0) return setErro('Conte o passo a passo, um passo por linha.');
    setErro(''); setEstado('enviando');
    let foto_url = null;
    if (foto) {
      const nome = `ideias/${s.usuario.id.slice(0, 8)}-${Date.now()}.jpg`;
      const { error } = await sb.storage.from('fotos').upload(nome, await fotoMenor(foto), { contentType: 'image/jpeg' });
      if (!error) foto_url = sb.storage.from('fotos').getPublicUrl(nome).data.publicUrl;
    }
    const { error } = await sb.from('ideias_maes').insert({
      tipo: d.tipo, titulo: d.titulo.trim(), resumo: d.resumo.trim() || null, idade_min_meses: d.tipo === 'receita' && d.idade ? Number(d.idade) : null,
      alergenos: d.tipo === 'receita' ? d.alergenos : [], itens: d.itens.trim() || null, passos: d.passos.trim(), tempo_min: d.tempo ? Number(d.tempo) : null,
      foto_url, emoji: d.tipo === 'receita' ? '🥣' : '🎒', autora_nome: s.membra?.nome?.split(' ')[0] || null, status: 'pendente',
    });
    if (error) { setEstado(''); return setErro('Não deu para enviar. Tente de novo.'); }
    setEstado('ok');
  }
  if (estado === 'ok') return <div className="ok"><div className="e">💡</div><h1>Ideia enviada!</h1><p className="sub">A Jaque dá uma olhada e publica. Obrigada por ajudar as outras mães.</p><div className="botoes"><button className="botao" onClick={aoTerminar}>Ver as ideias</button></div></div>;
  return (
    <form onSubmit={enviar}>
      <h2 style={{ marginTop: 0 }}>Mandar minha ideia</h2>
      <div className="segmento" role="group" aria-label="Tipo">
        <button type="button" aria-pressed={d.tipo === 'receita'} onClick={() => setD({ ...d, tipo: 'receita' })}>🥣 Receita</button>
        <button type="button" aria-pressed={d.tipo === 'escola'} onClick={() => setD({ ...d, tipo: 'escola' })}>🎒 Escola</button>
      </div>
      <label htmlFor="i-t">Nome da ideia</label>
      <input id="i-t" value={d.titulo} onChange={muda('titulo')} maxLength={100} placeholder={d.tipo === 'receita' ? 'Ex.: Bolinho de cenoura sem açúcar' : 'Ex.: Cabelo maluco de unicórnio'} />
      <label htmlFor="i-r">Em uma frase</label>
      <input id="i-r" value={d.resumo} onChange={muda('resumo')} maxLength={200} />
      {d.tipo === 'receita' && <>
        <label htmlFor="i-i">Para qual idade</label>
        <select id="i-i" value={d.idade} onChange={muda('idade')}><option value="">Qualquer idade</option><option value="6">A partir de 6 meses</option><option value="9">A partir de 9 meses</option><option value="12">A partir de 1 ano</option><option value="24">A partir de 2 anos</option></select>
        <label>Tem algum destes?</label>
        <div className="marcar">{ALERGENOS.map(([k, n]) => <button type="button" key={k} className="chip" aria-pressed={d.alergenos.includes(k)} onClick={() => alterna(k)}>{n}</button>)}</div>
      </>}
      <label htmlFor="i-it">{d.tipo === 'receita' ? 'Ingredientes (um por linha)' : 'Materiais (um por linha)'}</label>
      <textarea id="i-it" value={d.itens} onChange={muda('itens')} maxLength={1500} />
      <label htmlFor="i-p">Passo a passo (um passo por linha)</label>
      <textarea id="i-p" value={d.passos} onChange={muda('passos')} maxLength={3000} style={{ minHeight: 140 }} />
      <label htmlFor="i-tm">Leva quantos minutos</label>
      <input id="i-tm" type="number" min="1" max="600" inputMode="numeric" value={d.tempo} onChange={muda('tempo')} />
      <label htmlFor="i-f">Foto (opcional, sem rosto de criança)</label>
      <input id="i-f" type="file" accept="image/*" onChange={(e) => setFoto(e.target.files?.[0] || null)} />
      {erro && <div className="erro">{erro}</div>}
      <div className="botoes"><button className="botao" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Enviar para a Jaque'}</button><button type="button" className="botao linha-b" onClick={aoTerminar}>Voltar</button></div>
    </form>
  );
}
