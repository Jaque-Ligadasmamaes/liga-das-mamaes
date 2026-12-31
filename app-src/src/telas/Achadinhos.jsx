import { listarAchadinhos, registrarClique } from '../dados.js';
import { safeUrl } from '../lib/texto.js';
import { useLista, brl, Vazio, AvisoOffline } from '../comuns.jsx';

export function CartaoOferta({ o }) {
  const link = safeUrl(o.link);
  const foto = safeUrl(o.imagem_url);
  return (
    <a className="oferta" href={link || undefined} target="_blank" rel="noopener sponsored" onClick={() => registrarClique('achadinho', o.id)}>
      <div className="foto">{foto ? <img src={foto} alt="" loading="lazy" /> : '🎁'}</div>
      <div className="txt">
        <h3>{o.titulo}</h3>
        {o.preco != null && <div className="preco">{brl(o.preco)}{o.preco_antigo > o.preco && <s>{brl(o.preco_antigo)}</s>}</div>}
        {o.cupom && <span className="cupom">Cupom {o.cupom}</span>}
        {o.loja && <span className="peq">{o.loja}</span>}
      </div>
    </a>
  );
}

export default function Achadinhos() {
  const ach = useLista(listarAchadinhos);
  return (
    <div className="tela">
      <h1>Achadinhos</h1>
      <p className="sub">Ofertas e cupons escolhidos a dedo pela Jaque. A Liga ganha uma comissão e você não paga nada a mais.</p>
      <AvisoOffline ativo={ach.offline} />
      <div style={{ marginTop: 14 }}>
        {ach.carregando ? <p className="sub">Carregando…</p>
          : ach.itens.length ? <div className="grade-ofertas">{ach.itens.map((o) => <CartaoOferta key={o.id} o={o} />)}</div>
          : <Vazio emoji="🎁" titulo="Sem achadinhos hoje">Volte amanhã: toda semana entram ofertas novas.</Vazio>}
      </div>
    </div>
  );
}
