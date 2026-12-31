// A assistente da Liga: regras simples, sem IA e sem rede. Responde só com o que já está no app.
import { normalizar } from './texto.js';

const VAZIAS = new Set(('a o as os um uma uns umas de do da dos das em no na nos nas por para pra pro com sem e ou que qual quais quem onde quando como ' +
  'tem ter tenho temos ha me meu minha meus minhas eu voce voces ele ela alguem algum alguma algo bom boa bons boas melhor legal ' +
  'preciso precisa precisando quero queria gostaria procuro procurando busco indicacao indicacoes indica indicar indiquem conhece conhecem sabe sabem ' +
  'filho filha filhos filhas crianca criancas bebe nenem hoje amanha agora aqui perto ir levar fazer favor oi ola bom dia tarde noite liga app ' +
  'contato telefone numero whatsapp horario horarios endereco aberto abre faz fazem servico servicos profissional profissionais').split(' '));

const SINONIMOS = { oculos: ['otica'], dentista: ['odonto', 'odontologia'], pediatra: ['pediatria'], fotografo: ['fotografia'], fotografa: ['fotografia'], psicologo: ['psicologia'], psicologa: ['psicologia'], fono: ['fonoaudiologia'], doceira: ['doces', 'bolo'], confeiteira: ['bolo', 'doces'] };
const raiz = (p) => (p.length > 5 ? p.slice(0, Math.max(5, p.length - 2)) : p.length > 3 ? p.replace(/s$/, '') : p);
export const palavras = (t) => normalizar(t).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((p) => p.length > 1 && !VAZIAS.has(p));
const tem = (texto, lista) => { const t = ` ${normalizar(texto).replace(/[^a-z0-9 ]/g, ' ')}`; return lista.some((p) => t.includes(' ' + p)); };

// Ordena pelo número de palavras encontradas; palavra só conta no começo ("ovo" não acha "novo").
export function procurar(itens, termos, campos) {
  if (!termos.length) return [];
  return (itens || []).map((it) => {
    const alvo = ' ' + normalizar(campos.map((c) => [].concat(it[c] ?? '').join(' ')).join(' ')).replace(/[^a-z0-9 ]/g, ' ');
    return [termos.filter((t) => alvo.includes(' ' + raiz(t))).length, it];
  }).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).map(([, it]) => it);
}

const AMPLAS = [
  [['escola', 'bercario', 'creche'], 'Escolas e berçários'], [['saude', 'medico', 'medica', 'clinica'], 'Saúde'], [['convenio', 'plano de saude'], 'Convênios'],
  [['festa', 'aniversario', 'buffet'], 'Festas e buffets'], [['foto'], 'Fotografia'], [['comida', 'marmita'], 'Alimentação'],
  [['roupa', 'enxoval', 'moda'], 'Moda e enxoval'], [['beleza', 'cabeleireir', 'manicure', 'unha'], 'Beleza e bem-estar'],
  [['natacao', 'bale', 'futebol', 'atividade'], 'Atividades infantis'], [['faxina', 'diarista', 'eletricista', 'encanador'], 'Casa e serviços'],
];
const COMOD = [[['brinquedoteca'], 'brinquedoteca'], [['trocador', 'trocar fralda'], 'trocador'], [['cardapio kids', 'cardapio infantil'], 'cardapio_kids'], [['ar livre', 'area externa'], 'area_externa'],
  [['cadeirao'], 'cadeirao'], [['acessivel', 'com carrinho'], 'acessivel'], [['estacionamento'], 'estacionamento'], [['monitor'], 'monitor']];

const URGENTE = ['engasg', 'convuls', 'desmai', 'desacordad', 'inconsciente', 'nao respira', 'nao esta respirando', 'nao consegue respirar', 'falta de ar', 'bebeu veneno', 'intoxica', 'emergencia', 'samu', 'afog'];
const APOIO = ['me matar', 'suicid', 'quero morrer', 'vontade de morrer', 'nao quero mais viver', 'me machucar', 'acabar com a minha vida', 'tirar minha vida', 'tirar a minha vida'];
const VIOLENCIA = ['me bate', 'me bateu', 'me agride', 'me agrediu', 'violencia domestica', 'me ameaca', 'me ameacou', 'abuso sexual', 'abusou'];
const SINTOMA = ['febre', 'tosse', 'vomit', 'diarreia', 'dor ', 'dores', 'dose', 'dosagem', 'dipirona', 'paracetamol', 'ibuprofeno', 'antibiotico', 'alergia', 'manchas', 'catarro', 'doente', 'gripe', 'resfriad', 'virose', 'nao mama', 'refluxo'];

const nada = (fala, acoes = []) => ({ fala, negocios: [], lugares: [], eventos: [], ofertas: [], perguntas: [], acoes });
const perguntar = (texto) => ({ rotulo: 'Perguntar para as mães', para: '/perguntas?nova=' + encodeURIComponent(texto.trim().slice(0, 600)) });

export function responder(texto, dados = {}, agora = new Date()) {
  const t = normalizar(texto);
  if (!t) return nada('Me conta o que você precisa. Pode ser um serviço, um lugar para ir ou uma ideia para a escola.');

  if (tem(t, APOIO)) return nada('Sinto muito que você esteja passando por isso. Você não precisa enfrentar sozinha. O CVV atende de graça, 24 horas, pelo telefone 188. Se houver perigo agora, ligue para o SAMU, 192.',
    [{ rotulo: 'Ligar para o CVV, 188', tel: '188' }, { rotulo: 'Ligar para o SAMU, 192', tel: '192' }]);
  if (tem(t, VIOLENCIA)) return nada('Isso é sério e não é culpa sua. A Central de Atendimento à Mulher, no 180, orienta de graça, 24 horas. Se houver perigo agora, ligue para a Polícia Militar, 190. Para violência contra criança, o Disque 100 também atende.',
    [{ rotulo: 'Ligar para o 180', tel: '180' }, { rotulo: 'Ligar para o 190', tel: '190' }, { rotulo: 'Ligar para o Disque 100', tel: '100' }]);
  if (tem(t, URGENTE)) return nada('Se é uma emergência, ligue agora para o SAMU, 192. Eles orientam por telefone enquanto a ajuda chega.',
    [{ rotulo: 'Ligar para o SAMU, 192', tel: '192' }, { rotulo: 'Ligar para os Bombeiros, 193', tel: '193' }]);

  if (/^(oi+|ola|bom dia|boa tarde|boa noite|e ai)[ !.,?]*$/.test(t)) return nada('Oi! Que bom ter você aqui. O que você precisa hoje?');
  if (/^(muito )?(obrigad[ao]|valeu|brigad[ao])/.test(t)) return nada('Imagina! Quando precisar, é só chamar.');
  if (tem(t, ['voce e a jaque', 'voce e um robo', 'quem e voce', 'falar com a jaque'])) return nada('Sou a assistente virtual da Liga, não uma pessoa. Eu procuro nas indicações das mães e no que está no app.');

  const termos = palavras(t);
  if (tem(t, SINTOMA)) {
    const r = nada('Sobre sintomas e remédios eu não posso orientar. Fale com o pediatra ou com o posto de saúde. Se piorar rápido ou você sentir que é grave, ligue 192.', [{ rotulo: 'Ligar para o SAMU, 192', tel: '192' }]);
    r.negocios = procurar(dados.negocios, ['pediatra', 'medico', 'medica', 'clinica'], ['nome', 'descricao']).slice(0, 5);
    if (r.negocios.length) r.fala += ' Estas são as indicações da Liga:';
    return r;
  }

  if (tem(t, ['lembrete', 'lembrar', 'vacina', 'minhas consultas', 'marcar consulta', 'agendar consulta', 'documento', 'certidao', 'carteirinha', 'caderneta', 'remedio']))
    return nada('Isso você organiza na Minha Família: consultas, vacinas, remédios e documentos ficam no seu próprio Google.', [{ rotulo: 'Abrir Minha Família', para: '/familia' }]);
  if (tem(t, ['receita', 'papinha', 'papa ', 'lancheira', 'lanche', 'introducao alimentar']))
    return nada('Tem receitinhas por idade, com os alergênicos marcados, nas Ideias da Liga.', [{ rotulo: 'Ver receitinhas', para: '/ideias?tipo=receita' }, perguntar(texto)]);
  if (tem(t, ['cabelo maluco', 'fantasia', 'maquete', 'trabalho da escola', 'trabalho de escola']))
    return nada('Para salvar a noite antes da escola, olha as Ideias da Liga.', [{ rotulo: 'Ver ideias para a escola', para: '/ideias?tipo=escola' }, perguntar(texto)]);
  if (tem(t, ['video', 'desenho', 'joguinho', 'jogo'])) return nada('No Cantinho Kids tem vídeos escolhidos pela Jaque e joguinhos sem anúncio.', [{ rotulo: 'Abrir Cantinho Kids', para: '/kids' }]);

  if (tem(t, ['desconto', 'cupom', 'cupons', 'oferta', 'promocao', 'achadinho'])) {
    const lista = (dados.achadinhos || []).filter((o) => !/^\[teste\]|\(exemplo\)/i.test(o.titulo));
    const achou = procurar(lista, termos, ['titulo', 'descricao', 'categoria', 'loja']);
    const r = nada(lista.length ? 'Separei dos Achadinhos. São links de afiliada: a Liga ganha uma comissão e você não paga nada a mais.' : 'Ainda não tem oferta nova hoje.', [{ rotulo: 'Ver Achadinhos', para: '/achadinhos' }]);
    r.ofertas = (achou.length ? achou : lista).slice(0, 4);
    return r;
  }

  if (tem(t, ['evento', 'agenda', 'encontro', 'feira', 'programacao'])) {
    const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    const r = nada('', [{ rotulo: 'Ver o Bora junto', para: '/role?aba=bora' }]);
    r.eventos = (dados.eventos || []).filter((e) => !e.data || e.data >= hoje).sort((a, b) => (a.data || '9').localeCompare(b.data || '9')).slice(0, 4);
    r.fala = r.eventos.length ? 'Olha o que vem por aí na Liga:' : 'Não tem encontro marcado ainda. Que tal chamar as mães para um passeio?';
    return r;
  }

  const comod = COMOD.filter(([ps]) => tem(t, ps)).map(([, c]) => c);
  const tipo = tem(t, ['restaurante', 'almoc', 'jantar', 'pizzaria', 'onde comer', 'lugar para comer']) ? 'restaurante' : tem(t, ['parque', 'praca', 'ar livre']) ? 'parque' : tem(t, ['espaco kids', 'playground', 'buffet kids']) ? 'espaco' : '';
  if (tipo || comod.length || tem(t, ['lugar', 'lugares', 'passeio', 'passear', 'sair'])) {
    const cid = (l) => l.cidade && t.includes(normalizar(l.cidade));
    const lugares = dados.lugares || [];
    const naCidade = lugares.some(cid) ? lugares.filter(cid) : lugares;
    const r = nada('', []);
    r.lugares = naCidade.filter((l) => (!tipo || l.tipo === tipo) && comod.every((c) => (l.comodidades || []).includes(c))).slice(0, 6);
    if (tipo === 'restaurante') r.negocios = procurar(dados.negocios, ['restaurante', 'pizzaria'], ['nome', 'descricao']).slice(0, 3);
    const achou = r.lugares.length + r.negocios.length;
    r.fala = achou ? 'Olha o que tem na Liga. Confirme o horário com o lugar antes de sair:' : 'O guia ainda não tem um lugar assim. Pergunte para as mães ou indique um que você conhece.';
    r.acoes = achou ? [{ rotulo: 'Ver todos os lugares', para: '/role' }] : [perguntar(texto), { rotulo: 'Indicar um lugar', para: '/lugares/sugerir' }];
    return r;
  }

  const cidades = new Set((dados.negocios || []).flatMap((n) => normalizar(n.cidade).split(' ')));
  const uteis = termos.filter((p) => !cidades.has(p));
  const r = nada('');
  r.negocios = procurar(dados.negocios, uteis.flatMap((p) => [p, ...(SINONIMOS[p] || [])]), ['nome', 'descricao']);
  const ampla = AMPLAS.find(([ps]) => tem(t, ps));
  if (ampla) r.negocios = [...new Set([...r.negocios, ...(dados.negocios || []).filter((n) => n.categoria === ampla[1])])];
  r.negocios = r.negocios.slice(0, 6);
  r.lugares = procurar(dados.lugares, uteis, ['nome', 'descricao']).slice(0, 4);
  r.perguntas = procurar(dados.perguntas, uteis, ['texto']).slice(0, 3);
  const n = r.negocios.length + r.lugares.length;
  if (n) r.fala = n === 1 ? 'Achei uma opção na Liga:' : `Achei ${n} opções na Liga:`;
  else if (r.perguntas.length) r.fala = 'Não tem indicação cadastrada, mas as mães já conversaram sobre isso:';
  else r.fala = 'Ainda não tem isso na Liga. Pergunte para as mães: quem já passou por isso responde.';
  r.acoes = [perguntar(texto)];
  if (!n) r.acoes.push({ rotulo: 'Ver Quem faz', para: '/maes' });
  return r;
}
