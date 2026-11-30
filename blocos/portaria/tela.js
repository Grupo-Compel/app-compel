/* tela.js — a tela da Portaria no App Compel (30/11/2026, 0.2.0): entrada e saída de veículos, pelo celular do vigia.
 *
 * O desenho (aprovado pelo Dalton por carta, 30/11/2026; contrato da Frota em docs/frota/CARTA_FROTA_PARA_APP_1.md): o registro nasce
 * no celular e sobe pela fila (envio.js) quando houver sinal. A hora, a base e quem registrou NÃO são digitadas nem mandadas: a
 * Frota usa o relógio dela, a base do cadastro da placa e a matrícula da sessão. A hora do aparelho aparece só para o vigia ver.
 *
 * A PLACA: lista do cadastro da Frota (`frota_listar_placas_ativas`, guardada no celular para funcionar sem sinal), com digitação
 * livre. A placa fora da lista é aceita na tela (a lista pode estar velha) mas avisada: a Frota recusa a que não está no cadastro,
 * e a recusa volta ao vigia com a frase dela. A CÂMERA (foto da placa) ficou para uma segunda versão.
 *
 * NÃO FOI VISTO (30/11/2026): a rota da Frota de verdade e um celular. O formato da lista de placas foi lido no código da Frota
 * (`listarPlacasAtivas`: { placas: [{ placa, tipo, base, modelo, status }] }); o envelope da rota do App, não. */
'use strict';
var $ = function (id) { return document.getElementById(id); };
function h(t) { return String(t === undefined || t === null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function novaChave() { return 'por-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }   // 8 a 80 caracteres, um por toque

var JANELA_REPETIDO_MS = 3 * 60000;   // o mesmo carro, o mesmo sentido, em menos de 3 minutos: pergunta antes (dedo duplo no portão)
var KM_MAXIMO = 2000000;              // o teto da Frota
var COMBUSTIVEL = ['Reserva', '1/4', '1/2', '3/4', 'Cheio'];   // os níveis de uso comum que a Frota listou; os exatos do formulário real ela ainda não viu
function formaVazia() { return { tipo: '', placa: '', km: '', combustivel: '', motorista: '', texto: '', saiuMaterial: false, materiais: '', atraso: false, motivo: '' }; }
var S = { pessoa: null, f: formaVazia(), pacote: null, lista: [], msg: '', info: '', confirmaRepetido: false, ocupado: false, chave: novaChave() };

/* A placa é guardada sem espaço e sem hífen, em maiúsculas: "abc-1d23" e "ABC1D23" são o mesmo carro. */
function normalizarPlaca(t) { return String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function placaValida(p) { return /^[A-Z0-9]{5,8}$/.test(p); }
function placasDoPacote() { return (S.pacote && S.pacote.placas) || []; }
/* A hora que a pessoa vê é a da base da pessoa (Casca.pessoa().fuso). */
function horaNaBase(d) {
  var f = S.pessoa && S.pessoa.fuso, o = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' };
  try { if (f) o.timeZone = f; return new Intl.DateTimeFormat('pt-BR', o).format(d); } catch (e) { return d.toLocaleString('pt-BR'); }
}

/* ---------- guardado no celular ---------- */
function carregarLocal() {
  return Promise.all([POR_BANCO.listar('registros'), porConfig('pacote')]).then(function (v) {
    S.lista = (v[0] || []).sort(function (a, b) { return a.aparelhoEm < b.aparelhoEm ? 1 : -1; });
    if (v[1]) S.pacote = v[1];
  });
}
/* A lista de placas com sinal; sem sinal, vale a última. postarComSessao renova a sessão sozinha quando falta ou venceu, e essa
   sessão é a que a fila usa depois (ctx.sessaoDe): por isso a tela pede a lista logo ao abrir. O formato da resposta é o da Frota
   ({ placas: [...] }); aceito também dentro de `dados`/`resultado`, que é onde uma rota costuma embrulhar, porque o envelope da
   rota do App ainda não foi visto. */
function placasDaResposta(r) {
  var l = r && (r.placas || (r.dados && r.dados.placas) || (r.resultado && r.resultado.placas));
  return Array.isArray(l) ? l.map(function (x) { return normalizarPlaca(typeof x === 'object' && x ? x.placa : x); }).filter(String) : null;
}
function atualizarPacote() {
  if (!Casca.sinal()) return Promise.resolve();
  return Casca.postarComSessao({ acao: 'frota_listar_placas_ativas' }, 30000).then(function (r) {
    var l = placasDaResposta(r);
    if (l && l.length) { S.pacote = { placas: l, em: new Date().toISOString() }; return porGravarConfig('pacote', S.pacote); }
    if (r && r.ok === false && (r.mensagem || r.erro) && !r.semRede && !r.servidorFora && !r.semSinal) S.info = r.mensagem || r.erro;
  }).catch(function () { });
}

/* ---------- registrar ---------- */
/* As mesmas regras da Frota, antes de guardar: é melhor o vigia ver a frase no portão do que a recusa chegar horas depois. */
function faltaAlgo() {
  var f = S.f;
  if (!f.tipo) return 'Escolha Entrada ou Saída.';
  if (!placaValida(normalizarPlaca(f.placa))) return 'Falta a placa (de 5 a 8 letras e números).';
  if (String(f.km).trim() !== '') {
    if (!/^\d{1,7}$/.test(String(f.km).trim())) return 'O km é só o número inteiro, sem ponto nem vírgula.';
    if (+f.km > KM_MAXIMO) return 'O km passou do máximo (2.000.000). Confira.';
  }
  if (String(f.motorista).trim() && !/^[A-Za-z0-9]{1,20}$/.test(String(f.motorista).trim())) return 'A matrícula do motorista tem só letras e números (até 20).';
  if (f.saiuMaterial && !String(f.materiais).trim()) return 'Diga quais materiais saíram.';
  if (f.atraso && !String(f.motivo).trim()) return 'Diga o motivo do atraso.';
  return '';
}
function repetidoRecente(placa) {
  var agora = Date.now();
  return S.lista.filter(function (r) { return r.placa === placa && r.tipo === S.f.tipo && agora - Date.parse(r.aparelhoEm) < JANELA_REPETIDO_MS; })[0] || null;
}
function registrar() {
  if (S.ocupado) return;
  var falta = faltaAlgo(); if (falta) { S.msg = falta; return desenhar(); }
  var f = S.f, placa = normalizarPlaca(f.placa);
  if (!S.confirmaRepetido && repetidoRecente(placa)) { S.confirmaRepetido = true; S.msg = ''; return desenhar(); }
  S.ocupado = true; S.msg = '';
  var agora = new Date();
  var reg = { id: S.chave, chaveAparelho: S.chave, tipo: f.tipo, placa: placa, daLista: placasDoPacote().indexOf(placa) >= 0,
    km: String(f.km).trim() === '' ? '' : +f.km, combustivel: f.combustivel, motoristaMatricula: String(f.motorista).trim(), observacoes: String(f.texto).trim(),
    saiuMaterial: !!f.saiuMaterial, materiais: String(f.materiais).trim(), atraso: !!f.atraso, motivoDoAtraso: String(f.motivo).trim(),
    aparelhoEm: agora.toISOString(), carimbo: Casca.carimbo() };
  porGuardarRegistro(reg).then(function () {
    S.info = f.tipo + ' de ' + placa + ' guardada às ' + horaNaBase(agora).slice(-5) + '.' + (Casca.sinal() ? '' : ' Vai quando houver sinal.');
    S.f = formaVazia(); S.confirmaRepetido = false; S.chave = novaChave(); S.ocupado = false;
    return carregarLocal();
  }).then(function () { desenhar(); return Casca.pedirEnvio(); }).then(function () { return carregarLocal(); }).then(desenhar).catch(function () {
    S.ocupado = false; S.msg = 'Não consegui guardar no celular. Tente de novo.'; desenhar();
  });
}
function entendi(id) {
  return POR_BANCO.ler('registros', id).then(function (r) { if (!r) return; r.visto = true; return POR_BANCO.gravar('registros', r); }).then(carregarLocal).then(desenhar);
}

/* ---------- a tela ---------- */
var NOMES = { guardado: 'esperando sinal', enviado: 'enviado', recusado: 'recusado' };
var ULTIMO_ESTADO = '';
function estadoDaLista() { return JSON.stringify(S.lista.map(function (r) { return [r.id, r.estado, r.ultimoErro || '', !!r.visto]; })); }
function desenhar() {
  ULTIMO_ESTADO = estadoDaLista();
  var f = S.f, esperando = S.lista.filter(function (r) { return r.estado === 'guardado'; }).length, recusados = S.lista.filter(function (r) { return r.estado === 'recusado' && !r.visto; });
  var tipoBotao = function (t) { return '<button type="button" class="por-tipo" data-tipo="' + t + '" aria-pressed="' + (f.tipo === t) + '">' + t + '</button>'; };
  var html = '<h1 class="por-h1">Entrada e saída</h1><span class="por-sub">Agora: ' + h(horaNaBase(new Date())) + (Casca.sinal() ? '' : ' · sem sinal: o registro vai quando o sinal voltar') + '</span>';
  if (S.info) html += '<div class="aviso info" id="info">' + h(S.info) + '</div>';
  if (S.msg) html += '<div class="aviso erro" id="msg">' + h(S.msg) + '</div>';
  recusados.forEach(function (r) {
    html += '<div class="aviso erro" data-recusado="' + h(r.id) + '"><b>' + h(r.placa) + ' · ' + h(r.tipo) + ' foi recusado e não vai mais ser enviado.</b> ' + h(r.ultimoErro) + ' <button type="button" class="btn fantasma" data-acao="entendi" data-id="' + h(r.id) + '">Entendi</button></div>';
  });
  if (esperando) html += '<div class="aviso atencao" id="esperando">' + esperando + (esperando === 1 ? ' registro esperando para enviar.' : ' registros esperando para enviar.') + '</div>';
  html += '<div class="por-tipos">' + tipoBotao('Entrada') + tipoBotao('Saída') + '</div>' +
    '<label class="por-campo"><span>Placa</span><input class="por-placa" data-campo="placa" list="placas" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC1D23" value="' + h(f.placa) + '"></label>' +
    '<datalist id="placas">' + placasDoPacote().slice(0, 800).map(function (p) { return '<option value="' + h(p) + '">'; }).join('') + '</datalist>';
  var pn = normalizarPlaca(f.placa);
  if (placaValida(pn) && placasDoPacote().length && placasDoPacote().indexOf(pn) < 0) html += '<div class="aviso atencao" id="foraDaLista">Esta placa não está na lista da Frota. Confira a digitação: a Frota recusa a que não está no cadastro.</div>';
  html += '<label class="por-campo"><span>Km do veículo (se souber)</span><input data-campo="km" inputmode="numeric" autocomplete="off" placeholder="0" value="' + h(f.km) + '"></label>' +
    '<label class="por-campo"><span>Combustível</span><select data-campo="combustivel"><option value="">Não informar</option>' + COMBUSTIVEL.map(function (c) { return '<option' + (f.combustivel === c ? ' selected' : '') + '>' + h(c) + '</option>'; }).join('') + '</select></label>' +
    '<label class="por-campo"><span>Matrícula do motorista (se houver)</span><input data-campo="motorista" autocomplete="off" autocapitalize="characters" value="' + h(f.motorista) + '"></label>' +
    '<label class="por-marca"><input type="checkbox" data-campo="saiuMaterial"' + (f.saiuMaterial ? ' checked' : '') + '> Houve saída de materiais</label>' +
    (f.saiuMaterial ? '<label class="por-campo"><span>Quais materiais</span><textarea data-campo="materiais" maxlength="500">' + h(f.materiais) + '</textarea></label>' : '') +
    '<label class="por-marca"><input type="checkbox" data-campo="atraso"' + (f.atraso ? ' checked' : '') + '> Houve atraso na saída</label>' +
    (f.atraso ? '<label class="por-campo"><span>Motivo do atraso</span><textarea data-campo="motivo" maxlength="500">' + h(f.motivo) + '</textarea></label>' : '') +
    '<label class="por-campo"><span>Observações (se houver)</span><textarea data-campo="texto" maxlength="500">' + h(f.texto) + '</textarea></label>';
  if (S.confirmaRepetido) html += '<div class="aviso atencao" id="repetido">Esta placa já teve ' + (f.tipo === 'Entrada' ? 'entrada' : 'saída') + ' registrada há poucos minutos. Registrar de novo?</div>' +
    '<button type="button" class="btn" data-acao="registrar">Sim, registrar de novo</button><button type="button" class="btn fantasma" data-acao="cancelarRepetido">Não</button>';
  else html += '<button type="button" class="btn" data-acao="registrar"' + (S.ocupado ? ' disabled' : '') + '>Registrar' + (f.tipo ? ' ' + f.tipo.toLowerCase() : '') + '</button>';
  html += '<button type="button" class="btn fantasma" data-acao="voltar">Voltar ao Início</button>';
  var ult = S.lista.slice(0, 10);
  if (ult.length) html += '<p class="etiqueta n-secao">Últimos registros neste celular</p><div id="ultimos">' + ult.map(function (r) {
    return '<div class="por-linha"><span><b>' + h(r.placa) + '</b> · ' + h(r.tipo) + '<small>' + h(horaNaBase(new Date(r.aparelhoEm))) + (r.ultimoErro && r.estado !== 'enviado' ? ' · ' + h(r.ultimoErro) : '') + '</small></span><span class="por-estado ' + h(r.estado) + '">' + h(NOMES[r.estado] || r.estado) + '</span></div>';
  }).join('') + '</div>';
  html += '<div id="ajuda"></div>';
  // O foco e o texto digitado sobrevivem ao redesenho: sem isso o teclado fechava a cada letra.
  var foco = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-campo');
  $('corpo').innerHTML = html;
  Casca.ajuda($('ajuda'), 'Registre cada carro que entra ou sai: escolha Entrada ou Saída, digite ou escolha a placa e toque em Registrar. A data, a hora e a base não precisam ser digitadas: a Frota usa o relógio dela e a base da placa. Sem sinal, o registro fica guardado no celular e sobe sozinho quando o sinal voltar, com a hora do envio. O formulário antigo continua valendo por mais duas semanas: não lance o mesmo carro nos dois.');
  if (foco) { var c = document.querySelector('[data-campo="' + foco + '"]'); if (c && c.focus) { c.focus(); try { var n = c.value.length; c.setSelectionRange(n, n); } catch (e) { } } }
}

document.addEventListener('click', function (e) {
  var t = e.target.closest ? e.target.closest('[data-tipo], [data-acao]') : null; if (!t) return;
  if (t.hasAttribute('data-tipo')) { S.f.tipo = t.getAttribute('data-tipo'); S.msg = ''; S.confirmaRepetido = false; return desenhar(); }
  var a = t.getAttribute('data-acao');
  if (a === 'registrar') return registrar();
  if (a === 'cancelarRepetido') { S.confirmaRepetido = false; return desenhar(); }
  if (a === 'entendi') return entendi(t.getAttribute('data-id'));
  if (a === 'voltar') return Casca.voltar();
});
var CAMPOS_DE_TEXTO = { placa: 'placa', km: 'km', motorista: 'motorista', texto: 'texto', materiais: 'materiais', motivo: 'motivo' };
document.addEventListener('input', function (e) {
  var c = e.target.getAttribute && e.target.getAttribute('data-campo'); if (!c || !CAMPOS_DE_TEXTO[c]) return;
  S.f[c] = e.target.value; S.confirmaRepetido = false; S.msg = '';
  if (c === 'placa') desenhar();   // o aviso de placa fora da lista acompanha a digitação
});
document.addEventListener('change', function (e) {
  var c = e.target.getAttribute && e.target.getAttribute('data-campo');
  if (c === 'combustivel') S.f.combustivel = e.target.value;
  else if (c === 'saiuMaterial' || c === 'atraso') { S.f[c] = !!e.target.checked; desenhar(); }
});

/* O envio acontece fora da tela (segundo plano, o sinal que volta, o "Enviar agora" da casca): sem olhar o banco de tempos em tempos, o
   registro ficava "esperando" na tela depois de já ter subido. Só redesenha se algo mudou, e nunca com o dedo na tela: um
   redesenho à toa engole o toque (a lição do Início da casca). */
setInterval(function () {
  if (S.ocupado || !S.pessoa) return;
  carregarLocal().then(function () { if (estadoDaLista() !== ULTIMO_ESTADO) desenhar(); });
}, 4000);

Casca.iniciar('portaria').then(function (r) {
  S.pessoa = r.pessoa;
  Casca.aoMudarOSinal(function (tem) { if (tem) { atualizarPacote().then(function () { return Casca.pedirEnvio(); }).then(carregarLocal).then(desenhar); } else desenhar(); });
  return carregarLocal();
}).then(function () {
  desenhar();
  return atualizarPacote().then(function () { return Casca.pedirEnvio(); }).then(carregarLocal).then(desenhar);
}).catch(function () { $('corpo').innerHTML = '<div class="aviso erro">Não consegui abrir a Portaria agora. Feche e abra o app.</div>'; });
