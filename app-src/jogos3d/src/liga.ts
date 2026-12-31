// Porta de entrada dos dois jogos de carrinho no app da Liga: ?jogo=kart ou ?jogo=blocos.
import * as THREE from 'three';
import './ui/kit.css';
import './liga.css';
import { createRaceAudio } from './audio/engine';
import { createAudioHub } from './audio/hub';
import { prefersReducedMotion, readDeviceHints, resolveTier } from './core/quality';
import { buildStandIn } from './kart/driver';
import { buildKart, kartMaterials } from './kart/kartModel';
import { LOOKS, type DriverId } from './kart/look';
import { KartRun } from './kart/run';
import type { KartTrackId } from './kart/tracks';
import { SmashRun } from './smash/run';
import { installKit } from './ui/kit';
import { applyView } from './ui/view';

const el = (id: string): HTMLElement => document.getElementById(id)!;
const app = el('app'), menu = el('menu'), aviso = el('aviso'), ui = el('race-ui');
const jogo = new URLSearchParams(location.search).get('jogo') === 'blocos' ? 'blocos' : 'kart';
const tier = resolveTier('auto', readDeviceHints());
const hub = createAudioHub(0.8);
installKit(app);

const PISTAS: Array<[KartTrackId, string, string, string]> = [
  ['room', '🧸', 'Quarto', '#FDE3DF'], ['garden', '🌳', 'Quintal', '#E4F4E5'],
  ['beach', '🏖️', 'Praia', '#FCEBC4'], ['night', '🌙', 'Noite', '#DCEFF5'],
];
const CORES: Array<[DriverId, string]> = [['raio', 'vermelho'], ['pipa', 'azul'], ['coroa', 'preto'], ['flor', 'creme']];
let pista: KartTrackId = 'room', cor: DriverId = 'raio', partidas = Date.now() % 997;
let atual: KartRun | SmashRun | null = null;

function desenharMenu(): void {
  const kart = jogo === 'kart';
  menu.innerHTML = `<h1>${kart ? 'Corrida de kart' : 'Derruba tudo!'}</h1>
    <p>${kart ? 'O kart anda sozinho: é só virar para os lados. No presente tem surpresa!' : 'Acelere e derrube as torres de brinquedo. Vire para os lados e segure o turbo.'}</p>
    ${kart ? `<section><h2>Onde vai ser a corrida?</h2><div class="pistas">${PISTAS.map(([id, e, n, c]) => `<button data-p="${id}" aria-pressed="${id === pista}" style="background:${c}"><span aria-hidden="true">${e}</span>${n}</button>`).join('')}</div></section>` : ''}
    <section><h2>Qual é o seu carrinho?</h2><div class="cores">${CORES.map(([id, n]) => `<button data-c="${id}" aria-label="${n}" aria-pressed="${id === cor}" style="background:linear-gradient(135deg, ${LOOKS[id].kart} 62%, ${LOOKS[id].kartTrim} 62%)"></button>`).join('')}</div></section>
    <button class="ir">Jogar</button>`;
}
menu.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  if (b.dataset.p) { pista = b.dataset.p as KartTrackId; desenharMenu(); }
  else if (b.dataset.c) { cor = b.dataset.c as DriverId; desenharMenu(); }
  else { hub.unlock(); void jogar(); }
});

/** O carrinho do jogo de derrubar: o mesmo kart, no tamanho que as torres pedem, sempre voltado para a frente. */
function carrinho(): THREE.Object3D {
  const m = kartMaterials(tier.tier === 'top');
  const corpo = buildKart(LOOKS[cor], m);
  corpo.seat.add(buildStandIn(cor, m));
  corpo.group.scale.setScalar(1.35);
  const g = new THREE.Group(); g.add(corpo.group);
  return g;
}
function telaNova(): HTMLCanvasElement {
  const velha = el('race'), nova = document.createElement('canvas');
  nova.id = 'race'; velha.replaceWith(nova);
  return nova;
}
async function jogar(): Promise<void> {
  menu.hidden = true;
  const deitar = applyView(app).rotated;
  aviso.innerHTML = deitar ? '<i></i>Vire o celular de lado' : 'Preparando…';
  aviso.hidden = false;
  await new Promise((r) => setTimeout(r, deitar ? 1700 : 60));
  const comum = {
    canvas: telaNova(), uiRoot: ui, tier, volume: 0.8, reducedMotion: prefersReducedMotion(),
    makeAudio: () => createRaceAudio(1, undefined, { shared: hub, engine: { character: 'kart', turbo: false }, lite: tier.tier === 'lite' }),
    seed: ++partidas * 17 + 3, onFinish() {}, onExit: voltar,
  };
  const toque = navigator.maxTouchPoints > 0;
  try {
    atual = jogo === 'kart'
      ? new KartRun({ ...comum, driver: cor, track: pista, touch: tier.tier === 'lite' || toque, loadDriver: () => Promise.resolve(null) })
      : new SmashRun({ ...comum, playerCar: carrinho(), assist: tier.tier === 'lite' || toque });
    if (atual instanceof SmashRun) await atual.ready;
    app.classList.add('on');
    medir(); atual.start();
    aviso.hidden = true;
  } catch (err) {
    console.error(err); voltar();
    aviso.textContent = 'Este aparelho não conseguiu abrir o jogo. Escolha outro joguinho.'; aviso.hidden = false;
  }
}
function voltar(): void {
  const r = atual; atual = null;
  setTimeout(() => { r?.dispose(); ui.replaceChildren(); }, 0);
  app.classList.remove('on'); aviso.hidden = true; menu.hidden = false;
}
const medir = (): void => { const v = applyView(app); atual?.resize(v.w, v.h); };
addEventListener('resize', medir);
document.addEventListener('visibilitychange', () => {
  hub.setHidden(document.hidden);
  if (document.hidden) atual?.pause(); else atual?.resume();
});
addEventListener('pagehide', () => atual?.dispose());
document.addEventListener('contextmenu', (e) => e.preventDefault());
applyView(app); desenharMenu();
if (new URLSearchParams(location.search).has('teste')) Object.assign(window, { corrida: () => atual });
