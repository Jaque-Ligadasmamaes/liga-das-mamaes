import { Link } from 'react-router-dom';
import { useSessao, MODULOS } from './sessao.jsx';

// Mostra o conteúdo só para quem tem o módulo liberado; senão explica como entrar.
export default function Portao({ modulo, children }) {
  const s = useSessao();
  if (s.carregando) return <p className="sub">Carregando…</p>;
  if (s.pode(modulo)) return children;
  const nome = MODULOS[modulo];
  let titulo, texto, acao;
  if (!s.usuario) {
    titulo = `${nome} é para as mães da Liga`;
    texto = 'Entre com sua conta Google. Se você recebeu um convite da Jaque, o acesso libera na hora.';
    acao = <Link className="botao" to="/entrar">Entrar na Liga</Link>;
  } else if (!s.membra) {
    titulo = 'Falta só um passo';
    texto = 'Conte seu nome e, se tiver, o código de convite da Jaque.';
    acao = <Link className="botao" to="/entrar">Terminar meu cadastro</Link>;
  } else if (s.membra.status === 'pendente') {
    titulo = 'Seu pedido está com a Jaque';
    texto = 'Assim que ela aprovar, tudo isso aparece aqui. Tem um código de convite? Use agora.';
    acao = <Link className="botao linha-b" to="/entrar">Usar código de convite</Link>;
  } else if (s.membra.status === 'bloqueada') {
    titulo = 'Seu acesso não está liberado';
    texto = 'Se você acha que foi engano, fale com a Jaque.';
  } else {
    titulo = `${nome} está em teste`;
    texto = 'Por enquanto só as mães fundadoras usam. Logo libera para você também.';
  }
  return (
    <div className="portao">
      <div className="e" aria-hidden>🔒</div>
      <h3>{titulo}</h3>
      <p className="sub">{texto}</p>
      {acao}
    </div>
  );
}
