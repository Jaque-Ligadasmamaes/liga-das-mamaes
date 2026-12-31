import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sb, listarLugares } from '../dados.js';
import { useSessao } from '../sessao.jsx';
import { useLista, Vazio } from '../comuns.jsx';
import Portao from '../portao.jsx';
import { ListaLugares } from './Lugares.jsx';
import { useMapa } from '../mapa.js';
import { quandoTexto, localInput } from '../lib/tempo.js';

export default function Role() {
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') || 'lugares';
  const { contagens } = useMapa();
  const total = Object.values(contagens).reduce((a, b) => a + b, 0);
  return (
    <div className="tela">
      <h1>Rolê</h1>
      <p className="sub">{total >= 2 ? `Agora tem ${total} mães da Liga passeando por aí.` : 'Para onde levar as crianças e com quem ir.'}</p>
      <div className="segmento" role="group" aria-label="Escolha">
        <button aria-pressed={aba === 'lugares'} onClick={() => setBusca({})}>Lugares kids</button>
        <button aria-pressed={aba === 'bora'} onClick={() => setBusca({ aba: 'bora' })}>Bora junto?</button>
      </div>
      {aba === 'lugares' ? <ListaLugares contagens={contagens} /> : <Portao modulo="bora"><BoraJunto /></Portao>}
    </div>
  );
}

function BoraJunto() {
  const [roles, setRoles] = useState(null);
  const [criando, setCriando] = useState(false);
  const carregar = useCallback(async () => { const { data, error } = await sb.rpc('listar_roles'); setRoles((antes) => (error ? antes || false : data || [])); }, []);
  useEffect(() => { carregar(); }, [carregar]);
  async function vou(r) {
    const { error } = r.eu_vou ? await sb.from('roles_presenca').delete().eq('role_id', r.id)
      : await sb.from('roles_presenca').insert({ role_id: r.id });
    if (error && error.code !== '23505') window.alert('Não deu para salvar. Confira a internet e tente de novo.');
    carregar();
  }
  async function apagar(r) { if (window.confirm('Cancelar este rolê?')) { const { error } = await sb.from('roles_app').delete().eq('id', r.id); if (error) window.alert('Não deu para cancelar. Tente de novo.'); carregar(); } }
  if (criando) return <NovoRole aoTerminar={() => { setCriando(false); carregar(); }} />;
  return (
    <div>
      <button className="botao" style={{ width: '100%' }} onClick={() => setCriando(true)}>Marcar um rolê</button>
      <p className="peq" style={{ margin: '8px 0 14px' }}>Só as mães da Liga veem. O rolê some sozinho 3 horas depois do horário.</p>
      {roles === null ? <p className="sub">Carregando…</p> : roles === false ? <Vazio emoji="📡" titulo="Não deu para carregar">Confira a internet. <button className="link" onClick={carregar}>Tentar de novo</button></Vazio> : roles.length === 0 ? (
        <Vazio emoji="🙋‍♀️" titulo="Nenhum rolê marcado">Vai ao parque ou a um café com as crianças? Chame outras mães.</Vazio>
      ) : roles.map((r) => (
        <div key={r.id} className="bloco role">
          <div className="quando">{quandoTexto(r.quando)}</div>
          <h3>{r.titulo}</h3>
          <p className="sub" style={{ margin: '4px 0 8px' }}>
            📍 {r.lugar_id ? <Link to={'/lugares/' + r.lugar_id}>{r.lugar_nome}</Link> : r.local_texto || 'Local a combinar'}
          </p>
          {r.detalhes && <p style={{ fontSize: 15 }}>{r.detalhes}</p>}
          <p className="peq">{r.minha ? 'Você marcou' : `${r.criadora || 'Uma mãe'} marcou`}{r.vao.length ? ` · vão: ${r.vao.join(', ')}` : ''}</p>
          <div className="botoes" style={{ margin: '10px 0 0' }}>
            {!r.minha && <button className={'botao' + (r.eu_vou ? ' linha-b' : '')} onClick={() => vou(r)}>{r.eu_vou ? 'Não vou mais' : 'Eu vou!'}</button>}
            {r.minha && <button className="botao linha-b" onClick={() => apagar(r)}>Cancelar rolê</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

function NovoRole({ aoTerminar }) {
  const lug = useLista(listarLugares);
  const [d, setD] = useState({ titulo: '', quando: localInput(2), lugar_id: '', local_texto: '', detalhes: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const muda = (k) => (e) => setD({ ...d, [k]: e.target.value });
  async function salvar(e) {
    e.preventDefault();
    if (d.titulo.trim().length < 3) return setErro('Diga o que vai ser, por exemplo "Parque com as crianças".');
    if (!d.lugar_id && !d.local_texto.trim()) return setErro('Escolha um lugar do guia ou escreva onde vai ser.');
    const quando = new Date(d.quando);
    if (!(quando > Date.now() - 36e5)) return setErro('Escolha um dia e horário que ainda não passou.');
    setEnviando(true);
    const { error } = await sb.from('roles_app').insert({
      titulo: d.titulo.trim(), quando: quando.toISOString(), lugar_id: d.lugar_id || null,
      local_texto: d.lugar_id ? null : d.local_texto.trim(), detalhes: d.detalhes.trim() || null,
    });
    setEnviando(false);
    if (error) return setErro('Não deu para marcar. Confira a data e tente de novo.');
    aoTerminar();
  }
  return (
    <form onSubmit={salvar}>
      <h2 style={{ marginTop: 0 }}>Marcar um rolê</h2>
      <label htmlFor="r-t">O que vai ser</label>
      <input id="r-t" value={d.titulo} onChange={muda('titulo')} maxLength={120} placeholder="Ex.: Piquenique no parque" />
      <label htmlFor="r-q">Quando</label>
      <input id="r-q" type="datetime-local" value={d.quando} onChange={muda('quando')} />
      <label htmlFor="r-l">Onde</label>
      <select id="r-l" value={d.lugar_id} onChange={muda('lugar_id')}>
        <option value="">Outro lugar (escrever)</option>
        {lug.itens.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
      </select>
      {!d.lugar_id && <input style={{ marginTop: 8 }} value={d.local_texto} onChange={muda('local_texto')} maxLength={120} placeholder="Ex.: Praça da Matriz" aria-label="Onde vai ser" />}
      <label htmlFor="r-d">Detalhes (opcional)</label>
      <textarea id="r-d" value={d.detalhes} onChange={muda('detalhes')} maxLength={400} placeholder="Ex.: levo toalha e frutas, crianças de 2 a 5 anos." />
      <p className="peq" style={{ marginTop: 8 }}>Dica de segurança: marque em lugar público e não coloque endereço de casa.</p>
      {erro && <div className="erro">{erro}</div>}
      <div className="botoes"><button className="botao" disabled={enviando}>Marcar rolê</button><button type="button" className="botao linha-b" onClick={aoTerminar}>Voltar</button></div>
    </form>
  );
}
