/* tela.js — a tela da Portaria no App Compel (30/11/2026): entrada e saída de veículos, pelo celular do vigia.
 *
 * O desenho (aprovado pelo Dalton por carta, 30/11/2026): o registro nasce no celular, com a hora do APARELHO, e sobe pela fila
 * (envio.js) quando houver sinal; a hora que vale é a do servidor, que a rota da Frota põe ao receber. O servidor é da Frota
 * (dona dos dados e da rota); o que ela precisa receber está em docs/app/CARTA_APP_PARA_FROTA_1.md.
 *
 * A PLACA: lista da base (o "pacote", guardado no celular, para funcionar sem sinal) com digitação livre. Placa que não está
 * na lista passa, marcada daLista:false: o carro de visita não pode ficar sem registro porque ninguém o cadastrou.
 * A CÂMERA (foto da placa) ficou para uma segunda versão: precisa de rota de foto da Frota e de decisão sobre leitura da placa.
 *
 * NÃO FOI VISTO (30/11/2026): a rota da Frota de verdade e um celular. Esta tela foi testada contra um servidor imitado. */
'use strict';
var $ = function (id) { return document.getElementById(id); };
function h(t) { return String(t === undefined || t === null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function novoId() { return 'por-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }

var JANELA_REPETIDO_MS = 3 * 60000;   // o mesmo carro, o mesmo sentido, em menos de 3 minutos: pergunta antes (dedo duplo no portão)
var ULTIMO_ESTADO = '';
var S = { pessoa: null, tipo: '', base: '', placa: '', texto: '', pacote: null, lista: [], msg: '', info: '', confirmaRepetido: false, ocupado: false, id: novoId() };

/* A placa é guardada sem espaço e sem hífen, em maiúsculas: "abc-1d23" e "ABC1D23" são o mesmo carro. */
function normalizarPlaca(t) { return String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function placaValida(p) { return /^[A-Z0-9]{5,8}$/.test(p); }

/* O nome da base como o servidor entende (id ou texto); a pessoa pode ter mais de uma. */
function basesDaPessoa() {
  return ((S.pessoa && S.pessoa.bases) || []).map(function (b) { return typeof b === 'object' && b ? String(b.id || b.nome || '') : String(b); }).filter(function (b) { return b && b !== '*'; });
}
/* A hora que a pessoa vê é a da BASE (Casca.pessoa().fuso), a mesma que o servidor usa para o dia. */
function horaNaBase(d) {
  var f = S.pessoa && S.pessoa.fuso, o = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' };
  try { if (f) o.timeZone = f; return new Intl.DateTimeFormat('pt-BR', o).format(d); } catch (e) { return d.toLocaleString('pt-BR'); }
}
function placasDaBase() {
  var base = S.base, l = (S.pacote && S.pacote.placas) || [];
  return l.filter(function (x) { return !base || !x.base || String(x.base) === base; }).map(function (x) { return x.placa; });
}

/* ---------- guardado no celular ---------- */
function carregarLocal() {
  return Promise.all([POR_BANCO.listar('registros'), porConfig('pacote')]).then(function (v) {
    S.lista = (v[0] || []).sort(function (a, b) { return a.aparelhoEm < b.aparelhoEm ? 1 : -1; });
    if (v[1]) S.pacote = v[1];
  });
}
/* O pacote (placas por base) com sinal; sem sinal, vale o último. postarComSessao já renova a sessão sozinha quando falta ou
   venceu, e essa sessão é a que a fila usa depois (ctx.sessaoDe): por isso a tela pede o pacote logo ao abrir. */
function atualizarPacote() {
  if (!Casca.sinal()) return Promise.resolve();
  return Casca.postarComSessao({ acao: 'portariaPacote', versaoQueTenho: (S.pacote && S.pacote.versao) || '' }, 30000).then(function (r) {
    if (r && r.ok && !r.igual && r.placas) { S.pacote = r; return porGravarConfig('pacote', r); }
    if (r && r.ok === false && r.erro && !r.semRede && !r.servidorFora && !r.semSinal) S.info = r.erro;
  }).catch(function () { });
}

/* ---------- registrar ---------- */
function faltaAlgo() {
  if (!S.tipo) return 'Escolha Entrada ou Saída.';
  if (!S.base) return 'Falta a base.';
  if (!placaValida(normalizarPlaca(S.placa))) return 'Falta a placa (de 5 a 8 letras e números).';
  return '';
}
function repetidoRecente(placa) {
  var agora = Date.now();
  return S.lista.filter(function (r) { return r.placa === placa && r.tipo === S.tipo && agora - Date.parse(r.aparelhoEm) < JANELA_REPETIDO_MS; })[0] || null;
}
function registrar() {
  if (S.ocupado) return;
  var falta = faltaAlgo(); if (falta) { S.msg = falta; return desenhar(); }
  var placa = normalizarPlaca(S.placa);
  if (!S.confirmaRepetido && repetidoRecente(placa)) { S.confirmaRepetido = true; S.msg = ''; return desenhar(); }
  S.ocupado = true; S.msg = '';
  var agora = new Date();
  var reg = { id: S.id, tipo: S.tipo, base: S.base, placa: placa, daLista: placasDaBase().indexOf(placa) >= 0, texto: String(S.texto || '').trim().slice(0, 500),
    aparelhoEm: agora.toISOString(), carimbo: Casca.carimbo() };
  porGuardarRegistro(reg).then(function () {
    var o = S.tipo === 'ENTRADA' ? 'Entrada' : 'Saída';
    S.info = o + ' de ' + placa + ' guardada às ' + horaNaBase(agora).slice(-5) + '.' + (Casca.sinal() ? '' : ' Vai quando houver sinal.');
    S.placa = ''; S.texto = ''; S.tipo = ''; S.confirmaRepetido = false; S.id = novoId(); S.ocupado = false;
    return carregarLocal();
  }).then(function () { desenhar(); return Casca.pedirEnvio(); }).then(function () { return carregarLocal(); }).then(desenhar).catch(function () {
    S.ocupado = false; S.msg = 'Não consegui guardar no celular. Tente de novo.'; desenhar();
  });
}

/* ---------- a tela ---------- */
var NOMES = { guardado: 'esperando sinal', enviado: 'enviado', recusado: 'recusado' };
function desenhar() {
  ULTIMO_ESTADO = estadoDaLista();
  var bases = basesDaPessoa(), esperando = S.lista.filter(function (r) { return r.estado === 'guardado'; }).length;
  var tipoBotao = function (t, nome) { return '<button type="button" class="por-tipo" data-tipo="' + t + '" aria-pressed="' + (S.tipo === t) + '">' + nome + '</button>'; };
  var html = '<h1 class="por-h1">Entrada e saída</h1><span class="por-sub">Agora: ' + h(horaNaBase(new Date())) + (Casca.sinal() ? '' : ' · sem sinal: o registro vai quando o sinal voltar') + '</span>';
  if (S.info) html += '<div class="aviso info" id="info">' + h(S.info) + '</div>';
  if (S.msg) html += '<div class="aviso erro" id="msg">' + h(S.msg) + '</div>';
  if (esperando) html += '<div class="aviso atencao" id="esperando">' + esperando + (esperando === 1 ? ' registro esperando para enviar.' : ' registros esperando para enviar.') + '</div>';
  html += '<div class="por-tipos">' + tipoBotao('ENTRADA', 'Entrada') + tipoBotao('SAIDA', 'Saída') + '</div>';
  if (bases.length > 1) html += '<label class="por-campo"><span>Base</span><select data-campo="base"><option value="">Escolha a base</option>' + bases.map(function (b) { return '<option value="' + h(b) + '"' + (S.base === b ? ' selected' : '') + '>' + h(b) + '</option>'; }).join('') + '</select></label>';
  else html += '<span class="por-sub">Base: ' + h(S.base || 'não informada') + '</span>';
  html += '<label class="por-campo"><span>Placa</span><input class="por-placa" data-campo="placa" list="placas" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC1D23" value="' + h(S.placa) + '"></label>' +
    '<datalist id="placas">' + placasDaBase().slice(0, 600).map(function (p) { return '<option value="' + h(p) + '">'; }).join('') + '</datalist>' +
    '<label class="por-campo"><span>Materiais ou observação (se houver)</span><textarea data-campo="texto" maxlength="500">' + h(S.texto) + '</textarea></label>';
  if (S.confirmaRepetido) html += '<div class="aviso atencao" id="repetido">Esta placa já teve ' + (S.tipo === 'ENTRADA' ? 'entrada' : 'saída') + ' registrada há poucos minutos. Registrar de novo?</div>' +
    '<button type="button" class="btn" data-acao="registrar">Sim, registrar de novo</button><button type="button" class="btn fantasma" data-acao="cancelarRepetido">Não</button>';
  else html += '<button type="button" class="btn" data-acao="registrar"' + (S.ocupado ? ' disabled' : '') + '>Registrar' + (S.tipo ? (S.tipo === 'ENTRADA' ? ' entrada' : ' saída') : '') + '</button>';
  html += '<button type="button" class="btn fantasma" data-acao="voltar">Voltar ao Início</button>';
  var ult = S.lista.slice(0, 10);
  if (ult.length) html += '<p class="etiqueta n-secao">Últimos registros neste celular</p><div id="ultimos">' + ult.map(function (r) {
    return '<div class="por-linha"><span><b>' + h(r.placa) + '</b> · ' + (r.tipo === 'ENTRADA' ? 'Entrada' : 'Saída') + '<small>' + h(horaNaBase(new Date(r.aparelhoEm))) + (r.ultimoErro && r.estado !== 'enviado' ? ' · ' + h(r.ultimoErro) : '') + '</small></span><span class="por-estado ' + h(r.estado) + '">' + h(NOMES[r.estado] || r.estado) + '</span></div>';
  }).join('') + '</div>';
  html += '<div id="ajuda"></div>';
  // O foco e o texto digitado sobrevivem ao redesenho: sem isso o teclado fechava a cada letra.
  var foco = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-campo');
  $('corpo').innerHTML = html;
  Casca.ajuda($('ajuda'), 'Registre cada carro que entra ou sai: escolha Entrada ou Saída, confira a base, digite ou escolha a placa e toque em Registrar. Sem sinal, o registro fica guardado no celular e sobe sozinho quando o sinal voltar; a hora que vale é a do servidor. O formulário antigo continua valendo por mais duas semanas, não lance o mesmo carro nos dois.');
  if (foco) { var c = document.querySelector('[data-campo="' + foco + '"]'); if (c && c.focus) { c.focus(); try { var n = c.value.length; c.setSelectionRange(n, n); } catch (e) { } } }
}

document.addEventListener('click', function (e) {
  var t = e.target.closest ? e.target.closest('[data-tipo], [data-acao]') : null; if (!t) return;
  if (t.hasAttribute('data-tipo')) { S.tipo = t.getAttribute('data-tipo'); S.msg = ''; S.confirmaRepetido = false; return desenhar(); }
  var a = t.getAttribute('data-acao');
  if (a === 'registrar') return registrar();
  if (a === 'cancelarRepetido') { S.confirmaRepetido = false; return desenhar(); }
  if (a === 'voltar') return Casca.voltar();
});
document.addEventListener('input', function (e) {
  var c = e.target.getAttribute && e.target.getAttribute('data-campo'); if (!c) return;
  if (c === 'placa') S.placa = e.target.value; else if (c === 'texto') S.texto = e.target.value;
  S.confirmaRepetido = false; S.msg = '';
});
document.addEventListener('change', function (e) {
  if (e.target.getAttribute && e.target.getAttribute('data-campo') === 'base') { S.base = e.target.value; desenhar(); }
});

/* O envio acontece fora da tela (segundo plano, o sinal que volta, o "Enviar agora" da casca): sem olhar o banco de tempos em tempos, o
   registro ficava "esperando" na tela depois de já ter subido. Só redesenha se algo mudou, e nunca com o dedo na tela: um
   redesenho à toa engole o toque (a lição do Início da casca). */
function estadoDaLista() { return JSON.stringify(S.lista.map(function (r) { return [r.id, r.estado, r.ultimoErro || '']; })); }
setInterval(function () {
  if (S.ocupado || !S.pessoa) return;
  carregarLocal().then(function () { var e = estadoDaLista(); if (e !== ULTIMO_ESTADO) { ULTIMO_ESTADO = e; desenhar(); } });
}, 4000);

Casca.iniciar('portaria').then(function (r) {
  S.pessoa = r.pessoa;
  var bases = basesDaPessoa(); S.base = bases.length === 1 ? bases[0] : '';
  Casca.aoMudarOSinal(function (tem) { if (tem) { atualizarPacote().then(function () { return Casca.pedirEnvio(); }).then(carregarLocal).then(desenhar); } else desenhar(); });
  return carregarLocal();
}).then(function () {
  desenhar();
  return atualizarPacote().then(function () { return Casca.pedirEnvio(); }).then(carregarLocal).then(desenhar);
}).catch(function () { $('corpo').innerHTML = '<div class="aviso erro">Não consegui abrir a Portaria agora. Feche e abra o app.</div>'; });
