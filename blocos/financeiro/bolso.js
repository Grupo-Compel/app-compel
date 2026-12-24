/* bolso.js — "Gastei do meu bolso" dentro do App (pedido 784, Dalton, 23/12/2026: "ele não abriu dentro do app, ele abriu dentro do módulo").
 *
 * É o MESMO reembolso em andamento que o computador abre: a pessoa fotografa na rua e preenche depois, aqui ou lá. Por isso a tela nunca manda
 * a lista de volta; manda uma mudança por vez, e a lista que vale é sempre a que o servidor devolveu.
 *
 * O que falta em cada despesa, a soma do recibo e o que impede o envio vêm prontos do servidor. Esta tela só mostra.
 *
 * As fotos moram na fila (fila.js) até o servidor confirmar. Sem sinal dá para fotografar; preencher e enviar precisam de sinal.
 * As funções comuns ($, h, S, pedir, opcoes, novaChave...) são de tela.js.
 */
var ATALHO_DO_BOLSO = 'reembolso-app';
var B = {
  dados: null, fila: [], minis: {}, grandes: {},
  D: null,        // a despesa aberta: { id, valores, mexidos }
  R: null,        // o recibo aberto: { id, valor, data, mexidos }
  C: null,        // a conta sendo digitada
  contas: null,   // a pergunta "a conta mudou" (pedido 781)
  alvo: null, guardando: 0, enviando: false, lidas: {}, lendo: false, volta: ''
};
var CHAVE_DO_BOLSO = 'financeiro-bolso-rascunho';
var TIPOS_DOC_DO_BOLSO = [['CUPOM', 'Cupom fiscal'], ['NF', 'Nota fiscal'], ['RECIBO', 'Recibo']];
var CAMPOS_DA_DESPESA = ['valor', 'dataDespesa', 'fornecedor', 'idClassificacao', 'descricao', 'tipoDocumento', 'numDocumento'];

var AJUDA_DO_BOLSO = 'Use quando você pagou uma despesa da empresa com o seu dinheiro. Tire a foto de cada comprovante, ou escolha na galeria. ' +
  'Sem sinal, as fotos ficam guardadas neste celular e sobem quando o sinal voltar. Toque em cada despesa para dizer o valor, onde foi e a ' +
  'classificação; dá para terminar depois, aqui ou no computador. Nada vai ao Financeiro antes de você tocar em Enviar.';

function noBolso() { return S.tela.indexOf('bolso') === 0; }
function temSinal() { return typeof Casca.sinal !== 'function' || Casca.sinal(); }
function lista(x) { return Array.isArray(x) ? x : []; }
function achar(l, id) { return lista(l).filter(function (x) { return x.id === id; })[0] || null; }
function marca(letra) { return letra + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
function juntar(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; }
function diaCurto(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; }
function nomeDaClasse(id) { var c = achar(B.dados && B.dados.classificacoes, id); return c ? c.nome : ''; }
function comprovantesDe(recibo) { return lista(B.dados && B.dados.despesas).filter(function (d) { return d.recibo === recibo; }); }

// ---------------------------------------------------------------------------
//  Abrir e receber a lista
// ---------------------------------------------------------------------------

function abrirBolso(aviso) {
  S.tela = 'bolsoAbrindo'; S.msg = ''; S.info = ''; desenhar();
  return lerFila().then(function () { return pedir({ acao: 'reembolso' }); }).then(function (r) {
    if (r.codigo === 'TELA_EM_AJUSTE') { S.tela = 'bolsoFora'; S.msg = r.erro; return desenhar(); }
    if (r.ok) chegou(r);
    // Sem a lista ainda dá para fotografar: a foto fica no celular do mesmo jeito.
    else if (!r.semSinal) S.msg = r.erro || 'Não consegui abrir a lista agora.';
    if (aviso) S.info = aviso;
    S.tela = 'bolso';
    if (r.ok) voltarAoRascunho();
    desenhar();
    subirFotos(); lerFotos();
  });
}

/* Duas respostas podem chegar trocadas (a leitura de uma foto demora). A mais velha não desfaz a mais nova. */
function chegou(r) {
  if (!r || !Array.isArray(r.despesas)) return;
  if (B.dados && r.salvoEm && B.dados.salvoEm && r.salvoEm < B.dados.salvoEm) return;
  B.dados = Object.assign(B.dados || {}, r);
  limparMinis();
  reporDespesa(); reporRecibo();
}

function limparMinis() {
  var usadas = {};
  lista(B.dados.despesas).concat(lista(B.dados.recibos)).forEach(function (x) { lista(x.fotos).forEach(function (f) { usadas[f] = true; }); });
  Object.keys(B.minis).forEach(function (id) { if (!usadas[id]) { delete B.minis[id]; FIN_BANCO.apagar('minis', id).catch(function () { }); } });
}

function lerFila() {
  return Promise.all([finFotos(S.pessoa && S.pessoa.matricula), FIN_BANCO.listar('minis')]).then(function (v) {
    B.fila = v[0]; v[1].forEach(function (m) { B.minis[m.id] = m.url; });
  }).catch(function () { B.fila = []; });
}

// ---------------------------------------------------------------------------
//  Fotos: guardar no celular, subir, ler
// ---------------------------------------------------------------------------

function miniaturaDe(blob) {
  return new Promise(function (ok) {
    var url = URL.createObjectURL(blob), img = new Image();
    img.onload = function () {
      try {
        var c = document.createElement('canvas'); c.width = 104; c.height = 124;
        var escala = Math.max(104 / img.width, 124 / img.height), w = img.width * escala, a = img.height * escala;
        c.getContext('2d').drawImage(img, (104 - w) / 2, (124 - a) / 2, w, a);
        ok(c.toDataURL('image/jpeg', 0.7));
      } catch (e) { ok(''); /* vigia: sem miniatura a foto vale igual */ }
      URL.revokeObjectURL(url);
    };
    img.onerror = function () { URL.revokeObjectURL(url); ok(''); };
    img.src = url;
  });
}

/* Uma de cada vez: várias fotos grandes da galeria abertas juntas derrubam a página em celular simples. */
function guardarFotos(arquivos) {
  var alvo = B.alvo || {}, daGaleria = alvo.galeria, fora = [], fila = Array.prototype.slice.call(arquivos || []);
  if (!fila.length || !S.pessoa) return Promise.resolve();
  // O papel do recibo é uma foto só.
  if (alvo.papel) fila = fila.slice(0, 1);
  B.guardando = fila.length; S.msg = ''; atualizarBolso();
  var ordem = Date.now();
  function uma() {
    var arq = fila.shift();
    if (!arq) return Promise.resolve();
    return Casca.foto(arq, { teto: TETO_FOTO, semGps: true }).then(function (f) {
      if (!f || !f.blob) throw new Error('sem foto');
      if (f.blob.size > MAX_FOTO) throw new Error('pesada');
      return miniaturaDe(f.blob).then(function (mini) {
        var quando = daGaleria && f.meta && f.meta.exifEm ? String(f.meta.exifEm).slice(0, 10) : '';
        return FIN_BANCO.gravar('fotos', {
          id: marca('f'), matricula: finMatricula(S.pessoa.matricula), blob: f.blob, mini: mini, ordem: ordem++, estado: 'guardada', erro: '',
          dia: /^\d{4}-\d{2}-\d{2}$/.test(quando) ? quando : hojeISO(), recibo: alvo.recibo || '', papel: alvo.papel || '',
          // O servidor solta o comprovante de um recibo que ele não conhece: a fila cria o recibo antes.
          reciboNovo: !!alvo.recibo && !achar(B.dados && B.dados.recibos, alvo.recibo)
        });
      });
    }).catch(function (e) { fora.push(e && e.message === 'pesada' ? 'pesada' : 'outra'); })
      .then(function () { B.guardando--; return lerFila(); }).then(function () { atualizarBolso(); return uma(); });
  }
  return uma().then(function () {
    B.guardando = 0;
    if (fora.length) {
      S.msg = (fora.length === 1 ? 'Uma foto não foi guardada. ' : fora.length + ' fotos não foram guardadas. ') +
        (fora.indexOf('pesada') >= 0 ? 'Ficou pesada demais: tire um pouco mais longe.' : 'Tire outra; se repetir, veja se há espaço livre no celular.');
    }
    atualizarBolso();
    return subirFotos();
  });
}

/* Quem envia é a casca, com a trava que impede a tela e o segundo plano de mandarem a mesma foto juntos. */
function subirFotos() {
  if (B.enviando || !B.fila.some(function (f) { return f.estado === 'guardada'; })) return Promise.resolve();
  B.enviando = true; atualizarBolso();
  return Promise.resolve(Casca.pedirEnvio()).then(function (r) { return r || {}; }, function () { return {}; }).then(function (r) {
    B.enviando = false;
    var minha = r.ultima && r.ultima.matricula === finMatricula(S.pessoa.matricula) ? r.ultima.resposta : null;
    if (minha) chegou(minha);
    if (lista(r.avisos).length) S.info = r.avisos[0];
    if (r.erro && !r.semRede && noBolso()) S.msg = r.erro;
    return lerFila().then(function () {
      atualizarBolso(); lerFotos();
      // O segundo plano já estava enviando: quando ele acabar, a lista daqui precisa saber.
      if (r.ocupado) setTimeout(function () { if (noBolso()) relerLista().then(subirFotos); }, 3000);
    });
  });
}

function relerLista() {
  return pedir({ acao: 'reembolso' }).then(function (r) { if (r.ok) chegou(r); return lerFila(); }).then(atualizarBolso);
}

/* A leitura automática das fotos que chegaram, uma por vez e uma tentativa cada: se não der, a pessoa preenche. */
function lerFotos() {
  if (B.lendo || !B.dados || !temSinal()) return;
  var x = lista(B.dados.despesas).concat(lista(B.dados.recibos)).filter(function (d) { return d.aLer && !B.lidas[d.aLer]; })[0];
  if (!x) return;
  B.lendo = x.aLer; B.lidas[x.aLer] = true; atualizarBolso();
  pedir({ acao: 'reembolsoLer', foto: x.aLer }, PRAZO_FOTO).then(function (r) {
    B.lendo = false;
    if (r.ok) chegou(r);
    atualizarBolso(); lerFotos();
  });
}

function tirarDaFila(id) {
  FIN_BANCO.apagar('fotos', id).then(lerFila).then(function () { S.msg = ''; atualizarBolso(); });
}

// ---------------------------------------------------------------------------
//  Uma despesa e um recibo: só o que a pessoa mexeu vai ao servidor
// ---------------------------------------------------------------------------

function abrirDespesa(id) {
  var d = achar(B.dados && B.dados.despesas, id); if (!d) return;
  B.D = { id: id, valores: {}, mexidos: {} };
  CAMPOS_DA_DESPESA.forEach(function (c) { B.D.valores[c] = d[c] || ''; });
  B.D.valores.conferido = !!d.conferido;
  B.volta = d.recibo && B.R && B.R.id === d.recibo ? 'bolsoRecibo' : 'bolso';
  S.msg = ''; S.info = ''; S.tela = 'bolsoDespesa'; guardarBolso(); desenhar(); window.scrollTo(0, 0);
  verFotos(d.fotos);
}

/* Chegou lista nova com a despesa aberta (a leitura terminou, ou o computador mexeu): entra só no campo que a pessoa não tocou. */
function reporDespesa() {
  if (!B.D) return;
  var d = achar(B.dados.despesas, B.D.id); if (!d) return;
  CAMPOS_DA_DESPESA.forEach(function (c) {
    if (B.D.mexidos[c]) return;
    B.D.valores[c] = d[c] || '';
    var el = S.tela === 'bolsoDespesa' && document.querySelector('[data-bolso="' + c + '"]');
    if (el && el !== document.activeElement) el.value = B.D.valores[c];
  });
}
function reporRecibo() {
  if (!B.R) return;
  var r = achar(B.dados.recibos, B.R.id); if (!r) return;
  ['valor', 'dataDespesa'].forEach(function (c) {
    if (B.R.mexidos[c]) return;
    B.R[c] = r[c] || '';
    var el = S.tela === 'bolsoRecibo' && document.querySelector('[data-recibo="' + c + '"]');
    if (el && el !== document.activeElement) el.value = B.R[c];
  });
}

/* A foto inteira só desce quando a pessoa abre a despesa: a lista vive com as miniaturas. */
function verFotos(ids) {
  lista(ids).forEach(function (id) {
    if (B.grandes[id] || !temSinal()) return;
    pedir({ acao: 'reembolsoVerFoto', foto: id }, PRAZO_FOTO).then(function (r) {
      B.grandes[id] = r.ok ? 'data:' + (/^image\/(jpeg|png|webp)$/.test(r.tipo) ? r.tipo : 'image/jpeg') + ';base64,' + r.dados : '';
      if (!r.ok) delete B.grandes[id];
      atualizarBolso();
    });
  });
}

function valorRuim(v) {
  if (!String(v || '').trim()) return '';
  if (pontoAmbiguo(v)) return 'Use vírgula para os centavos (exemplo: 1500,00).';
  if (virgulaAmbigua(v)) return 'Use vírgula só uma vez, com até 2 dígitos depois dela (exemplo: 1500,00).';
  return lerValor(v) ? '' : 'Confira o valor.';
}
/* O servidor recebe "1500,00": o mesmo número que esta tela entendeu, sem ponto para interpretar. */
function valorParaEnviar(v) { var n = lerValor(v); return n ? n.toFixed(2).replace('.', ',') : ''; }

function salvarDespesa() {
  var corpo = { acao: 'reembolsoMudar', despesa: B.D.id }, d = achar(B.dados.despesas, B.D.id), mexeu = false;
  Object.keys(B.D.mexidos).forEach(function (c) { mexeu = true; corpo[c] = c === 'valor' ? valorParaEnviar(B.D.valores.valor) : B.D.valores[c]; });
  var ruim = B.D.mexidos.valor && valorRuim(B.D.valores.valor);
  if (ruim) { S.msg = ruim; return desenhar(); }
  if (!mexeu || !d) return sairDaDespesa();
  gravarNoServidor(corpo, sairDaDespesa);
}
function sairDaDespesa() { B.D = null; S.msg = ''; S.info = ''; S.tela = B.volta || 'bolso'; limparBolso(); if (S.tela === 'bolsoRecibo') guardarBolso(); desenhar(); }

function salvarRecibo() {
  var corpo = { acao: 'reembolsoRecibo', recibo: B.R.id }, mexeu = false;
  ['valor', 'dataDespesa'].forEach(function (c) { if (B.R.mexidos[c]) { mexeu = true; corpo[c] = c === 'valor' ? valorParaEnviar(B.R.valor) : B.R[c]; } });
  var ruim = B.R.mexidos.valor && valorRuim(B.R.valor);
  if (ruim) { S.msg = ruim; return desenhar(); }
  if (!mexeu) return sairDoRecibo();
  gravarNoServidor(corpo, sairDoRecibo);
}
function sairDoRecibo() { B.R = null; S.msg = ''; S.info = ''; S.tela = 'bolso'; limparBolso(); desenhar(); }

function gravarNoServidor(corpo, depois) {
  if (S.ocupado) return;
  S.ocupado = true; S.msg = ''; S.info = 'Salvando…'; desenhar();
  pedir(corpo).then(function (r) {
    S.ocupado = false; S.info = '';
    chegou(r.ok ? r : r.emAndamento);
    if (r.codigo === 'DESPESA_MUDOU') { sairDaDespesa(); S.msg = r.erro; return desenhar(); }
    if (!r.ok) { S.msg = r.erro || 'Não consegui salvar. O que você digitou continua aqui.'; return desenhar(); }
    depois();
  });
}

function abrirRecibo(id) {
  var r = achar(B.dados && B.dados.recibos, id) || {};
  B.R = { id: id || marca('r'), valor: r.valor || '', dataDespesa: r.dataDespesa || '', mexidos: {} };
  S.msg = ''; S.info = ''; S.tela = 'bolsoRecibo'; guardarBolso(); desenhar(); window.scrollTo(0, 0);
  verFotos(r.fotos);
}

/* A câmera às vezes derruba a página. O que estava sendo digitado volta, na mesma despesa. */
function guardarBolso() {
  try {
    if (S.tela === 'bolsoDespesa' || S.tela === 'bolsoRecibo') sessionStorage.setItem(CHAVE_DO_BOLSO, JSON.stringify({ tela: S.tela, D: B.D, R: B.R, volta: B.volta }));
  } catch (e) { /* vigia: sem armazenamento só se perde a recuperação depois da câmera */ }
}
function limparBolso() { try { sessionStorage.removeItem(CHAVE_DO_BOLSO); } catch (e) { /* vigia */ } }
function voltarAoRascunho() {
  var r = null;
  try { r = JSON.parse(sessionStorage.getItem(CHAVE_DO_BOLSO) || 'null'); } catch (e) { /* vigia: ilegível vale como nenhum */ }
  if (!r) return;
  if (r.tela === 'bolsoDespesa' && r.D && r.D.valores && achar(B.dados.despesas, r.D.id)) {
    B.D = r.D; B.R = r.R; B.volta = r.volta; S.tela = 'bolsoDespesa'; reporDespesa(); verFotos(achar(B.dados.despesas, r.D.id).fotos);
  } else if (r.R && r.R.id && r.R.mexidos) { B.R = r.R; S.tela = 'bolsoRecibo'; reporRecibo(); verFotos((achar(B.dados.recibos, r.R.id) || {}).fotos); }
}

// ---------------------------------------------------------------------------
//  Enviar
// ---------------------------------------------------------------------------

function esperandoSubir() { return B.fila.filter(function (f) { return f.estado === 'guardada'; }).length; }

/* A frase embaixo do botão. Vazio: pode enviar. */
function porQueNaoEnvia() {
  var d = B.dados, n = B.fila.length, faltam = (d && d.faltam || 0) + n;
  if (!temSinal()) return 'O envio precisa de sinal' + (!faltam ? '.' : faltam === 1 ? ' e da despesa preenchida.' : ' e das ' + faltam + ' despesas preenchidas.');
  if (B.guardando) return 'Guardando ' + (B.guardando === 1 ? 'a foto…' : B.guardando + ' fotos…');
  if (B.fila.some(function (f) { return f.estado === 'recusada'; })) return 'Uma foto não subiu. Tire essa da lista e fotografe de novo.';
  if (n) return n === 1 ? 'Falta 1 foto subir.' : 'Faltam ' + n + ' fotos subir.';
  if (!d) return 'A lista ainda não abriu.';
  if (!lista(d.despesas).length) return 'Tire a foto do primeiro comprovante.';
  if (faltam) return faltam === 1 ? 'Falta 1 despesa para preencher.' : 'Faltam ' + faltam + ' despesas para preencher.';
  return '';
}

function irParaOEnvio() {
  if (porQueNaoEnvia()) return;
  S.chaveEnvio = novaChave(); B.contas = null; S.msg = ''; S.info = ''; S.tela = 'bolsoEnvio'; desenhar();
}
function abrirConta() {
  B.C = { formaRecebimento: B.dados.conta && B.dados.conta.forma === 'PIX' ? 'PIX' : 'DEPOSITO', chavePix: '', banco: '', agencia: '', agenciaDigito: '', conta: '', contaDigito: '', tipoConta: 'Corrente' };
  S.msg = ''; S.tela = 'bolsoConta'; desenhar();
}
function mandarDestino(mudanca) {
  if (S.ocupado) return;
  S.ocupado = true; S.msg = ''; S.info = 'Salvando…'; desenhar();
  pedir(Object.assign({ acao: 'reembolsoDestino' }, mudanca)).then(function (r) {
    S.ocupado = false; S.info = '';
    if (!r.ok) { S.msg = r.erro || 'Não consegui salvar.'; return desenhar(); }
    chegou(r); B.C = null; B.contas = null; S.tela = 'bolsoEnvio'; desenhar();
  });
}
function enviarBolso(contaConferida) {
  if (S.ocupado) return;
  S.ocupado = true; S.msg = ''; S.info = 'Enviando…'; desenhar();
  pedir({ acao: 'enviarReembolso', chave: S.chaveEnvio, salvoEm: B.dados.salvoEm, contaConferida: contaConferida === true }).then(function (r) {
    S.ocupado = false; S.info = '';
    if (r.ok) { S.enviado = r; B.dados = null; B.contas = null; S.tela = 'bolsoEnviado'; limparBolso(); return desenhar(); }
    if (r.codigo === 'CONTA_DIFERENTE') { B.contas = lista(r.contas); S.msg = ''; S.tela = 'bolsoEnvio'; return desenhar(); }
    S.msg = r.erro || 'Não consegui enviar. Toque de novo.';
    if (r.codigo === 'REEMBOLSO_MUDOU' || r.codigo === 'FALTA_PREENCHER') {
      chegou(r.emAndamento);
      // A resposta do envio pode ter se perdido no caminho: aí o reembolso já não está em andamento, e a pessoa não deve refazer.
      if (r.emAndamento && !lista(r.emAndamento.despesas).length) S.msg = 'Este reembolso não está mais em andamento. Se você já tinha tocado em Enviar, ele foi recebido: confira em Meus caixas, no Financeiro.';
      S.tela = 'bolso';
    }
    if (r.codigo === 'FALTA_CONTA') { var m = S.msg; abrirConta(); S.msg = m; }
    desenhar();
  });
}

// ---------------------------------------------------------------------------
//  Desenho
// ---------------------------------------------------------------------------

function fotinha(url) { return '<span class="fin-mini">' + (url ? '<img alt="" src="' + h(url) + '">' : '') + '</span>'; }
function miniDe(x) { var f = lista(x.fotos)[0]; return f ? B.minis[f] || B.grandes[f] || '' : ''; }
function reais(v) { return v ? 'R$ ' + h(v) : '—'; }

function cartao(o) {
  return '<button type="button" class="fin-caixa fin-linha ' + (o.falta ? 'falta' : 'ok') + '" data-acao="' + o.acao + '" data-id="' + h(o.id) + '">' + fotinha(o.mini) +
    '<span class="fin-texto"><b>' + h(o.nome) + '</b><small>' + h(o.linha) + '</small></span><span class="fin-valor">' + o.valor + '</span></button>';
}
function cartaoDaDespesa(d, n) {
  var lendo = d.aLer && B.lendo === d.aLer;
  return cartao({
    acao: 'bolsoDespesa', id: d.id, mini: miniDe(d), falta: lista(d.faltas).length > 0, nome: d.fornecedor || 'Foto ' + n, valor: reais(d.valor),
    linha: lendo ? 'Lendo a foto…' : lista(d.faltas).length ? 'Falta preencher: ' + juntar(d.faltas) : [nomeDaClasse(d.idClassificacao), diaCurto(d.dataDespesa)].filter(String).join(' · ')
  });
}
function contaDoRecibo(r) {
  if (!r.comprovantes) return 'Nenhum comprovante';
  return (r.comprovantes === 1 ? '1 comprovante soma' : r.comprovantes + ' comprovantes somam') + ' R$ ' + r.soma +
    (r.valor ? ' · recibo de R$ ' + r.valor + (r.sentido ? ' · diferença de R$ ' + r.diferenca : '') : '');
}
function cartaoDoRecibo(r) {
  var ruins = comprovantesDe(r.id).filter(function (d) { return lista(d.faltas).length; }).length;
  var naFila = B.fila.filter(function (f) { return f.recibo === r.id; }).length;
  var faltas = lista(r.faltas).concat(ruins ? [ruins === 1 ? '1 comprovante' : ruins + ' comprovantes'] : [], naFila ? [naFila === 1 ? '1 foto subir' : naFila + ' fotos subirem'] : []);
  return cartao({ acao: 'bolsoRecibo', id: r.id, mini: miniDe(r), falta: faltas.length > 0, nome: 'Recibo de reembolso', valor: r.comprovantes ? reais(r.soma) : '—',
    linha: contaDoRecibo(r) + (faltas.length ? '. Falta: ' + juntar(faltas) : '') });
}
/* A foto que está no celular. Não abre: os dados dela só existem depois que ela sobe. */
function cartaoDaFila(f, n) {
  var recusada = f.estado === 'recusada';
  return '<div class="fin-caixa fin-linha falta">' + fotinha(f.mini) + '<span class="fin-texto"><b>' + (f.papel ? 'Foto do recibo' : 'Foto ' + n) + '</b><small>' +
    h(recusada ? 'Não entrou: ' + f.erro : B.enviando && temSinal() ? 'Subindo…' : 'Guardada neste celular, falta subir') + '</small></span><span class="fin-valor">—</span>' +
    '<button type="button" class="fin-x" data-acao="bolsoTirarDaFila" data-id="' + h(f.id) + '" aria-label="Tirar esta foto">×</button></div>';
}
/* Recibo que só existe nas fotos guardadas: sem sinal, é por aqui que a pessoa volta a ele. */
function recibosSoDaFila() {
  var vistos = {};
  return B.fila.filter(function (f) {
    if (!f.recibo || vistos[f.recibo] || achar(B.dados && B.dados.recibos, f.recibo)) return false;
    return (vistos[f.recibo] = true);
  }).map(function (f) {
    var n = B.fila.filter(function (x) { return x.recibo === f.recibo; }).length;
    return cartao({ acao: 'bolsoRecibo', id: f.recibo, mini: f.mini, falta: true, nome: 'Recibo de reembolso', valor: '—', linha: (n === 1 ? '1 foto guardada' : n + ' fotos guardadas') + ' neste celular, falta subir' });
  }).join('');
}

function botoesDeFoto(alvo) {
  var a = ' data-recibo-alvo="' + h(alvo.recibo || '') + '" data-papel="' + h(alvo.papel || '') + '"' + (B.guardando ? ' disabled' : '');
  return '<div class="fin-dois fin-fotografar"><button type="button" class="btn" data-acao="bolsoCamera"' + a + '>Câmera</button>' +
    '<button type="button" class="btn secundario" data-acao="bolsoGaleria"' + a + '>Galeria</button></div>';
}

function miolo() {
  var d = B.dados, despesas = lista(d && d.despesas), soltas = despesas.map(function (x, i) { return { x: x, n: i + 1 }; }).filter(function (y) { return !achar(d.recibos, y.x.recibo); });
  var naFila = B.fila.filter(function (f) { return !f.recibo; }), n = despesas.length;
  var cartoes = soltas.map(function (y) { return cartaoDaDespesa(y.x, y.n); }).join('') +
    naFila.map(function (f, i) { return cartaoDaFila(f, n + i + 1); }).join('') + lista(d && d.recibos).map(cartaoDoRecibo).join('') + recibosSoDaFila();
  var repetidas = lista(d && d.repetidas).map(function (p) { return '<div class="aviso atencao">A mesma foto está nas despesas ' + h(juntar(p.map(String))) + '. Confira se são gastos diferentes.</div>'; }).join('');
  return (n ? '<div class="fin-resumo">Em andamento · ' + (n === 1 ? '1 despesa' : n + ' despesas') + '<br><b>R$ ' + h(d.total) + '</b></div>' : '') +
    botoesDeFoto({}) + '<button type="button" class="btn secundario" data-acao="bolsoNovoRecibo">Lançar recibo de reembolso</button>' + repetidas +
    (cartoes ? '<h2 class="fin-h2">Despesas</h2>' + cartoes : '');
}
function rodapeDaLista() {
  var falta = porQueNaoEnvia();
  return '<button type="button" class="btn secundario" data-acao="bolsoDepois">Salvar e concluir depois</button>' +
    '<button type="button" class="btn" data-acao="bolsoEnviar"' + (falta ? ' disabled' : '') + '>Enviar para o Financeiro</button>' + (falta ? '<p class="fin-falta">' + h(falta) + '</p>' : '');
}
function telaDaLista() {
  return '<h1 class="fin-h1">Gastei do meu bolso</h1><span class="fin-sub">Tire as fotos agora e preencha quando quiser.</span>' +
    '<div id="bolsoMiolo">' + miolo() + '</div><div class="fin-rodape" id="bolsoRodape">' + rodapeDaLista() + '</div>';
}

function fotosDaDespesa() {
  var d = achar(B.dados && B.dados.despesas, B.D.id) || {};
  return (d.aLer && B.lendo === d.aLer ? '<p class="fin-sub" role="status">Lendo a foto…</p>' : '') +
    lista(d.fotos).map(function (f, i) {
      var url = B.grandes[f] || B.minis[f];
      return url ? '<img class="fin-grande" alt="Foto ' + (i + 1) + ' do comprovante" src="' + h(url) + '">' : '<p class="fin-sub">Foto ' + (i + 1) + ' guardada no Financeiro.</p>';
    }).join('') + (lista(d.fotos).length ? '' : '<div class="aviso atencao">Esta despesa está sem foto. Coloque a foto pelo computador, ou tire a despesa daqui e fotografe o comprovante.</div>');
}
function telaDaDespesa() {
  var v = B.D.valores, d = achar(B.dados && B.dados.despesas, B.D.id) || {};
  var campo = function (nome, rotulo, resto) { return '<label class="fin-campo"><span>' + rotulo + '</span><input data-bolso="' + nome + '" value="' + h(v[nome]) + '" ' + resto + '></label>'; };
  var classe = achar(B.dados && B.dados.classificacoes, v.idClassificacao);
  return '<h1 class="fin-h1">Despesa</h1><div id="bolsoFotos">' + fotosDaDespesa() + '</div><h2 class="fin-h2">Dados da despesa</h2>' +
    '<div class="fin-dois">' + campo('valor', 'Valor (R$)', 'inputmode="decimal" autocomplete="off" placeholder="0,00"') + campo('dataDespesa', 'Data', 'type="date" max="' + hojeISO() + '"') + '</div>' +
    campo('fornecedor', 'Onde foi', 'maxlength="60" autocomplete="off" placeholder="Ex.: Posto Exemplo"') +
    '<label class="fin-campo"><span>Classificação</span><select data-bolso="idClassificacao">' + opcoes(lista(B.dados && B.dados.classificacoes).map(function (c) { return [c.id, c.nome]; }), v.idClassificacao, 'Escolha…') + '</select>' +
    '<small class="fin-sub" id="bolsoDica">' + h(classe && classe.dica || '') + '</small></label>' +
    '<label class="fin-campo"><span id="bolsoOQueFoi">' + (v.tipoDocumento === 'RECIBO' ? 'O que foi' : 'O que foi (opcional)') + '</span><textarea data-bolso="descricao" maxlength="120" placeholder="Ex.: almoço da equipe">' + h(v.descricao) + '</textarea></label>' +
    '<div class="fin-dois"><label class="fin-campo"><span>Documento</span><select data-bolso="tipoDocumento">' + opcoes(TIPOS_DOC_DO_BOLSO, v.tipoDocumento) + '</select></label>' +
    campo('numDocumento', 'Número (opcional)', 'maxlength="40" autocomplete="off"') + '</div>' +
    (d.lidoPorIa ? '<label class="fin-conferi"><input type="checkbox" data-bolso="conferido"' + (v.conferido ? ' checked' : '') + '><span>Conferi: os dados foram lidos da foto e estão certos.</span></label>' : '') +
    '<button type="button" class="btn fantasma" data-acao="bolsoTirarDespesa"' + (S.ocupado ? ' disabled' : '') + '>Tirar esta despesa</button>' +
    '<div class="fin-rodape"><button type="button" class="btn" data-acao="bolsoSalvarDespesa"' + (S.ocupado ? ' disabled' : '') + '>Salvar despesa</button></div>';
}

function dentroDoRecibo() {
  var r = achar(B.dados && B.dados.recibos, B.R.id) || { fotos: [], faltas: [] }, itens = comprovantesDe(B.R.id);
  var daFila = B.fila.filter(function (f) { return f.recibo === B.R.id; });
  var url = lista(r.fotos)[0] && (B.grandes[r.fotos[0]] || B.minis[r.fotos[0]]);
  var papel = daFila.filter(function (f) { return f.papel; });
  return '<h2 class="fin-h2">Foto do recibo</h2>' + (r.aLer && B.lendo === r.aLer ? '<p class="fin-sub" role="status">Lendo a foto…</p>' : '') +
    (url ? '<img class="fin-grande" alt="Foto do recibo" src="' + h(url) + '">' : lista(r.fotos).length ? '<p class="fin-sub">Foto guardada no Financeiro.</p>' : '') +
    papel.map(function (f) { return cartaoDaFila(f, 1); }).join('') + botoesDeFoto({ recibo: B.R.id, papel: 'recibo' }) +
    '<h2 class="fin-h2">Comprovantes deste recibo</h2>' +
    (r.comprovantes ? '<div class="aviso ' + (r.sentido && r.valor ? 'atencao' : 'info') + '"><span>' + h(contaDoRecibo(r)) + '.' +
      (r.sentido < 0 && r.valor ? ' O envio só abre quando a soma não passar do recibo.' : r.sentido > 0 && r.valor ? ' Dá para enviar assim: o pagamento é o dos comprovantes.' : '') + '</span></div>' : '') +
    botoesDeFoto({ recibo: B.R.id }) +
    itens.map(function (d, i) { return cartaoDaDespesa(d, i + 1); }).join('') +
    daFila.filter(function (f) { return !f.papel; }).map(function (f, i) { return cartaoDaFila(f, itens.length + i + 1); }).join('');
}
function telaDoRecibo() {
  return '<h1 class="fin-h1">Recibo de reembolso</h1><span class="fin-sub">O recibo e os comprovantes que fazem parte dele.</span>' +
    '<div class="fin-dois"><label class="fin-campo"><span>Valor do recibo (R$)</span><input data-recibo="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + h(B.R.valor) + '"></label>' +
    '<label class="fin-campo"><span>Data</span><input data-recibo="dataDespesa" type="date" max="' + hojeISO() + '" value="' + h(B.R.dataDespesa) + '"></label></div>' +
    '<div id="bolsoRecibo">' + dentroDoRecibo() + '</div>' +
    (achar(B.dados && B.dados.recibos, B.R.id) ? '<button type="button" class="btn fantasma" data-acao="bolsoTirarRecibo"' + (S.ocupado ? ' disabled' : '') + '>Tirar este recibo</button>' : '') +
    '<div class="fin-rodape"><button type="button" class="btn" data-acao="bolsoSalvarRecibo"' + (S.ocupado ? ' disabled' : '') + '>Salvar recibo</button></div>';
}

function comparacao() {
  return B.contas.map(function (c) {
    return '<div class="fin-reprovado"><b>' + h(c.titulo) + '</b>' + lista(c.linhas).map(function (l) {
      return '<small>' + h(l.campo) + (l.mudou ? ' (mudou)' : '') + '<br>' + h(c.de) + ': ' + h(l.antes || '—') + '<br>Agora: ' + h(l.agora || '—') + '</small>';
    }).join('') + '</div>';
  }).join('');
}
function telaDoEnvio() {
  var d = B.dados, conta = d.conta || {}, off = S.ocupado ? ' disabled' : '';
  var falta = d.escolheBase && !d.idBase ? 'Escolha a base.' : !conta.texto ? 'Informe onde quer receber.' : '';
  return '<h1 class="fin-h1">Enviar o reembolso?</h1><div class="fin-resumo">' + (d.despesas.length === 1 ? '1 despesa' : d.despesas.length + ' despesas') + '<br><b>R$ ' + h(d.total) + '</b></div>' +
    lista(d.recibos).filter(function (r) { return r.sentido > 0; }).map(function (r) { return '<div class="aviso atencao">Recibo de R$ ' + h(r.valor) + ' com R$ ' + h(r.soma) + ' em comprovantes: o pedido vai com o valor dos comprovantes.</div>'; }).join('') +
    (d.escolheBase ? '<label class="fin-campo"><span>Base</span><select data-base="1"' + off + '>' + opcoes(lista(d.bases).map(function (b) { return [b.id, b.nome]; }), d.idBase, 'Escolha a base…') + '</select></label>' : '') +
    '<h2 class="fin-h2">Onde quer receber</h2><div class="fin-resumo">' + h(conta.texto || 'Nenhuma conta informada.') + '</div>' +
    '<button type="button" class="btn secundario" data-acao="bolsoConta"' + off + '>' + (conta.texto ? 'Receber em outra conta' : 'Informar a conta') + '</button>' +
    (B.contas ? '<div class="aviso atencao" role="alert"><span>A conta deste pedido é diferente. Confira antes de enviar.</span></div>' + comparacao() : '') +
    '<div class="fin-rodape"><button type="button" class="btn" data-acao="' + (B.contas ? 'bolsoContaCerta' : 'bolsoMandar') + '"' + (falta || S.ocupado ? ' disabled' : '') + '>' +
    (B.contas ? 'A conta está certa, enviar' : 'Enviar para o Financeiro') + '</button>' + (falta ? '<p class="fin-falta">' + falta + '</p>' : '') + '</div>';
}
function telaDaConta() {
  var c = B.C, campo = function (n, rotulo, resto) { return '<label class="fin-campo"><span>' + rotulo + '</span><input data-conta="' + n + '" autocomplete="off" value="' + h(c[n]) + '" ' + (resto || '') + '></label>'; };
  return '<h1 class="fin-h1">Onde quer receber</h1><label class="fin-campo"><span>Como quer receber</span><select data-conta="formaRecebimento">' +
    opcoes([['DEPOSITO', 'Depósito em conta'], ['PIX', 'Pix']], c.formaRecebimento) + '</select></label>' +
    (c.formaRecebimento === 'PIX' ? campo('chavePix', 'Chave Pix', 'maxlength="120"')
      : '<label class="fin-campo"><span>Banco</span><select data-conta="banco">' + opcoes(lista(B.dados.bancos).map(function (b) { return [b.codigo, b.texto]; }), c.banco, 'Escolha o banco…') + '</select></label>' +
        '<div class="fin-dois">' + campo('agencia', 'Agência', 'inputmode="numeric" maxlength="10"') + campo('agenciaDigito', 'Dígito (se houver)', 'maxlength="2"') + '</div>' +
        '<div class="fin-dois">' + campo('conta', 'Conta', 'inputmode="numeric" maxlength="20"') + campo('contaDigito', 'Dígito da conta', 'maxlength="2"') + '</div>' +
        '<label class="fin-campo"><span>Tipo de conta</span><select data-conta="tipoConta">' + opcoes([['Corrente', 'Corrente'], ['Poupança', 'Poupança']], c.tipoConta) + '</select></label>') +
    '<div class="fin-rodape"><button type="button" class="btn" data-acao="bolsoSalvarConta"' + (S.ocupado ? ' disabled' : '') + '>Salvar conta</button></div>';
}

function telaDoBolso() {
  var t = S.tela;
  if (t === 'bolsoAbrindo') return '<div class="carregando">Abrindo…</div>';
  if (t === 'bolsoFora') return '<h1 class="fin-h1">Gastei do meu bolso</h1><div class="fin-rodape"><button type="button" class="btn" data-acao="bolsoSistema">Abrir o Financeiro</button></div>';
  if (t === 'bolsoDespesa') return telaDaDespesa();
  if (t === 'bolsoRecibo') return telaDoRecibo();
  if (t === 'bolsoEnvio') return telaDoEnvio();
  if (t === 'bolsoConta') return telaDaConta();
  if (t === 'bolsoEnviado') {
    var r = S.enviado || {};
    return '<h1 class="fin-h1">Reembolso enviado</h1><div class="aviso info">' + h(r.proximoPasso || 'Enviado para o Financeiro.') + '</div><div class="fin-resumo">Total: <b>R$ ' + h(typeof r.total === 'number' ? r.total.toFixed(2).replace('.', ',') : r.total) + '</b></div>' +
      '<div class="fin-rodape"><button type="button" class="btn" data-acao="sair">Voltar ao app</button></div>';
  }
  return telaDaLista();
}

function avisoSemSinal() {
  return temSinal() || S.tela === 'bolsoEnviado' ? '' : '<div class="aviso atencao" role="status"><b>Sem sinal.</b><span>As fotos ficam guardadas neste celular e sobem sozinhas quando o sinal voltar.</span></div>';
}

/* Chegou foto, leitura ou sinal: muda só o que não é campo, para o teclado não fechar na mão de quem digita. */
function atualizarBolso() {
  if (!noBolso()) return;
  var troca = function (id, html) { var el = $(id); if (el) el.innerHTML = html(); };
  if ($('avisos')) $('avisos').innerHTML = avisoSemSinal() + htmlDosAvisos();
  if (S.tela === 'bolso') { troca('bolsoMiolo', miolo); troca('bolsoRodape', rodapeDaLista); }
  if (S.tela === 'bolsoDespesa') troca('bolsoFotos', fotosDaDespesa);
  if (S.tela === 'bolsoRecibo') troca('bolsoRecibo', dentroDoRecibo);
}

/* O voltar salva o que foi digitado. Sem sinal (ou com valor errado) ele fica e diz por quê; o segundo toque sai sem salvar. */
function voltarNoBolso() {
  if (S.ocupado) return true;
  if (S.tela === 'bolsoDespesa' || S.tela === 'bolsoRecibo') {
    var x = S.tela === 'bolsoDespesa' ? B.D : B.R, sair = S.tela === 'bolsoDespesa' ? sairDaDespesa : sairDoRecibo;
    if (!Object.keys(x.mexidos).length || x.avisou) { sair(); return true; }
    x.avisou = true;
    if (!temSinal()) { S.msg = 'Sem sinal para salvar o que você digitou. Espere o sinal, ou toque em voltar de novo para sair sem salvar.'; desenhar(); return true; }
    if (S.tela === 'bolsoDespesa') salvarDespesa(); else salvarRecibo();
    return true;
  }
  if (S.tela === 'bolsoEnvio') { B.contas = null; S.msg = ''; S.tela = 'bolso'; desenhar(); return true; }
  if (S.tela === 'bolsoConta') { S.msg = ''; S.tela = 'bolsoEnvio'; desenhar(); return true; }
  return false;
}

function tocouNoBolso(a, el) {
  var id = el.getAttribute('data-id');
  if (a === 'bolsoCamera' || a === 'bolsoGaleria') {
    B.alvo = { recibo: el.getAttribute('data-recibo-alvo'), papel: el.getAttribute('data-papel'), galeria: a === 'bolsoGaleria' };
    var campo = $(a === 'bolsoGaleria' ? 'arquivoGaleria' : 'arquivoFoto'); campo.value = ''; return campo.click();
  }
  if (S.ocupado) return;
  if (a === 'bolsoDespesa') return abrirDespesa(id);
  if (a === 'bolsoRecibo') return abrirRecibo(id);
  if (a === 'bolsoNovoRecibo') return abrirRecibo('');
  if (a === 'bolsoTirarDaFila') return tirarDaFila(id);
  if (a === 'bolsoDepois') return Casca.voltar();
  if (a === 'bolsoEnviar') return irParaOEnvio();
  if (a === 'bolsoSalvarDespesa') return salvarDespesa();
  if (a === 'bolsoSalvarRecibo') return salvarRecibo();
  if (a === 'bolsoTirarDespesa') { if (confirm('Tirar esta despesa e as fotos dela?')) gravarNoServidor({ acao: 'reembolsoTirar', despesa: B.D.id }, sairDaDespesa); return; }
  if (a === 'bolsoTirarRecibo') { if (confirm('Tirar este recibo? Os comprovantes dele continuam na lista.')) gravarNoServidor({ acao: 'reembolsoTirar', recibo: B.R.id }, sairDoRecibo); return; }
  if (a === 'bolsoConta') return abrirConta();
  if (a === 'bolsoSalvarConta') return mandarDestino({ conta: B.C });
  if (a === 'bolsoMandar') return enviarBolso(false);
  if (a === 'bolsoContaCerta') return enviarBolso(true);
  if (a === 'bolsoSistema') return Promise.resolve(Casca.abrirSistema()).then(function (r) { if (r && r.erro) { S.msg = r.erro; desenhar(); } });
}

function digitouNoBolso(el, tipo) {
  var c = el.getAttribute('data-bolso');
  if (c && B.D) {
    B.D.valores[c] = el.type === 'checkbox' ? el.checked : el.value; B.D.mexidos[c] = true; B.D.avisou = false; guardarBolso();
    if (c === 'idClassificacao') $('bolsoDica').textContent = (achar(B.dados.classificacoes, el.value) || {}).dica || '';
    if (c === 'tipoDocumento') $('bolsoOQueFoi').textContent = el.value === 'RECIBO' ? 'O que foi' : 'O que foi (opcional)';
    return;
  }
  c = el.getAttribute('data-recibo');
  if (c && B.R) { B.R[c] = el.value; B.R.mexidos[c] = true; B.R.avisou = false; return guardarBolso(); }
  c = el.getAttribute('data-conta');
  if (c && B.C) { B.C[c] = el.value; if (c === 'formaRecebimento' && tipo === 'change') desenhar(); return; }
  if (el.getAttribute('data-base') && tipo === 'change' && el.value) mandarDestino({ idBase: el.value });
}

function ligarBolso() {
  $('arquivoGaleria').addEventListener('change', function (e) { guardarFotos(e.target.files); });
  Casca.aoMudarOSinal(function (ha) {
    if (!noBolso()) return;
    atualizarBolso();
    if (ha) (B.dados ? Promise.resolve() : relerLista()).then(subirFotos).then(lerFotos);
  });
  // A pessoa preencheu no computador e voltou ao celular com a tela aberta.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && S.tela === 'bolso' && temSinal() && !S.ocupado) relerLista().then(subirFotos); });
}
