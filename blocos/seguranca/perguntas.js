/* O SQP com todas as perguntas do formulário antigo (pedido 715). A lista vem no pacote do servidor (perguntasSqp), para
   mudar sem versão nova do app; sem ela (servidor anterior, ou SEG-18 ainda fechada para a pessoa) a tela é a de quatro
   etapas de sempre. As regras daqui repetem as do servidor (regras/sqp_formulario.mts): sem sinal não há quem confira, e
   um registro com resposta faltando voltaria recusado horas depois, com o inspetor já longe da equipe.
   As funções de regra não tocam na tela: o perguntas.teste.js roda no Node. */
'use strict';
var SQP_OUTRO = '__outro';
var SQP_ETAPAS_COMPLETAS = [
  { id: 'equipe', nome: 'Equipe e local', secoes: ['Quem, onde e quando'] },
  { id: 'antes', nome: 'Antes de começar', secoes: ['Antes de começar'] },
  { id: 'local', nome: 'Segurança no local', secoes: ['Segurança no local'] },
  { id: 'execucao', nome: '5 Regras de Ouro e execução', secoes: ['5 Regras de Ouro', 'Execução'] },
  { id: 'irr', nome: 'Irregularidades', secoes: ['Irregularidade'] },
  { id: 'qualidade', nome: 'Perdas e qualidade', secoes: ['Perdas e qualidade'] },
  { id: 'fotos', nome: 'Fotos da inspeção', secoes: [] },
  { id: 'revisar', nome: 'Revisar e enviar', secoes: [] }
];

/* As perguntas que vão em `respostas`: as que têm `onde` já são campos da inspeção ou de cada irregularidade. */
function sqpDaEtapa(lista, etapa) {
  return (lista || []).filter(function (p) { return !p.onde && etapa.secoes.indexOf(p.sec) >= 0; });
}
function sqpApareceu(p, r) { return !p.quando || r[p.quando.k] === p.quando.v; }
/* O valor como o servidor quer: o "outro" vira o texto escrito. Em branco é "". */
function sqpValor(p, r, outro) {
  var v = r[p.k], escrito = String((outro || {})[p.k] || '').trim();
  if (p.tipo === 'varios') {
    var l = (v || []).map(function (x) { return x === SQP_OUTRO ? escrito : x; }).filter(Boolean);
    return l.length ? l : '';
  }
  if (v === SQP_OUTRO) return escrito;
  return String(v === undefined || v === null ? '' : v).trim();
}
function sqpRespostasDe(lista, r, outro) {
  var saida = {};
  (lista || []).forEach(function (p) {
    if (p.onde || !sqpApareceu(p, r)) return;
    var v = sqpValor(p, r, outro);
    if (v !== '') saida[p.k] = v;
    if (p.obs && String(r[p.obs] || '').trim()) saida[p.obs] = String(r[p.obs]).trim();
  });
  return saida;
}
/* A primeira pergunta obrigatória sem resposta, ou null. */
function sqpPrimeiraSemResposta(perguntas, r, outro) {
  var i;
  for (i = 0; i < perguntas.length; i++) {
    var p = perguntas[i];
    if (p.opcional || !sqpApareceu(p, r)) continue;
    var escolheuOutro = p.tipo === 'varios' ? (r[p.k] || []).indexOf(SQP_OUTRO) >= 0 : r[p.k] === SQP_OUTRO;
    if (sqpValor(p, r, outro) === '' || (escolheuOutro && !String((outro || {})[p.k] || '').trim())) return p;
  }
  return null;
}
function sqpFaltaNaIrregularidade(q) {
  q = q || {};
  var f = [];
  if (!(q.AP || []).length) f.push('classificar');
  if (!q.AS) f.push('dizer se foi solucionada');
  if (!q.AU) f.push('dizer se é passível de penalização');
  return f;
}

/* ---------- o desenho ---------- */
function sqpPergunta(lista, k) { return (lista || []).filter(function (p) { return p.k === k; })[0]; }
function sqpChips(acao, k, opcoes, marcadas) {
  return '<div class="seg-chips">' + opcoes.map(function (o) {
    var ativo = marcadas.indexOf(o[0]) >= 0;
    return '<button type="button" class="chip' + (ativo ? ' ativo' : '') + '" aria-pressed="' + ativo + '" data-acao="' + acao + '" data-k="' + h(k) + '" data-v="' + h(o[0]) + '">' + h(o[1]) + '</button>';
  }).join('') + '</div>';
}
function sqpCampoDaPergunta(p, f) {
  var r = f.r, v = r[p.k], html = '<div class="seg-pergunta"><p><b>' + h(p.p) + '</b>' + (p.opcional ? ' <span class="seg-sub">(se quiser)</span>' : '') + '</p>';
  if (p.tipo === 'texto') html += '<div class="campo"><textarea rows="2" maxlength="500" aria-label="' + h(p.p) + '" data-resp="' + h(p.k) + '">' + h(v || '') + '</textarea></div>';
  else if (p.tipo === 'arquivo') {
    html += v ? '<span class="chip seg-ok">Foto anexada ✓ <button type="button" class="link-texto" data-acao="respTirarFoto" data-k="' + h(p.k) + '">tirar</button></span>'
      : '<button type="button" class="btn secundario auto" data-acao="respFoto" data-k="' + h(p.k) + '">Anexar foto</button>';
  } else {
    var opcoes = p.op.map(function (o) { return [o, o]; }).concat(p.outro ? [[SQP_OUTRO, 'Outro']] : []);
    var marcadas = p.tipo === 'varios' ? (v || []) : [v];
    html += sqpChips(p.tipo === 'varios' ? 'respVarios' : 'respUm', p.k, opcoes, marcadas);
    if (marcadas.indexOf(SQP_OUTRO) >= 0) html += '<div class="campo"><label>' + h(p.outro) + '</label><input maxlength="500" data-outro="' + h(p.k) + '" value="' + h(f.o[p.k] || '') + '"></div>';
    if (p.obs) html += '<div class="campo"><label>Observação (se quiser)</label><input maxlength="500" data-resp="' + h(p.obs) + '" value="' + h(r[p.obs] || '') + '"></div>';
  }
  return html + '</div>';
}
function sqpCartaoDaEtapa(perguntas, f) {
  var visiveis = perguntas.filter(function (p) { return sqpApareceu(p, f.r); });
  return visiveis.length ? '<div class="cartao">' + visiveis.map(function (p) { return sqpCampoDaPergunta(p, f); }).join('') + '</div>' : '';
}
/* As três perguntas de cada irregularidade (classificação, solucionada, penalização), dentro do formulário dela. */
function sqpPerguntasDaIrregularidade(lista, q) {
  return ['AP', 'AS', 'AU'].map(function (k) {
    var p = sqpPergunta(lista, k), varios = p.tipo === 'varios';
    return '<div class="seg-pergunta"><p><b>' + h(p.p) + '</b></p>' + sqpChips(varios ? 'irrVarios' : 'irrUm', k, p.op.map(function (o) { return [o, o]; }), varios ? (q[k] || []) : [q[k]]) + '</div>';
  }).join('');
}
