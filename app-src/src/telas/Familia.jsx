import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Portao from '../portao.jsx';
import { Vazio } from '../comuns.jsx';
import * as G from '../google.js';
import { planoRemedio, eventoGoogle, proximaDose } from '../lib/remedio.js';
import { quandoTexto, haQuanto, localInput, idade } from '../lib/tempo.js';
import { waLink } from '../lib/texto.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const TIPOS_DOC = [['documento', 'Documentos', '🪪'], ['receita', 'Receitas', '💊'], ['exame', 'Exames', '🧪'], ['vacina', 'Vacinas', '💉'], ['escola', 'Escola', '🎒']];

export default function Familia() {
  return (
    <div className="tela">
      <h1>Minha Família</h1>
      <p className="sub">Consultas, remédios, documentos e a caderneta dos filhos. Tudo fica no seu Google, a Liga não vê nada.</p>
      <Portao modulo="familia"><Conteudo /></Portao>
    </div>
  );
}

function Conteudo() {
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') || 'agenda';
  const [dados, setDados] = useState(null);
  const [estado, setEstado] = useState(G.conectado() ? 'abrindo' : 'desconectado');
  const [erro, setErro] = useState('');

  const abrir = useCallback(async () => {
    setEstado('abrindo'); setErro('');
    try { setDados(await G.abrirFamilia()); setEstado('pronto'); }
    catch (e) { setEstado('desconectado'); setErro(e.message === 'desconectado' ? '' : 'Não deu para abrir seus dados no Google. Tente conectar de novo.'); }
  }, []);
  useEffect(() => { if (G.conectado()) abrir(); }, [abrir]);

  async function conectar() {
    setErro('');
    try { await G.conectar(); abrir(); }
    catch (e) { setErro(e.message === 'nao_configurado' ? 'Essa função ainda está sendo ligada pela Liga. Volte em breve.' : 'A conexão com o Google não terminou. Toque de novo para tentar.'); }
  }
  // Só mostra como salvo o que o Google confirmou. Devolve false se não deu.
  const salvar = async (novo) => {
    setErro('');
    try { setDados(await G.salvarFamilia(novo)); return true; }
    catch (e) { falhou(e); return false; }
  };
  const falhou = (e) => setErro(e.message === 'desconectado' ? 'desconectado' : 'Não salvou no seu Google. Confira a internet e tente de novo.');
  async function reconectar() { try { await G.conectar(); setErro(''); } catch { setErro('desconectado'); } }

  const cache = G.familiaCache();
  if (estado !== 'pronto') return (
    <div className="portao">
      <div className="e" aria-hidden>📅</div>
      <h3>Conecte seu Google</h3>
      <p className="sub">O app cria no seu Google uma agenda e uma pasta chamadas "Liga – Minha Família" e só mexe nelas. Os lembretes de remédio tocam pelo Google Agenda.</p>
      <button className="botao google" onClick={conectar} disabled={estado === 'abrindo'}><span className="g" aria-hidden>G</span>{estado === 'abrindo' ? 'Abrindo…' : 'Conectar meu Google'}</button>
      {erro && <div className="erro" style={{ marginTop: 10 }}>{erro}</div>}
      {cache?.filhos?.length > 0 && <div className="botoes"><button className="botao linha-b" onClick={() => setBusca({ aba: 'ficha' })}>Abrir ficha de emergência</button></div>}
      {aba === 'ficha' && cache && <Ficha dados={cache} />}
    </div>
  );

  return (
    <div>
      {erro && <div className="aviso" role="alert" style={{ marginBottom: 12 }}>{erro === 'desconectado' ? <>A conexão com o Google expirou e isso não foi salvo. <button className="link" onClick={reconectar}>Conectar de novo</button> e toque em salvar outra vez.</> : erro}</div>}
      <div className="segmento quatro" role="group" aria-label="Escolha">
        {[['agenda', 'Agenda'], ['remedios', 'Remédios'], ['pastinhas', 'Pastinhas'], ['filhos', 'Filhos']].map(([k, n]) =>
          <button key={k} aria-pressed={aba === k} onClick={() => setBusca(k === 'agenda' ? {} : { aba: k })}>{n}</button>)}
      </div>
      {aba === 'agenda' && <Agenda dados={dados} falhou={falhou} />}
      {aba === 'remedios' && <Remedios dados={dados} salvar={salvar} falhou={falhou} />}
      {aba === 'pastinhas' && <Pastinhas dados={dados} />}
      {aba === 'filhos' && <Filhos dados={dados} salvar={salvar} />}
      {aba === 'ficha' && <Ficha dados={dados} />}
      <div className="bloco" style={{ marginTop: 22 }}>
        <h3>Compartilhar com o pai ou a avó</h3>
        <p className="sub" style={{ margin: '6px 0 10px' }}>No Google Agenda, abra a agenda "Liga – Minha Família" e toque em Compartilhar. Para os documentos, compartilhe a pasta no Drive.</p>
        <div className="botoes" style={{ margin: 0 }}>
          <a className="botao linha-b" href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noopener">Abrir Google Agenda</a>
          {dados.pastaLink && <a className="botao linha-b" href={dados.pastaLink} target="_blank" rel="noopener">Abrir a pasta</a>}
        </div>
        <button className="link" style={{ marginTop: 10 }} onClick={() => { G.desconectar(); setEstado('desconectado'); setDados(null); }}>Desconectar meu Google deste celular</button>
      </div>
    </div>
  );
}

const nomeFilho = (dados, id) => dados.filhos.find((f) => f.id === id)?.nome || '';

/* ---------- Agenda ---------- */
function Agenda({ dados, falhou }) {
  const [eventos, setEventos] = useState(null);
  const [novo, setNovo] = useState(false);
  const carregar = useCallback(() => G.listarEventos(dados.calendarId).then(setEventos, () => setEventos(false)), [dados.calendarId]);
  useEffect(() => { carregar(); }, [carregar]);
  if (novo) return <NovoCompromisso dados={dados} falhou={falhou} aoTerminar={() => { setNovo(false); carregar(); }} />;
  return (
    <div>
      <button className="botao" style={{ width: '100%' }} onClick={() => setNovo(true)}>Marcar consulta ou compromisso</button>
      <div style={{ marginTop: 14 }}>
        {eventos === null ? <p className="sub">Carregando…</p> : eventos === false ? <Vazio emoji="📡" titulo="Não deu para ler sua agenda"><button className="link" onClick={() => { setEventos(null); G.conectado() ? carregar() : G.conectar().then(carregar, () => setEventos(false)); }}>Tentar de novo</button></Vazio> : eventos.length === 0 ? <Vazio emoji="📅" titulo="Nada nos próximos dias">Marque consultas, vacinas e reuniões da escola. O Google avisa antes.</Vazio>
          : <div className="lista">{eventos.slice(0, 30).map((e) => (
            <div key={e.id} className="linha">
              <div className="avatar">{/💊/.test(e.summary) ? '💊' : /vacina/i.test(e.summary) ? '💉' : '📅'}</div>
              <div className="info"><h3>{e.summary}</h3><p>{quandoTexto(e.start.dateTime || e.start.date + 'T00:00:00')}{e.location ? `, ${e.location}` : ''}</p></div>
            </div>))}</div>}
      </div>
    </div>
  );
}

function NovoCompromisso({ dados, falhou, aoTerminar }) {
  const [d, setD] = useState({ tipo: 'Consulta', titulo: '', filho: '', quando: localInput(24), local: '', antes: '1440' });
  const [enviando, setEnviando] = useState(false);
  const muda = (k) => (e) => setD({ ...d, [k]: e.target.value });
  async function salvar(e) {
    e.preventDefault();
    setEnviando(true);
    const filho = nomeFilho(dados, d.filho);
    const titulo = `${d.tipo === 'Vacina' ? '💉' : '📅'} ${d.titulo.trim() || d.tipo}${filho ? ` (${filho})` : ''}`;
    await G.criarEvento(dados.calendarId, eventoGoogle({ titulo, start: new Date(d.quando), minutos: 60, local: d.local.trim(), lembretes: [Number(d.antes), 60] })).then(aoTerminar, (e) => { setEnviando(false); falhou(e); window.scrollTo(0, 0); });
  }
  return (
    <form onSubmit={salvar}>
      <h2 style={{ marginTop: 0 }}>Novo compromisso</h2>
      <label htmlFor="a-tipo">Tipo</label>
      <select id="a-tipo" value={d.tipo} onChange={muda('tipo')}>{['Consulta', 'Vacina', 'Exame', 'Escola', 'Outro'].map((t) => <option key={t}>{t}</option>)}</select>
      <label htmlFor="a-tit">Com quem ou o quê</label>
      <input id="a-tit" value={d.titulo} onChange={muda('titulo')} maxLength={100} placeholder="Ex.: Pediatra Dra. Ana" />
      {dados.filhos.length > 0 && <><label htmlFor="a-f">Para quem</label><select id="a-f" value={d.filho} onChange={muda('filho')}><option value="">Família toda</option>{dados.filhos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></>}
      <label htmlFor="a-q">Quando</label>
      <input id="a-q" type="datetime-local" value={d.quando} onChange={muda('quando')} required />
      <label htmlFor="a-l">Onde (opcional)</label>
      <input id="a-l" value={d.local} onChange={muda('local')} maxLength={120} />
      <label htmlFor="a-av">Avisar antes</label>
      <select id="a-av" value={d.antes} onChange={muda('antes')}><option value="1440">1 dia antes e 1 hora antes</option><option value="120">2 horas antes e 1 hora antes</option></select>
      <div className="botoes"><button className="botao" disabled={enviando}>Salvar na agenda</button><button type="button" className="botao linha-b" onClick={aoTerminar}>Voltar</button></div>
    </form>
  );
}

/* ---------- Remédios ---------- */
function Remedios({ dados, salvar, falhou }) {
  const [novo, setNovo] = useState(false);
  const ativos = dados.remedios.filter((r) => new Date(r.inicio).getTime() + r.dias * 864e5 > Date.now());
  async function dei(r) {
    const doses = [...(r.doses || []), new Date().toISOString()].slice(-60);
    await salvar({ ...dados, remedios: dados.remedios.map((x) => (x.id === r.id ? { ...x, doses } : x)) });
  }
  async function parar(r) {
    if (!window.confirm(`Parar os lembretes de ${r.nome}?`)) return;
    // Evento que a mãe já apagou na agenda responde 404 ou 410: tudo bem.
    const falhas = await Promise.all((r.eventos || []).map((id) => G.apagarEvento(dados.calendarId, id).then(() => null, (e) => (/_(404|410)$/.test(e.message) ? null : e))));
    if (falhas.some(Boolean)) return falhou(falhas.find(Boolean));
    await salvar({ ...dados, remedios: dados.remedios.filter((x) => x.id !== r.id) });
  }
  if (novo) return <NovoRemedio dados={dados} salvar={salvar} aoTerminar={() => setNovo(false)} />;
  return (
    <div>
      <button className="botao" style={{ width: '100%' }} onClick={() => setNovo(true)}>Adicionar remédio</button>
      <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
        {ativos.length === 0 ? <Vazio emoji="💊" titulo="Nenhum remédio agora">Quando o médico passar um remédio, coloque aqui. O celular avisa na hora de cada dose.</Vazio>
          : ativos.map((r) => { const p = proximaDose(r); const filho = nomeFilho(dados, r.filhoId); return (
            <div key={r.id} className="bloco remedio">
              <h3>💊 {r.nome}{filho ? ` · ${filho}` : ''}</h3>
              <p className="sub" style={{ margin: '4px 0' }}>{r.dose} de {r.intervaloH} em {r.intervaloH} horas, por {r.dias} {r.dias == 1 ? 'dia' : 'dias'}</p>
              <p className={p.atrasada ? 'proxima atrasada' : 'proxima'}>Próxima: {quandoTexto(p.quando.toISOString())}</p>
              {r.doses?.length > 0 && <p className="peq">Última dada: {haQuanto(r.doses[r.doses.length - 1])}</p>}
              <div className="botoes" style={{ margin: '10px 0 0' }}><button className="botao" onClick={() => dei(r)}>Dei agora ✓</button><button className="botao linha-b" onClick={() => parar(r)}>Parar</button></div>
            </div>); })}
      </div>
    </div>
  );
}

function NovoRemedio({ dados, salvar, aoTerminar }) {
  const [d, setD] = useState({ nome: '', dose: '', intervaloH: '8', dias: '7', inicio: localInput(0.1), filhoId: dados.filhos[0]?.id || '' });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const muda = (k) => (e) => setD({ ...d, [k]: e.target.value });
  async function enviar(e) {
    e.preventDefault();
    if (!d.nome.trim()) return setErro('Escreva o nome do remédio.');
    setEnviando(true);
    const criados = [];
    try {
      const filho = nomeFilho(dados, d.filhoId);
      const titulo = `💊 ${d.nome.trim()} ${d.dose.trim()}${filho ? ` (${filho})` : ''}`.replace(/\s+/g, ' ');
      const plano = planoRemedio({ inicio: new Date(d.inicio), intervaloH: Number(d.intervaloH), dias: Number(d.dias) });
      for (const p of plano) criados.push((await G.criarEvento(dados.calendarId, eventoGoogle({ titulo, start: p.start, rrule: p.rrule, descricao: 'Lembrete do app da Liga. Marque "Dei agora" no app.' }))).id);
      const r = { id: uid(), nome: d.nome.trim(), dose: d.dose.trim(), intervaloH: Number(d.intervaloH), dias: Number(d.dias), inicio: new Date(d.inicio).toISOString(), filhoId: d.filhoId, doses: [], eventos: criados };
      if (!(await salvar({ ...dados, remedios: [...dados.remedios, r] }))) throw new Error('nao_salvou');
      aoTerminar();
    } catch {
      // Sem o remédio salvo, os lembretes criados ficariam soltos na agenda.
      criados.forEach((id) => G.apagarEvento(dados.calendarId, id).catch(() => {}));
      setErro('Não deu para criar os lembretes. Confira a internet e tente de novo.'); setEnviando(false); }
  }
  return (
    <form onSubmit={enviar}>
      <h2 style={{ marginTop: 0 }}>Adicionar remédio</h2>
      <label htmlFor="m-n">Remédio</label>
      <input id="m-n" value={d.nome} onChange={muda('nome')} maxLength={60} placeholder="Ex.: Amoxicilina" />
      <label htmlFor="m-d">Dose</label>
      <input id="m-d" value={d.dose} onChange={muda('dose')} maxLength={30} placeholder="Ex.: 5 ml" />
      {dados.filhos.length > 0 && <><label htmlFor="m-f">Para quem</label><select id="m-f" value={d.filhoId} onChange={muda('filhoId')}>{dados.filhos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}<option value="">Outra pessoa</option></select></>}
      <label htmlFor="m-i">De quantas em quantas horas</label>
      <select id="m-i" value={d.intervaloH} onChange={muda('intervaloH')}>{[4, 6, 8, 12, 24].map((h) => <option key={h} value={h}>{h === 24 ? '1 vez por dia' : `De ${h} em ${h} horas`}</option>)}</select>
      <label htmlFor="m-dias">Por quantos dias</label>
      <input id="m-dias" type="number" min="1" max="90" value={d.dias} onChange={muda('dias')} inputMode="numeric" />
      <label htmlFor="m-ini">Primeira dose</label>
      <input id="m-ini" type="datetime-local" value={d.inicio} onChange={muda('inicio')} />
      <p className="peq" style={{ marginTop: 8 }}>Siga sempre a receita do médico. O app só lembra.</p>
      {erro && <div className="erro">{erro}</div>}
      <div className="botoes"><button className="botao" disabled={enviando}>{enviando ? 'Criando lembretes…' : 'Criar lembretes'}</button><button type="button" className="botao linha-b" onClick={aoTerminar}>Voltar</button></div>
    </form>
  );
}

/* ---------- Pastinhas ---------- */
function Pastinhas({ dados }) {
  const [docs, setDocs] = useState(null);
  const [tipo, setTipo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [up, setUp] = useState({ tipo: 'documento', filho: '' });
  const carregar = useCallback(() => G.listarDocumentos(dados.pastaId).then(setDocs, () => setDocs([])), [dados.pastaId]);
  useEffect(() => { carregar(); }, [carregar]);
  async function enviar(e) {
    const arq = e.target.files?.[0]; if (!arq) return;
    setEnviando(true);
    await G.enviarDocumento({ pastaId: dados.pastaId, arquivo: arq, tipo: up.tipo, filho: up.filho }).catch(() => window.alert('O arquivo não subiu. Tente de novo.'));
    setEnviando(false); e.target.value = ''; carregar();
  }
  const itens = (docs || []).filter((d) => !tipo || d.appProperties?.tipo === tipo);
  return (
    <div>
      <div className="bloco" style={{ marginTop: 0 }}>
        <h3>Guardar foto ou arquivo</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
          <select value={up.tipo} onChange={(e) => setUp({ ...up, tipo: e.target.value })} aria-label="Tipo">{TIPOS_DOC.map(([k, n, e]) => <option key={k} value={k}>{e} {n}</option>)}</select>
          <select value={up.filho} onChange={(e) => setUp({ ...up, filho: e.target.value })} aria-label="De quem"><option value="">Família</option>{dados.filhos.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>
        </div>
        <label className="botao" style={{ marginTop: 10, width: '100%' }}>{enviando ? 'Enviando…' : 'Escolher foto ou arquivo'}<input type="file" accept="image/*,application/pdf" onChange={enviar} hidden disabled={enviando} /></label>
      </div>
      <div className="chips" role="group" aria-label="Filtrar" style={{ marginTop: 14 }}>
        <button className="chip" aria-pressed={!tipo} onClick={() => setTipo('')}>Tudo</button>
        {TIPOS_DOC.map(([k, n, e]) => <button key={k} className="chip" aria-pressed={tipo === k} onClick={() => setTipo(k)}>{e} {n}</button>)}
      </div>
      <div style={{ marginTop: 12 }}>
        {docs === null ? <p className="sub">Carregando…</p> : itens.length === 0 ? <Vazio emoji="🗂️" titulo="Pastinha vazia">Tire foto da certidão, da carteirinha do convênio ou da receita e guarde aqui.</Vazio>
          : <div className="lista">{itens.map((d) => (
            <a key={d.id} className="linha" href={d.webViewLink} target="_blank" rel="noopener">
              <div className="avatar">{(TIPOS_DOC.find(([k]) => k === d.appProperties?.tipo) || TIPOS_DOC[0])[2]}</div>
              <div className="info"><h3>{d.name}</h3><p>{[nomeFilho(dados, d.appProperties?.filho), d.createdTime ? new Date(d.createdTime).toLocaleDateString('pt-BR') : ''].filter(Boolean).join(', ')}</p></div>
            </a>))}</div>}
      </div>
    </div>
  );
}

/* ---------- Filhos (caderneta) e ficha de emergência ---------- */
function Filhos({ dados, salvar }) {
  const [editando, setEditando] = useState(null);
  const [, setBusca] = useSearchParams();
  if (editando) return <EditarFilho filho={editando} dados={dados} salvar={salvar} aoTerminar={() => setEditando(null)} />;
  return (
    <div>
      {dados.filhos.length === 0 ? <Vazio emoji="👶" titulo="Cadastre seus filhos">Nome, nascimento, alergias, vacinas e pediatra ficam juntos, prontos para a escola ou o pronto-socorro.</Vazio>
        : <div className="lista">{dados.filhos.map((f) => (
          <button key={f.id} className="linha" onClick={() => setEditando(f)}>
            <div className="avatar">{f.emoji || '🧒'}</div>
            <div className="info"><h3>{f.nome}</h3><p>{[idade(f.nascimento), f.alergias ? `alergia: ${f.alergias}` : ''].filter(Boolean).join(', ')}</p></div>
          </button>))}</div>}
      <div className="botoes">
        <button className="botao" onClick={() => setEditando({ id: uid(), nome: '', nascimento: '', sangue: '', alergias: '', pediatra: '', convenio: '', vacinas: [], novo: true })}>Adicionar filho</button>
        {dados.filhos.length > 0 && <button className="botao linha-b" onClick={() => setBusca({ aba: 'ficha' })}>Ficha de emergência</button>}
      </div>
      <Contatos dados={dados} salvar={salvar} />
    </div>
  );
}

function EditarFilho({ filho, dados, salvar, aoTerminar }) {
  const [f, setF] = useState(filho);
  const [vac, setVac] = useState({ nome: '', data: '' });
  const muda = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function guardar(e) {
    e.preventDefault();
    if (!f.nome.trim()) return;
    const { novo, ...limpo } = f;
    await salvar({ ...dados, filhos: novo ? [...dados.filhos, limpo] : dados.filhos.map((x) => (x.id === f.id ? limpo : x)) }) ? aoTerminar() : window.scrollTo(0, 0);
  }
  async function remover() { if (window.confirm(`Apagar a caderneta de ${f.nome}?`)) { await salvar({ ...dados, filhos: dados.filhos.filter((x) => x.id !== f.id) }) && aoTerminar(); } }
  const addVacina = () => { if (vac.nome.trim()) { setF({ ...f, vacinas: [...(f.vacinas || []), { nome: vac.nome.trim(), data: vac.data }] }); setVac({ nome: '', data: '' }); } };
  return (
    <form onSubmit={guardar}>
      <h2 style={{ marginTop: 0 }}>{filho.novo ? 'Adicionar filho' : f.nome}</h2>
      <label htmlFor="f-n">Nome</label><input id="f-n" value={f.nome} onChange={muda('nome')} maxLength={40} />
      <label htmlFor="f-nasc">Nascimento</label><input id="f-nasc" type="date" value={f.nascimento} onChange={muda('nascimento')} />
      <label htmlFor="f-s">Tipo sanguíneo</label>
      <select id="f-s" value={f.sangue} onChange={muda('sangue')}><option value="">Não sei</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((t) => <option key={t}>{t}</option>)}</select>
      <label htmlFor="f-a">Alergias</label><input id="f-a" value={f.alergias} onChange={muda('alergias')} maxLength={120} placeholder="Ex.: dipirona. Se não tem, escreva: nenhuma" />
      <label htmlFor="f-p">Pediatra e telefone</label><input id="f-p" value={f.pediatra} onChange={muda('pediatra')} maxLength={120} />
      <label htmlFor="f-c">Convênio e número da carteirinha</label><input id="f-c" value={f.convenio} onChange={muda('convenio')} maxLength={120} />
      <label>Vacinas tomadas</label>
      {(f.vacinas || []).map((v, i) => <div key={i} className="vacina"><span>💉 {v.nome}</span><span className="peq">{v.data ? new Date(v.data + 'T12:00').toLocaleDateString('pt-BR') : ''}</span><button type="button" className="link" onClick={() => setF({ ...f, vacinas: f.vacinas.filter((_, j) => j !== i) })}>tirar</button></div>)}
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr auto', gap: 8 }}>
        <input value={vac.nome} onChange={(e) => setVac({ ...vac, nome: e.target.value })} placeholder="Vacina" aria-label="Nome da vacina" maxLength={60} />
        <input type="date" value={vac.data} onChange={(e) => setVac({ ...vac, data: e.target.value })} aria-label="Data da vacina" />
        <button type="button" className="botao linha-b" onClick={addVacina} style={{ padding: '0 14px' }}>+</button>
      </div>
      <div className="botoes"><button className="botao">Salvar</button><button type="button" className="botao linha-b" onClick={aoTerminar}>Voltar</button></div>
      {!filho.novo && <button type="button" className="link" onClick={remover}>Apagar caderneta</button>}
    </form>
  );
}

function Contatos({ dados, salvar }) {
  const [c, setC] = useState({ nome: '', telefone: '' });
  const add = async (e) => { e.preventDefault(); if (!c.nome.trim() || !c.telefone.trim()) return; await salvar({ ...dados, contatos: [...dados.contatos, { ...c, id: uid() }] }) && setC({ nome: '', telefone: '' }); };
  return (
    <div className="bloco">
      <h3>Contatos de emergência</h3>
      {dados.contatos.map((x) => <div key={x.id} className="vacina"><span>📞 {x.nome}</span><span className="peq">{x.telefone}</span><button className="link" onClick={() => salvar({ ...dados, contatos: dados.contatos.filter((y) => y.id !== x.id) })}>tirar</button></div>)}
      <form onSubmit={add} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginTop: 8 }}>
        <input value={c.nome} onChange={(e) => setC({ ...c, nome: e.target.value })} placeholder="Nome (ex.: Pai)" aria-label="Nome do contato" maxLength={40} />
        <input value={c.telefone} onChange={(e) => setC({ ...c, telefone: e.target.value })} placeholder="Telefone" inputMode="tel" aria-label="Telefone" maxLength={20} />
        <button className="botao linha-b" style={{ padding: '0 14px' }}>+</button>
      </form>
    </div>
  );
}

function Ficha({ dados }) {
  const remediosAtivos = (dados.remedios || []).filter((r) => new Date(r.inicio).getTime() + r.dias * 864e5 > Date.now());
  return (
    <div className="ficha">
      <h2>Ficha de emergência</h2>
      {dados.filhos.map((f) => (
        <div key={f.id} className="ficha-filho">
          <h3>{f.nome} <span className="peq">{idade(f.nascimento)}</span></h3>
          <dl>
            <dt>Alergias</dt><dd className={f.alergias ? 'alerta' : ''}>{f.alergias || 'Não informado'}</dd>
            <dt>Tipo sanguíneo</dt><dd>{f.sangue || 'Não informado'}</dd>
            {remediosAtivos.some((r) => r.filhoId === f.id) && <><dt>Remédios agora</dt><dd>{remediosAtivos.filter((r) => r.filhoId === f.id).map((r) => `${r.nome} ${r.dose}`).join(', ')}</dd></>}
            {f.pediatra && <><dt>Pediatra</dt><dd>{f.pediatra}</dd></>}
            {f.convenio && <><dt>Convênio</dt><dd>{f.convenio}</dd></>}
          </dl>
        </div>
      ))}
      {dados.contatos?.length > 0 && <div className="botoes">{dados.contatos.map((c) => <a key={c.id} className="botao" href={`tel:${c.telefone.replace(/[^\d+]/g, '')}`}>Ligar para {c.nome}</a>)}</div>}
      {dados.contatos?.[0] && waLink(dados.contatos[0].telefone) && <p className="peq">Esta ficha abre mesmo sem internet.</p>}
    </div>
  );
}
