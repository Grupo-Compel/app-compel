/* notificacao.js — a notificação no aparelho (casca 1.34.0; pedidos 370 e 753).
 *
 * O contrato é o do Núcleo: `chaveDaNotificacao`, `inscreverNotificacao` e `cancelarNotificacao`, todas com a sessão.
 * Enquanto o login responder que não está ligado, nada aparece na tela.
 *
 * Decisão do Dalton (24/12/2026): o convite fica no Início e VOLTA A CADA SEMANA até a pessoa ativar. Depois do
 * "Agora não", o botão continua em Avisos.
 *
 * A inscrição é do APARELHO, e o celular pode ser de mais de uma pessoa: só continua inscrito quem tocou em ativar.
 * "Trocar de pessoa" e "Tirar meus dados" desfazem a inscrição, para o aviso de um não chegar no celular do outro.
 */
'use strict';

var DIAS_ATE_CONVIDAR_DE_NOVO = 7;
/* Para qual pessoa o login já foi perguntado, o que ele disse e em que pé este aparelho está. */
var NOTIF = { de: null, ligado: false, chave: '', estado: '', inscrito: '', guardado: { adiado: {}, ativou: {} }, abrir: null };

function appInstalado() { return navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); }
function temPush() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
function registroDoApp() { return 'serviceWorker' in navigator ? navigator.serviceWorker.getRegistration() : Promise.resolve(null); }
function inscricaoDoAparelho() {
  return registroDoApp().then(function (r) { return r && r.pushManager ? r.pushManager.getSubscription() : null; }).catch(function () { return null; });
}
function gravarNotif() { return gravarKv('notificacao', NOTIF.guardado).catch(function () { }); }

/* Chamada ao chegar no Início e em Avisos. O login é perguntado uma vez por pessoa; o estado do aparelho, toda vez. */
function prepararNotificacao() {
  var p = pessoaAtual(), chave = E.atual && E.atual.chave;
  if (!p || !p.sessao || !comSinal() || !enderecoDoLogin()) return Promise.resolve();
  /* Só redesenha se o convite mudou. Redesenhar à toa, depois da meia-noite, leva a pessoa à tela de entrada no meio
     do que ela estava fazendo (achado pelo T08 em 24/12/2026). */
  function retrato() { return htmlDaNotificacao(false) + '|' + htmlDaNotificacao(true); }
  var antes = retrato();
  return lerKv('notificacao').then(function (g) {
    NOTIF.guardado = { adiado: (g && g.adiado) || {}, ativou: (g && g.ativou) || {} };
    if (NOTIF.de === chave) return null;
    return postarAoLogin({ acao: 'chaveDaNotificacao', sessao: p.sessao }).then(function (r) {
      NOTIF.de = chave; NOTIF.ligado = !!(r && r.ok === true && r.chavePublica); NOTIF.chave = NOTIF.ligado ? r.chavePublica : '';
    });
  }).then(function () { return verEstadoDaNotificacao(chave); }).then(function () { if (retrato() !== antes) desenharSeLogado(); }, function () { /* sem resposta: pergunta de novo na próxima */ });
}
function verEstadoDaNotificacao(chave) {
  if (!NOTIF.ligado) { NOTIF.estado = ''; return Promise.resolve(); }
  if (!appInstalado() && cascaEhIphone()) { NOTIF.estado = 'iphone'; return Promise.resolve(); }
  if (!appInstalado() && /Android/.test(navigator.userAgent || '')) { NOTIF.estado = 'android'; return Promise.resolve(); }
  if (!temPush()) { NOTIF.estado = ''; return Promise.resolve(); }
  if (Notification.permission === 'denied') { NOTIF.estado = 'bloqueado'; return Promise.resolve(); }
  return inscricaoDoAparelho().then(function (sub) {
    var ativou = !!NOTIF.guardado.ativou[chave];
    if (Notification.permission === 'granted' && ativou) {
      NOTIF.estado = 'ligado';
      // Uma vez por entrada: cada ida ao Início gravava a mesma inscrição de novo no servidor (carta 2446).
      return sub && NOTIF.inscrito === chave + '|' + sub.endpoint ? null : inscrever();
    }
    NOTIF.estado = 'convite';
    // A inscrição que está no aparelho é de outra pessoa (ela saiu sem sinal, ou o dia virou): esta não a herda.
    if (sub && !ativou) return sub.unsubscribe().catch(function () { });
    return null;
  });
}
function chaveEmBytes(b64) {
  var t = String(b64).replace(/-/g, '+').replace(/_/g, '/'), bin = atob(t + '==='.slice((t.length + 3) % 4)), u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
/* Inscreve o aparelho (ou reaproveita a inscrição) e conta ao login de quem é. */
function inscrever() {
  var p = pessoaAtual(), sessao = p && p.sessao, chave = E.atual && E.atual.chave;
  return navigator.serviceWorker.ready.then(function (r) {
    return r.pushManager.getSubscription().then(function (sub) {
      return sub || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(NOTIF.chave) });
    });
  }).then(function (sub) {
    return postarAoLogin({ acao: 'inscreverNotificacao', sessao: sessao, inscricao: sub.toJSON() }).then(function (resp) {
      if (!resp || resp.ok !== true) throw new Error((resp && resp.erro) || 'O login não aceitou a inscrição.');
      NOTIF.inscrito = chave + '|' + sub.endpoint;
    });
  });
}
/* O toque em "Ativar notificações". A permissão é pedida já no toque: depois de qualquer espera o navegador a recusa. */
function ativarNotificacoes() {
  var chave = E.atual && E.atual.chave;
  if (!chave || !NOTIF.ligado || !temPush()) return;
  if (!comSinal()) return mostrarErro('Sem sinal: para ativar as notificações é preciso ter sinal.');
  var pedido = Notification.requestPermission();
  E.ocupado = true; E.erro = ''; desenhar();
  return Promise.resolve(pedido).then(function (resposta) {
    if (resposta !== 'granted') {
      E.ocupado = false; NOTIF.estado = resposta === 'denied' ? 'bloqueado' : 'convite';
      return desenhar();
    }
    return inscrever().then(function () {
      NOTIF.guardado.ativou[chave] = true; NOTIF.estado = 'ligado'; E.ocupado = false;
      E.ok = 'Notificações ativadas neste celular.';
      return gravarNotif().then(desenhar);
    });
  }).catch(function (e) { E.ocupado = false; mostrarErro('Não consegui ativar agora. ' + ((e && (e.msg || e.message)) || 'Tente com sinal melhor.')); });
}
function adiarConvite() {
  var chave = E.atual && E.atual.chave;
  if (!chave) return;
  NOTIF.guardado.adiado[chave] = Date.now();
  gravarNotif(); desenhar();
}
/* Ao trocar de pessoa ou tirar os dados: chamada ANTES de a sessão sair. Não segura a saída da tela: sem sinal, o
   aparelho desfaz a inscrição sozinho e o servidor a apaga quando o envio for recusado. */
function desligarNotificacao(esquecer) {
  var p = pessoaAtual(), chave = E.atual && E.atual.chave, sessao = p && p.sessao;
  NOTIF.de = null; NOTIF.estado = ''; NOTIF.abrir = null; NOTIF.inscrito = '';
  if (esquecer && chave) { delete NOTIF.guardado.ativou[chave]; delete NOTIF.guardado.adiado[chave]; gravarNotif(); }
  inscricaoDoAparelho().then(function (sub) {
    if (!sub) return null;
    var fim = sessao && comSinal() ? postarAoLogin({ acao: 'cancelarNotificacao', sessao: sessao, endpoint: sub.endpoint }).catch(function () { }) : null;
    return Promise.all([fim, sub.unsubscribe()]);
  }).catch(function () { });
}

/* ---------- o que aparece nas telas ---------- */
function cartaoDaNotificacao(titulo, corpo, botoes) {
  return '<div class="cartao app-notificacao" id="cartaoNotificacao"><b class="app-titulo">' + titulo + '</b>' + corpo + botoes + '</div>';
}
function htmlDaNotificacao(naAbaAvisos) {
  var chave = E.atual && E.atual.chave;
  if (!NOTIF.ligado || NOTIF.de !== chave || !NOTIF.estado || NOTIF.estado === 'ligado') return '';
  var adiadoEm = NOTIF.guardado.adiado[chave];
  if (!naAbaAvisos && adiadoEm && Date.now() - adiadoEm < DIAS_ATE_CONVIDAR_DE_NOVO * 86400000) return '';
  var agoraNao = naAbaAvisos ? '' : '<button type="button" class="btn fantasma" data-acao="adiarConvite">Agora não</button>';
  var ativar = '<button type="button" class="btn" data-acao="ativarNotificacoes"' + (comSinal() && !E.ocupado ? '' : ' disabled') + '>Ativar notificações</button>';
  if (NOTIF.estado === 'iphone') return cartaoDaNotificacao('No iPhone, um passo antes',
    '<p class="app-texto">Para receber avisos, o App precisa estar na tela de início:</p>' +
    '<ol class="app-passos"><li>Toque em <b>Compartilhar</b> no Safari.</li><li>Toque em <b>Adicionar à Tela de Início</b>.</li><li>Abra o App pelo ícone novo.</li></ol>', agoraNao);
  if (NOTIF.estado === 'android') return cartaoDaNotificacao('Instale o App no celular',
    '<p class="app-texto">Assim ele fica junto dos outros aplicativos e os avisos chegam:</p>' +
    '<ol class="app-passos"><li>No Chrome, toque nos <b>três pontinhos</b>, no alto.</li><li>Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).</li><li>Abra o App pelo ícone novo.</li></ol>', agoraNao);
  if (NOTIF.estado === 'bloqueado') return cartaoDaNotificacao('Notificações bloqueadas no celular',
    '<p class="app-texto">Para ligar, abra os ajustes do celular, procure o App Compel em Notificações e permita. Depois volte aqui.</p>', agoraNao);
  if (naAbaAvisos) return cartaoDaNotificacao('Notificações desligadas', '<p class="app-texto">Você só vê os avisos quando abre o App.</p>', ativar);
  return cartaoDaNotificacao('Receber avisos no celular?',
    '<p class="app-texto">O App avisa quando responderem seu chamado, quando um prazo estiver perto e quando houver um comunicado para você.</p>', ativar + agoraNao);
}

/* ---------- o toque na notificação ---------- */
/* `{ modulo, caminho }`: com módulo, o App pede o token dele e abre o caminho com `#t=`; sem módulo, abre Avisos. */
function receberAviso(d) {
  NOTIF.abrir = d && typeof d === 'object' ? { modulo: String(d.modulo || ''), caminho: String(d.caminho || '') } : {};
  if (telaLogada() && entradaValeHoje()) abrirAvisoPendente();
}
function abrirAvisoPendente() {
  var d = NOTIF.abrir, p = pessoaAtual();
  if (!d || !p) return;
  NOTIF.abrir = null;
  E.avisos = null;
  var i = -1;
  (p.modulos || []).forEach(function (m, n) { if (m.modulo === d.modulo && m.liberado !== false) i = n; });
  if (!d.modulo || i < 0) return irPara('avisos');
  // Só um caminho do próprio servidor do módulo: nada de outro endereço, nem de "//servidor".
  if (!/^\/(?!\/)[^\s#\\]*$/.test(d.caminho)) return abrirModulo(i);
  if (!comSinal()) { irPara('avisos'); return mostrarErro('Sem sinal: as telas do sistema só abrem com sinal.'); }
  var m = p.modulos[i], origem;
  try { origem = new URL(m.url).origin; } catch (e) { return abrirModulo(i); }
  return cascaPedirToken(p, m.modulo).then(function (r) {
    if (r.pedirCpf) return exigirEntrada(true, r.erro, 'avisoDoCelular');
    if (r.entrarDeNovo) return exigirEntrada(false, senhaMudou(r.erro));
    // Termo ou troca de senha pendentes: o caminho de sempre do módulo é quem sabe mostrar.
    if (!r.ok) return abrirModulo(i);
    location.href = origem + d.caminho + '#t=' + encodeURIComponent(r.token);
  });
}
/* O toque com o App fechado chega pelo fragmento (#aviso=); com o App aberto, por mensagem do service worker. */
function lerAvisoDoEndereco() {
  var m = /^#aviso=(.*)$/.exec(location.hash || '');
  if (!m) return;
  try { history.replaceState(null, '', location.pathname); } catch (e) { }
  try { receberAviso(JSON.parse(decodeURIComponent(m[1]))); } catch (e) { }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (ev) { if (ev.data && ev.data.aviso) receberAviso(ev.data.aviso); });
window.addEventListener('hashchange', lerAvisoDoEndereco);
