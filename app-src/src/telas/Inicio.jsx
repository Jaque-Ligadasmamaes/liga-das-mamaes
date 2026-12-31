import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { listarNegocios, listarLugares, listarAchadinhos } from '../dados.js';
import { useLista, CartaoLugar, Vazio, AvisoOffline } from '../comuns.jsx';
import { Lupa } from '../icones.jsx';
import { CartaoOferta } from './Achadinhos.jsx';
import Figura from '../figura.jsx';
import { useSessao } from '../sessao.jsx';

const ATALHOS = [['Pediatra', 'Indicação de pediatra'], ['Lugar para ir hoje', 'Lugar para ir hoje'], ['Festa infantil', 'Festa infantil'], ['Bolo', 'Quem faz bolo?'], ['Ideia de lanche', 'Ideia de lanche']];
const ATALHOS_APP = [
  ['/role?aba=bora', '🙋‍♀️', 'Bora junto?', 'Marque um passeio e chame outras mães.'],
  ['/perguntas', '💬', 'Perguntas', 'Pergunte com seu nome ou anônima.'],
  ['/kids', '🎬', 'Cantinho Kids', 'Vídeos escolhidos e joguinhos.'],
  ['/familia', '📅', 'Minha Família', 'Consultas, remédios e documentos.'],
  ['/ideias', '💡', 'Ideias da Liga', 'Receitinhas e socorro para a escola.'],
  ['/achadinhos', '🎁', 'Achadinhos', 'Ofertas e cupons da semana.'],
  ['/mais', '☕', 'Café com a Liga', 'Histórias das mães da Liga.'],
];

export default function Inicio() {
  const [termo, setTermo] = useState('');
  const navegar = useNavigate();
  const sessao = useSessao();
  const neg = useLista(listarNegocios);
  const lug = useLista(listarLugares);
  const ach = useLista(listarAchadinhos);
  const pedir = (t) => navegar('/assistente' + (t.trim() ? '?q=' + encodeURIComponent(t.trim()) : ''));

  return (
    <div className="tela">
      <div className="marca"><img src="icone-192.png" alt="" />Liga das Mamães
        <Link className="conta" to={sessao?.usuario ? '/mais' : '/entrar'}>{sessao?.membra ? `Oi, ${sessao.membra.nome.split(' ')[0]}` : 'Entrar'}</Link></div>
      <AvisoOffline ativo={neg.offline} />
      <section className="heroi">
        <Link className="ajudante" to="/assistente" aria-label="Conversar com a assistente da Liga"><Figura tamanho={84} /></Link>
        <h1>Oi, precisa de quê?</h1>
        <form className="busca" onSubmit={(e) => { e.preventDefault(); pedir(termo); }}>
          <input type="search" enterKeyHint="send" placeholder="Pediatra, bolo, passeio…" value={termo} onChange={(e) => setTermo(e.target.value)} aria-label="Pedir ajuda à assistente da Liga" />
          <button aria-label="Procurar"><Lupa /></button>
        </form>
        <div className="atalhos">{ATALHOS.map(([r, t]) => <button key={r} onClick={() => pedir(t)}>{r}</button>)}</div>
      </section>

        <>
          <h2>Para ir com as crianças</h2>
          {lug.itens.length ? <div className="carrossel">{lug.itens.slice(0, 10).map((l) => <CartaoLugar key={l.id} l={l} onClick={() => navegar('/lugares/' + l.id)} />)}</div>
            : <Vazio emoji="🌳" titulo="O guia de lugares está começando">Conhece um restaurante com brinquedoteca ou um parque bom? <Link to="/lugares/sugerir">Indique aqui</Link>.</Vazio>}

          {ach.itens.length > 0 && (<>
            <h2>Achadinhos de hoje</h2>
            <div className="carrossel">{ach.itens.slice(0, 8).map((o) => <CartaoOferta key={o.id} o={o} />)}</div>
            <p className="peq" style={{ marginTop: 6 }}>Links de afiliada: a Liga ganha uma comissão e você não paga nada a mais.</p>
          </>)}

          <h2>Na Liga</h2>
          <div className="vem">{ATALHOS_APP.map(([to, e, t, d]) => <Link key={t} to={to}><span className="e" aria-hidden>{e}</span><b>{t}</b><span>{d}</span></Link>)}</div>

          <section className="convite">
            <h2>Você tem um negócio?</h2>
            <p>Cadastre o que você faz e apareça para as mães da Liga quando alguém precisar.</p>
            <Link className="botao claro" to="/maes/cadastrar">Cadastrar meu negócio</Link>
          </section>
        </>
    </div>
  );
}
