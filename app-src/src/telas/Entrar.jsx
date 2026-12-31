import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sb } from '../dados.js';
import { useSessao, guardarConvite, conviteGuardado } from '../sessao.jsx';
import { botaoEntrar } from '../google.js';
import { Voltar } from './Catalogo.jsx';

const NOMES_NIVEL = { membra: 'membra', fundadora: 'fundadora', plus: 'Plus' };

// O Google recusa login dentro do navegador do Instagram e do Facebook.
const dentroDeOutroApp = () => /Instagram|FBAN|FBAV/i.test(navigator.userAgent);

export default function Entrar() {
  const s = useSessao();
  const [busca] = useSearchParams();
  const [codigo, setCodigo] = useState(busca.get('c') || conviteGuardado());
  const [nome, setNome] = useState('');
  const [estado, setEstado] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => { if (busca.get('c')) guardarConvite(busca.get('c')); }, [busca]);
  useEffect(() => { if (s.usuario && !nome) setNome(s.membra?.nome || s.usuario.user_metadata?.full_name || ''); }, [s.usuario, s.membra]);

  const refBotao = useRef(null);
  const visitante = !s.carregando && !s.usuario;
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!visitante || !refBotao.current) return undefined;
    let ativo = true;
    botaoEntrar(refBotao.current, async (cred) => {
      if (!ativo) return;
      setErro(''); setEstado('indo');
      const { error } = await s.entrarGoogle(cred).catch((error) => ({ error }));
      if (!ativo) return;
      setEstado('');
      if (error) { setErro('O Google respondeu, mas a Liga não conseguiu abrir sua conta. Toque no botão de novo.'); setTentativa((n) => n + 1); }
    }).catch(() => ativo && setErro('O botão do Google não carregou. Confira a internet e abra esta tela de novo.'));
    return () => { ativo = false; };
  }, [visitante, tentativa]);

  async function confirmar(e) {
    e.preventDefault();
    if (nome.trim().length < 2) return setErro('Escreva seu nome.');
    setErro(''); setEstado('enviando');
    const { data, error } = await sb.rpc('entrar_na_liga', { p_nome: nome.trim(), p_codigo: codigo.trim() || null });
    if (error) { setEstado(''); return setErro(/convite/i.test(error.message) ? 'Esse código não funcionou. Confira com a Jaque, ou apague o código para pedir a entrada.' : /bloquead/i.test(error.message) ? 'Seu acesso não está liberado. Fale com a Jaque.' : 'Não deu para salvar. Tente de novo.'); }
    guardarConvite('');
    await s.recarregar();
    setEstado(data?.status === 'aprovada' ? 'aprovada' : 'pendente');
  }

  if (s.usuario && s.admin) return (
    <div className="tela"><div className="ok"><div className="e">🎉</div><h1>Você está dentro!</h1>
      <p className="sub">Você cuida da Liga, então o app inteiro está liberado. Os pedidos das mães e os convites ficam no Painel, na aba App.</p>
      <div className="botoes"><Link className="botao" to="/">Ver o app</Link><a className="botao linha-b" href="../painel/#/app">Abrir o Painel</a></div></div></div>
  );
  if (estado === 'aprovada' || (s.membra?.status === 'aprovada' && estado !== 'enviando' && !codigo)) return (
    <div className="tela"><div className="ok"><div className="e">🎉</div><h1>Bem-vinda à Liga!</h1>
      <p className="sub">Você entrou como {NOMES_NIVEL[s.membra?.nivel] || 'membra'}. Tudo que é das mães da Liga já está liberado para você.</p>
      <div className="botoes"><Link className="botao" to="/role">Ver os rolês</Link><Link className="botao linha-b" to="/">Início</Link></div></div></div>
  );
  if (estado === 'pendente') return (
    <div className="tela"><div className="ok"><div className="e">💌</div><h1>Pedido enviado</h1>
      <p className="sub">A Jaque confere se você está na comunidade e libera seu acesso. Enquanto isso, a vitrine é toda sua.</p>
      <div className="botoes"><Link className="botao" to="/">Voltar ao início</Link></div></div></div>
  );

  return (
    <div className="tela">
      <Voltar para="/" />
      <h1>Entrar na Liga</h1>
      {!s.usuario ? (
        <>
          <p className="sub">Use sua conta Google. A gente só vê seu nome, e-mail e foto.{codigo && ' Seu convite já está guardado.'}</p>
          <form onSubmit={(e) => e.preventDefault()}>
            {dentroDeOutroApp() && <div className="aviso">Você abriu pelo Instagram ou Facebook, e o Google não deixa entrar por aqui. Toque nos três pontinhos e escolha abrir no navegador.</div>}
            {erro && <div className="erro">{erro}</div>}
            <div className="google-oficial" ref={refBotao} aria-busy={estado === 'indo'} />
            {estado === 'indo' && <p className="peq">Entrando…</p>}
          </form>
          <p className="peq">Ao entrar você aceita as regras da Liga: respeito, sem spam e sem vender fora do lugar certo. <a href="../privacidade.html">Como cuidamos dos seus dados</a></p>
        </>
      ) : (
        <form onSubmit={confirmar}>
          <p className="sub">Conectada como {s.usuario.email}.</p>
          <label htmlFor="e-nome">Como você quer ser chamada</label>
          <input id="e-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoComplete="name" />
          <label htmlFor="e-cod2">Código de convite (se tiver)</label>
          <input id="e-cod2" value={codigo} onChange={(e) => setCodigo(e.target.value)} autoCapitalize="characters" placeholder="Sem código, a Jaque aprova seu pedido" maxLength={30} />
          {erro && <div className="erro">{erro}</div>}
          <div className="botoes"><button className="botao" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Salvando…' : codigo.trim() ? 'Entrar com convite' : 'Pedir para entrar'}</button></div>
        </form>
      )}
    </div>
  );
}
