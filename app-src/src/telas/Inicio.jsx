import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { listarNegocios, listarLugares, listarAchadinhos } from '../dados.js';
import { buscarFlex } from '../lib/texto.js';
import { useLista, LinhaNegocio, CartaoLugar, Vazio, AvisoOffline } from '../comuns.jsx';
import { Lupa } from '../icones.jsx';
import { CartaoOferta } from './Achadinhos.jsx';
import { useSessao } from '../sessao.jsx';

const ATALHOS = ['Pediatra', 'Festa infantil', 'Escola', 'Bolo', 'Fotógrafa'];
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
  const negs = useMemo(() => (termo.trim() ? buscarFlex(neg.itens, termo, ['nome', 'categoria', 'descricao', 'cidade']) : []), [termo, neg.itens]);
  const lugs = useMemo(() => (termo.trim() ? buscarFlex(lug.itens, termo, ['nome', 'tipo', 'descricao', 'cidade', 'comodidades']) : []), [termo, lug.itens]);

  return (
    <div className="tela">
      <div className="marca"><img src="icone-192.png" alt="" />Liga das Mamães
        <Link className="conta" to={sessao?.usuario ? '/mais' : '/entrar'}>{sessao?.membra ? `Oi, ${sessao.membra.nome.split(' ')[0]}` : 'Entrar'}</Link></div>
      <AvisoOffline ativo={neg.offline} />
      <section className="heroi">
        <h1>Precisa de quê?</h1>
        <label className="busca">
          <Lupa />
          <input type="search" enterKeyHint="search" placeholder="Pediatra, bolo, festa, escola…" value={termo} onChange={(e) => setTermo(e.target.value)} aria-label="Buscar na Liga" />
        </label>
        <div className="atalhos">{ATALHOS.map((a) => <button key={a} onClick={() => setTermo(a)}>{a}</button>)}</div>
      </section>

      {termo.trim() ? (
        <>
          <h2>Mães e negócios</h2>
          {negs.length ? <div className="lista">{negs.slice(0, 12).map((n) => <LinhaNegocio key={n.id} n={n} onClick={() => navegar('/maes/' + n.id)} />)}</div>
            : <Vazio emoji="🔎" titulo="Ninguém com esse nome ainda">Pergunte no grupo da Liga e, quando achar, cadastre aqui para a próxima mãe.</Vazio>}
          {lugs.length > 0 && (<><h2>Lugares</h2><div className="carrossel">{lugs.map((l) => <CartaoLugar key={l.id} l={l} onClick={() => navegar('/lugares/' + l.id)} />)}</div></>)}
        </>
      ) : (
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
      )}
    </div>
  );
}
