// Personagem da assistente. Para trocar o desenho, troque só as duas imagens.
import acenando from './imagens/assistente-acenando.webp';
import rosto from './imagens/assistente-rosto.webp';

export default function Figura({ acena = false }) {
  return acena
    ? <img className="figura-acena" src={acenando} alt="" width="420" height="480" />
    : <img className="figura" src={rosto} alt="" width="192" height="192" />;
}
