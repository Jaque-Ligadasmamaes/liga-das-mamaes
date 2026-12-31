import { listarEpisodios } from '../dados.js';
import { safeUrl } from '../lib/texto.js';
import { useLista } from '../comuns.jsx';
import { Link } from 'react-router-dom';
import { useSessao } from '../sessao.jsx';

const NIVEL = { visitante: 'Visitante', membra: 'Membra', fundadora: 'Fundadora 💛', plus: 'Plus' };

const ehIphone = () => /iphone|ipad/i.test(navigator.userAgent);
const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

export default function Mais() {
  const eps = useLista(listarEpisodios);
  const s = useSessao();
  return (
    <div className="tela">
      <h1>Mais da Liga</h1>
      <div className="bloco" style={{ marginTop: 14 }}>
        {s.usuario ? (<>
          <h3>{s.membra?.nome || s.usuario.email}</h3>
          <p className="sub" style={{ margin: '4px 0 10px' }}>{s.membra?.status === 'pendente' ? 'Pedido de entrada com a Jaque' : NIVEL[s.nivel] || 'Visitante'}{s.admin ? ' · equipe da Liga' : ''}</p>
          <div className="botoes" style={{ margin: 0 }}>
            {s.membra?.status !== 'aprovada' && <Link className="botao" to="/entrar">Usar convite</Link>}
            <button className="botao linha-b" onClick={s.sair}>Sair</button>
          </div>
        </>) : (<>
          <h3>Você está como visitante</h3>
          <p className="sub" style={{ margin: '4px 0 10px' }}>Entre para usar o Bora junto, as Perguntas, o Cantinho Kids e a Minha Família.</p>
          <Link className="botao" to="/entrar">Entrar na Liga</Link>
        </>)}
      </div>
      {!instalado() && (
        <div className="instalar">
          <span style={{ fontSize: 28 }} aria-hidden>📲</span>
          <div>
            <h3>Coloque o app na tela do celular</h3>
            {ehIphone() ? (
              <ol><li>Toque no botão de compartilhar do Safari (quadrado com seta).</li><li>Escolha "Adicionar à Tela de Início".</li><li>Toque em "Adicionar".</li></ol>
            ) : (
              <ol><li>Toque nos três pontinhos do Chrome.</li><li>Escolha "Instalar app" ou "Adicionar à tela inicial".</li></ol>
            )}
          </div>
        </div>
      )}

      <h2>Café com a Liga</h2>
      <p className="sub">A Jaque visita o negócio de uma mãe da Liga e conta a história dela.</p>
      {eps.itens.length ? (
        <div className="lista">{eps.itens.map((e) => (
          <a key={e.id} className="linha" href={safeUrl(e.link) || undefined} target="_blank" rel="noopener">
            <div className="avatar">☕</div>
            <div className="info"><h3>{e.numero ? `#${e.numero} ` : ''}{e.titulo}</h3><p>{e.convidada}</p></div>
          </a>
        ))}</div>
      ) : <p className="peq">O primeiro episódio sai em breve.</p>}

      <h2>A Liga</h2>
      <p>Uma comunidade de mães de Atibaia e região que nasceu de quatro amigas na pandemia. Aqui a gente se indica, se ajuda e troca experiência, sem spam.</p>
      <div className="botoes">
        <a className="botao linha-b" href="../">Site da Liga</a>
        <a className="botao linha-b" href="../#/anuncie">Anunciar na Liga</a>
      </div>
      <p className="peq">Seus dados: o app guarda só o que você cadastra e mostra ao público só depois da aprovação da Jaque.</p>
    </div>
  );
}
