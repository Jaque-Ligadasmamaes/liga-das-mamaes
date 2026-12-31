import { useEffect, useState } from 'react';
import { emojiCategoria, COMODIDADES, TIPOS_LUGAR } from './dados.js';
import { safeUrl } from './lib/texto.js';

export function useLista(fn) {
  const [estado, setEstado] = useState({ itens: [], carregando: true, offline: false });
  useEffect(() => { let vivo = true; fn().then((r) => vivo && setEstado({ ...r, carregando: false })); return () => { vivo = false; }; }, [fn]);
  return estado;
}

export const brl = (v) => (v == null ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));

export function Avatar({ foto, emoji }) {
  const src = safeUrl(foto);
  return <div className="avatar">{src ? <img src={src} alt="" loading="lazy" /> : emoji}</div>;
}

export function LinhaNegocio({ n, onClick }) {
  return (
    <button className="linha" onClick={onClick}>
      <Avatar foto={n.foto_url} emoji={emojiCategoria(n.categoria)} />
      <div className="info">
        <h3>{n.nome}{n.de_mae && <span className="selo">mãe da Liga</span>}{n.plano !== 'gratis' && n.plano && <span className="selo ouro">parceira</span>}</h3>
        <p>{[n.categoria, n.cidade].filter(Boolean).join(', ')}</p>
      </div>
    </button>
  );
}

export const tipoLugar = (t) => TIPOS_LUGAR.find(([k]) => k === t) || TIPOS_LUGAR[3];
export const comodidade = (c) => COMODIDADES.find(([k]) => k === c);

export function CartaoLugar({ l, onClick, maes }) {
  return (
    <button className="lugar" onClick={onClick}>
      <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="tipo" aria-hidden>{tipoLugar(l.tipo)[2]}</span>{maes >= 2 && <span className="contador">{maes} mães da Liga aqui</span>}</span>
      <h3>{l.nome}{l.parceiro && <span className="selo ouro">parceiro</span>}</h3>
      <span className="peq">{[tipoLugar(l.tipo)[1].replace(/s$/, ''), l.cidade].filter(Boolean).join(', ')}</span>
      <div className="icones">{(l.comodidades || []).slice(0, 3).map((c) => comodidade(c) && <span key={c}>{comodidade(c)[2]} {comodidade(c)[1]}</span>)}</div>
    </button>
  );
}

export function Vazio({ emoji, titulo, children }) {
  return <div className="vazio"><div className="e" aria-hidden>{emoji}</div><h3>{titulo}</h3><div className="sub" style={{ marginTop: 6 }}>{children}</div></div>;
}

export function AvisoOffline({ ativo }) {
  return ativo ? <div className="aviso" role="status">Sem internet agora. Mostrando o que ficou salvo no celular.</div> : null;
}
