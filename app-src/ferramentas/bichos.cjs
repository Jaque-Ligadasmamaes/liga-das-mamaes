// Desenha a turma de bichinhos dos joguinhos (SVG por código → webp). Uso: node bichos.cjs <pasta-de-saída>
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const BICHOS = {
  raposa: { pelo: '#EE7F3B', sombra: '#C95F22', claro: '#FFF3E4', orelha: 'ponta', dentro: '#5A2E1C', rabo: 'raposa', pe: '#5A2E1C' },
  urso: { pelo: '#A9714B', sombra: '#855234', claro: '#F0D3B4', orelha: 'redonda', dentro: '#F0B9A0', rabo: 'bolinha', pe: '#855234' },
  coelho: { pelo: '#F6F1EA', sombra: '#D9CFC2', claro: '#FFFFFF', orelha: 'longa', dentro: '#F6B7B7', rabo: 'bolinha', pe: '#D9CFC2' },
  leao: { pelo: '#F7BE52', sombra: '#D99A2B', claro: '#FFF1D0', orelha: 'redonda', dentro: '#C9702B', rabo: 'leao', juba: '#C9702B', pe: '#D99A2B' },
  panda: { pelo: '#FBF8F3', sombra: '#DAD5CD', claro: '#FFFFFF', orelha: 'redonda', dentro: '#2B2F3A', corOrelha: '#2B2F3A', membros: '#2B2F3A', mancha: '#2B2F3A', rabo: 'bolinha', pe: '#2B2F3A' },
};
// [cotovelo, mão] e [joelho, pé]; origem no chão entre os pés, y para cima negativo
const POSES = {
  parado: { cab: [0, -640], bE: [[-190, -330], [-250, -250]], bD: [[190, -330], [250, -250]], pE: [[-80, -130], [-90, -30]], pD: [[80, -130], [90, -30]] },
  acena: { cab: [0, -640], bE: [[-210, -430], [-290, -610]], bD: [[170, -310], [185, -210]], pE: [[-80, -130], [-90, -30]], pD: [[80, -130], [90, -30]] },
  festa: { cab: [0, -690], salto: 60, bE: [[-220, -520], [-280, -720]], bD: [[220, -520], [280, -720]], pE: [[-150, -200], [-90, -90]], pD: [[150, -200], [170, -80]], boca: 'aberta' },
  corre: { cab: [40, -640], lado: 1, bE: [[-190, -390], [-250, -300]], bD: [[190, -330], [290, -400]], pE: [[-130, -180], [-260, -130]], pD: [[130, -190], [140, -40]], bola: [270, -55] },
  chuta: { cab: [-40, -640], lado: 1, bE: [[-220, -400], [-310, -470]], bD: [[150, -330], [230, -270]], pE: [[-90, -140], [-110, -30]], pD: [[130, -230], [290, -190]] },
  goleiro: { cab: [0, -560], baixo: 80, bE: [[-250, -300], [-310, -430]], bD: [[250, -300], [310, -430]], pE: [[-210, -160], [-210, -30]], pD: [[210, -160], [210, -30]], luvas: true },
  arremessa: { cab: [0, -640], olhar: -1, bE: [[-290, -520], [-120, -890]], bD: [[290, -520], [120, -890]], pE: [[-80, -130], [-90, -30]], pD: [[80, -130], [90, -30]], frente: true },
};
const elipse = (x, y, rx, ry, cor, extra = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${cor}" ${extra}/>`;
const membro = (a, b, c, cor, w) => `<path d="M${a} Q${b[0]} ${b[1]} ${c}" fill="none" stroke="${cor}" stroke-width="${w}" stroke-linecap="round"/>`;
const BOLA = (x, y, r = 70) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#fff" stroke="#2B2F3A" stroke-width="6"/><path d="M0 -26 25 -8 15 21 -15 21 -25 -8z" fill="#2B2F3A"/><path d="M0 -26V${-r} M25 -8 ${r * 0.94} -24 M15 21 ${r * 0.6} ${r * 0.8} M-15 21 ${-r * 0.6} ${r * 0.8} M-25 -8 ${-r * 0.94} -24" stroke="#2B2F3A" stroke-width="7"/></g>`;

function cabeca(b, o = {}) {
  const lado = (o.lado || 0) * 34, oy = o.olhar ? -22 : 0; let s = '';
  if (b.juba) for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; s += elipse(Math.cos(a) * 178, Math.sin(a) * 168, 66, 66, i % 2 ? b.juba : '#B35F20'); }
  const co = b.corOrelha || b.pelo;
  for (const k of [-1, 1]) {
    if (b.orelha === 'ponta') s += `<path d="M${k * 60} -140 Q${k * 150} -330 ${k * 188} -290 Q${k * 215} -180 ${k * 176} -60z" fill="${co}"/><path d="M${k * 104} -156 Q${k * 158} -270 ${k * 176} -252 Q${k * 188} -180 ${k * 160} -110z" fill="${b.dentro}"/>`;
    if (b.orelha === 'redonda') s += elipse(k * 142, -148, 74, 74, co) + elipse(k * 142, -146, 42, 42, b.dentro);
    if (b.orelha === 'longa') s += `<g transform="rotate(${k * 13} ${k * 80} -150)">${elipse(k * 80, -270, 52, 160, co)}${elipse(k * 80, -262, 27, 118, b.dentro)}</g>`;
  }
  s += elipse(0, 0, 200, 184, 'url(#pelo)');
  if (b.orelha === 'ponta') s += `<path d="M-198 26 Q-120 40 ${lado} 8 Q120 40 198 26 Q180 186 0 184 Q-180 186 -198 26z" fill="${b.claro}"/>`;
  else s += elipse(lado, 74, 98, 74, b.claro);
  for (const k of [-1, 1]) {
    const x = k * 80 + lado, y = 2 + oy;
    if (b.mancha) s += `<g transform="rotate(${k * 22} ${x} ${y})">${elipse(x, y + 8, 50, 62, b.mancha)}</g>`;
    s += elipse(x, y, 30, 38, b.mancha ? '#fff' : '#fff') + elipse(x + lado * 0.12, y + 3 + oy * 0.3, 23, 31, '#2A1B16') + elipse(x + 9, y - 10, 9, 11, '#fff') + elipse(x - 7, y + 14, 5, 6, '#fff');
    s += `<path d="M${x - 28} ${y - 58} Q${x} ${y - 76} ${x + 28} ${y - 58}" fill="none" stroke="${b.mancha || b.sombra}" stroke-width="11" stroke-linecap="round"/>`;
    s += elipse(k * 136 + lado * 0.6, 62, 30, 19, '#F2857A', 'opacity=".5"');
  }
  s += elipse(lado, 48, 27, 19, '#3A231C') + elipse(lado - 7, 42, 8, 5, '#fff', 'opacity=".6"');
  s += o.boca === 'aberta' ? `<path d="M${lado - 52} 82 Q${lado} 92 ${lado + 52} 82 Q${lado + 44} 148 ${lado} 148 Q${lado - 44} 148 ${lado - 52} 82z" fill="#7A2B2B"/><path d="M${lado - 28} 132 Q${lado} 108 ${lado + 28} 132 Q${lado} 152 ${lado - 28} 132z" fill="#F2857A"/>`
    : `<path d="M${lado} 66V84 M${lado - 44} 88 Q${lado - 20} 118 ${lado} 90 Q${lado + 20} 118 ${lado + 44} 88" fill="none" stroke="#3A231C" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`;
  return s;
}
function rabo(b) {
  if (b.rabo === 'raposa') return `<path d="M-70 -230 Q-260 -190 -290 -330 Q-300 -430 -236 -450 Q-220 -330 -80 -300z" fill="${b.pelo}"/><path d="M-290 -345 Q-300 -430 -236 -450 Q-226 -390 -244 -340z" fill="${b.claro}"/>`;
  if (b.rabo === 'leao') return `<path d="M-90 -220 Q-240 -180 -250 -330" fill="none" stroke="${b.pelo}" stroke-width="26" stroke-linecap="round"/>${elipse(-250, -350, 38, 50, b.juba)}`;
  return elipse(-120, -215, 40, 40, b.sombra);
}
const defs = (b) => `<defs><radialGradient id="pelo" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="${b.claro}" stop-opacity=".0"/><stop offset="0" stop-color="${b.pelo}"/><stop offset=".62" stop-color="${b.pelo}"/><stop offset="1" stop-color="${b.sombra}"/></radialGradient></defs>`;
function corpo(b, pose, roupa) {
  const p = POSES[pose], dy = (p.baixo || 0), alto = -(p.salto || 0), M = b.membros || b.pelo;
  const ombro = -440 + dy, quadril = -215 + dy * 0.6;
  const pe = ([x, y], k) => `<g transform="translate(${x + k * 14 + (p.lado ? 14 : 0)} ${y}) rotate(${y < -100 ? (p.lado ? (x > 0 ? -28 : 40) : k * 12) : 0})">${elipse(0, 8, 74, 40, roupa.tenis)}<path d="M-70 22 Q0 58 70 22" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/></g>`;
  const mao = ([x, y], k) => p.luvas ? `<g transform="translate(${x} ${y}) rotate(${k * 14})"><rect x="-50" y="-62" width="100" height="112" rx="44" fill="#1F4E5F"/><rect x="-50" y="34" width="100" height="26" rx="12" fill="#F2B84B"/><path d="M-20 -50V-8 M8 -54V-10" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/></g>` : elipse(x, y, 43, 43, M);
  const braco = (j, k) => membro([k * 92, ombro + 34], j[0], j[1], M, 62) + mao(j[1], k) + membro([k * 92, ombro + 34], [k * 130, ombro + 60], [(k * 92 + j[0][0]) / 2, (ombro + 34 + j[0][1]) / 2], roupa.camisa, 78);
  const perna = (j, k) => membro([k * 56, quadril], j[0], j[1], M, 74) + pe(j[1], k);
  const tronco = `<rect x="-124" y="${quadril - 40}" width="248" height="106" rx="50" fill="${roupa.calcao}"/>${membro([-56, quadril + 26], [-58, quadril + 46], [-60, quadril + 58], roupa.calcao, 104)}${membro([56, quadril + 26], [58, quadril + 46], [60, quadril + 58], roupa.calcao, 104)}
    <path d="M-104 ${ombro + 10} Q0 ${ombro - 46} 104 ${ombro + 10} Q150 ${quadril - 90} 132 ${quadril + 8} Q0 ${quadril + 46} -132 ${quadril + 8} Q-150 ${quadril - 90} -104 ${ombro + 10}z" fill="${roupa.camisa}"/><path d="M-133 ${quadril - 8} Q0 ${quadril + 30} 133 ${quadril - 8}" fill="none" stroke="${roupa.faixa}" stroke-width="15"/>
    ${roupa.marca ? `<text x="${p.lado ? 20 : 0}" y="${quadril - 38}" font-family="Arial Black, Arial" font-weight="900" font-size="104" text-anchor="middle" fill="${roupa.faixa}">${roupa.marca}</text>` : ''}`;
  const cab = `<g transform="translate(${p.cab[0]} ${p.cab[1]}) scale(1.04)">${cabeca(b, p)}</g>`;
  const bracos = braco(p.bE, -1) + braco(p.bD, 1);
  return `<g transform="translate(0 ${alto})">${rabo(b)}${perna(p.pE, -1)}${perna(p.pD, 1)}${p.frente ? '' : braco(p.bE, -1) + (p.lado ? '' : braco(p.bD, 1))}${tronco}${p.lado ? braco(p.bD, 1) : ''}${cab}${p.frente ? bracos : ''}</g>${p.bola ? BOLA(...p.bola) : ''}`;
}
const R = {
  craque: { camisa: '#E8746A', calcao: '#1F4E5F', faixa: '#FFF6EE', tenis: '#F2B84B', marca: '7' },
  gol: { camisa: '#3FA66B', calcao: '#22343B', faixa: '#F2B84B', tenis: '#E8746A', marca: '1' },
  azul: { camisa: '#4FA3C7', calcao: '#F2B84B', faixa: '#FFF6EE', tenis: '#E8746A' },
  amarelo: { camisa: '#F2B84B', calcao: '#1F4E5F', faixa: '#fff', tenis: '#E8746A' },
  roxo: { camisa: '#8C6FC2', calcao: '#22343B', faixa: '#F2B84B', tenis: '#F2B84B' },
};
const SAIDA = [
  ['raposa-parada', 'raposa', 'parado', R.craque], ['raposa-corre', 'raposa', 'corre', R.craque], ['raposa-chuta', 'raposa', 'chuta', R.craque], ['raposa-festa', 'raposa', 'festa', R.craque],
  ['urso-goleiro', 'urso', 'goleiro', R.gol], ['urso-parado', 'urso', 'parado', R.gol], ['coelho-acena', 'coelho', 'acena', R.azul], ['coelho-festa', 'coelho', 'festa', R.azul],
  ['leao-parado', 'leao', 'parado', R.roxo], ['leao-arremessa', 'leao', 'arremessa', { ...R.roxo, marca: '3' }], ['leao-festa', 'leao', 'festa', { ...R.roxo, marca: '3' }], ['panda-parado', 'panda', 'parado', R.amarelo],
  ...Object.keys(BICHOS).map((b) => [`${b}-cabeca`, b, null]),
];
(async () => {
  const pasta = path.resolve(process.argv[2]); fs.mkdirSync(pasta, { recursive: true });
  const nav = await chromium.launch(); const p = await nav.newPage();
  for (const [nome, bicho, pose, roupa] of SAIDA) {
    const b = BICHOS[bicho]; const g = pose ? corpo(b, pose, roupa) : cabeca(b);
    const url = await p.evaluate(async ({ g, d, alvo }) => {
      document.body.innerHTML = `<svg id="s" xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="-600 -1100 1200 1200">${d}<g id="g">${g}</g></svg>`;
      const c = document.querySelector('#g').getBBox({ stroke: true }), f = 14, x = c.x - f - 22, y = c.y - f, w = c.width + 2 * f + 44, h = c.height + 2 * f, k = alvo / Math.max(w, h);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * k)}" height="${Math.round(h * k)}" viewBox="${x} ${y} ${w} ${h}">${d}${g}</svg>`;
      const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await im.decode();
      const t = document.createElement('canvas'); t.width = im.width; t.height = im.height; t.getContext('2d').drawImage(im, 0, 0);
      return t.toDataURL('image/webp', 0.86);
    }, { g, d: defs(b), alvo: pose ? 760 : 320 });
    fs.writeFileSync(path.join(pasta, nome + '.webp'), Buffer.from(url.split(',')[1], 'base64'));
  }
  await nav.close();
})();
