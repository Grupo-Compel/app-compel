/* documentos.js — o documento do carro e os laudos no App, também sem internet (casca 1.38.0; pedido 830).
 *
 * O contrato é o da Frota (docs/frota/830_CONTRATO_APP.md, no sgi-compel): `frota_listar_documentos_do_carro` e
 * `frota_obter_documento_do_carro`, em /frota/api/app, no mesmo servidor do login, com a sessão do aparelho.
 *
 * DESLIGADO POR PADRÃO, e quem liga é o servidor: enquanto ele não responder com a lista, nada aparece.
 *
 * APAGAR só com resposta boa do servidor (outra placa, documento que saiu, ou quem não dirige). Erro, recusa, sessão
 * vencida e falta de sinal nunca apagam: a cópia existe justamente para a hora em que nada responde.
 *
 * O celular pode ser de mais de uma pessoa: tudo é guardado por pessoa, e só quem entrou hoje vê o que é dela.
 */
'use strict';

var DOC_ESPERA_DA_LISTA_MS = 30000;
var DOC_ESPERA_DO_ARQUIVO_MS = 180000;   // até 7 MB em base64, em rede de campo
var DOC_INTERVALO_MS = 5 * 60000;        // entre duas conferências sem ninguém pedir
var DOC_DIAS_DO_VENCE_LOGO = 30;

/* `rec` é o que está no celular para a pessoa: a lista da última conferência e, em `copias`, o que já foi baixado. */
var DOC = { de: '', rec: null, baixando: {}, falhou: {}, aberto: '', paginas: null, urls: [], busca: null, escolhendo: false, erro: '', conferidaEm: 0, fila: null };

var docBanco = cascaBanco('app-compel-documentos', 1, { carros: 'chave', copias: 'id' });
function docId(chave, placa, tipo) { return chave + '|' + placa + '|' + tipo; }
/* "Tirar meus dados" pode acontecer com um download no meio: nada é gravado de quem já saiu do celular. */
function docAindaEAqui(chave) { return !!(E.pessoas[chave] && E.atual && E.atual.chave === chave); }
function docGravar(rec) { return docAindaEAqui(rec.chave) ? docBanco.gravar('carros', rec) : Promise.resolve(); }
function docApagarCopias(rec, tipos) {
  return Promise.all(tipos.map(function (t) {
    var c = rec.copias[t];
    delete rec.copias[t];
    return c ? docBanco.apagar('copias', docId(rec.chave, c.placa, t)) : null;
  }));
}

function docPostar(corpo, espera) {
  var login = enderecoDoLogin();
  if (!login) return Promise.reject({ semEndereco: true });
  corpo.app = 'casca'; corpo.versaoApp = VERSAO_APP;
  var controle = new AbortController(), relogio = setTimeout(function () { controle.abort(); }, espera);
  return fetch(new URL('/frota/api/app', login).href, { method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: controle.signal })
    .then(function (r) { return r.json(); })
    .then(function (r) { clearTimeout(relogio); return r || {}; }, function (e) { clearTimeout(relogio); throw e; });
}

/* ---------- o que já está no celular ---------- */
function docCarregar() {
  var chave = E.atual && E.atual.chave;
  if (!chave) return Promise.resolve();
  if (DOC.de === chave) return Promise.resolve();
  docEsquecerNaMemoria();
  DOC.de = chave;
  return docBanco.ler('carros', chave).then(function (rec) {
    if (DOC.de !== chave) return;
    DOC.rec = rec || null;
    if (rec) docRedesenhar();
  });
}
function docEsquecerNaMemoria() {
  docFecharDocumento();
  DOC.de = ''; DOC.rec = null; DOC.baixando = {}; DOC.falhou = {}; DOC.busca = null; DOC.escolhendo = false; DOC.erro = ''; DOC.conferidaEm = 0; DOC.fila = null;
}
function docRedesenhar() {
  // No Início e na tela do carro. Nas outras o redesenho tiraria a pessoa do que está fazendo.
  // Quem está digitando a placa não perde o cursor.
  if (document.activeElement && document.activeElement.id === 'placaDoCarro') return;
  if (E.tela === 'inicio' || (E.tela === 'carro' && !DOC.aberto)) desenhar();
}

/* ---------- conferir com o servidor e baixar ---------- */
/* Chamada ao chegar no Início e na tela do carro, quando o sinal volta e quando o app volta à frente. */
function prepararDocumentos(forcar) {
  var p = pessoaAtual(), chave = E.atual && E.atual.chave;
  if (!p || !chave || !entradaValeHoje()) return Promise.resolve();
  var fila;
  return docCarregar().then(function () {
    if (!p.sessao || !comSinal() || DOC.de !== chave) return null;
    if (DOC.fila) return DOC.fila;
    if (!forcar && DOC.conferidaEm && Date.now() - DOC.conferidaEm < DOC_INTERVALO_MS) return null;
    fila = DOC.fila = docConferir(p, chave).then(docBaixar).then(soltar, soltar);
    return fila;
  }).catch(function () { });
  // Sem redesenhar aqui: quem mudou a tela já redesenhou. Sem novidade (chave desligada, sem resposta), a tela não se mexe
  // sob o dedo de quem está usando (visto no T08, 31/12).
  function soltar() { if (DOC.fila === fila) DOC.fila = null; }
}

/* A placa escolhida em "Estou em outro carro" vale no dia em que foi escolhida; no outro dia, volta a do checklist. */
function docEscolhida(rec, p) {
  return rec && rec.escolhida && rec.escolhida.dia === diaNoFuso(new Date(), fusoDe(p)) ? rec.escolhida.placa : '';
}
function docConferir(p, chave) {
  var placa = docEscolhida(DOC.rec, p), pedido = { acao: 'frota_listar_documentos_do_carro', sessao: p.sessao };
  if (placa) pedido.placa = placa;
  return docPostar(pedido, DOC_ESPERA_DA_LISTA_MS).then(function (r) {
    if (DOC.de !== chave || !docAindaEAqui(chave)) return null;
    // A placa escolhida deixou de ser da base: volta à do checklist.
    if (!r.ok && r.recusa && placa && DOC.rec) { DOC.rec.escolhida = null; return docGravar(DOC.rec).then(function () { return docConferir(p, chave); }); }
    if (r.ok !== true) return null;
    DOC.conferidaEm = Date.now();
    return docAplicar(chave, r);
  });
}
/* A resposta boa do servidor é a única coisa que tira documento do celular. */
function docAplicar(chave, r) {
  var rec = DOC.rec || { chave: chave, placa: null, copias: {}, documentos: [] };
  DOC.rec = rec;
  rec.motivo = r.motivo || ''; rec.frase = r.frase || ''; rec.carrosDaBase = r.carrosDaBase || [];
  var apagar = [];
  if (r.motivo === 'NAO_DIRIGE') {
    docFecharDocumento();
    apagar = Object.keys(rec.copias);
    rec.placa = null; rec.documentos = []; rec.escolhida = null; rec.saiu = '';
  } else if (r.placa) {
    var mudou = rec.placa && rec.placa !== r.placa;
    if (mudou) {
      docFecharDocumento();
      if (Object.keys(rec.copias).length) rec.saiu = rec.placa;
      apagar = Object.keys(rec.copias); DOC.falhou = {}; DOC.busca = null;
    } else {
      // Mesmo carro: sai o que a Frota tirou (documento que não se aplica mais, ou sem arquivo).
      apagar = Object.keys(rec.copias).filter(function (t) { return !(r.documentos || []).some(function (d) { return d.tipo === t && d.temArquivo; }); });
    }
    rec.placa = r.placa; rec.origem = r.origem; rec.documentos = r.documentos || []; rec.conferidoEm = r.conferidoEm || new Date().toISOString();
    if (rec.saiu === rec.placa) rec.saiu = '';
  }
  // SEM_CARRO (sem checklist de hoje nem de ontem): o contrato não manda apagar, e a lista guardada continua.
  return docApagarCopias(rec, apagar).then(function () { return docGravar(rec); }).then(docRedesenhar);
}
function docFalta(d) { var c = DOC.rec.copias[d.tipo]; return d.temArquivo && (!c || c.versao !== d.versao || c.placa !== DOC.rec.placa); }
function docBaixar() {
  var chave = DOC.de, rec = DOC.rec, p = pessoaAtual();
  if (!p || !rec || !rec.placa || rec.motivo) return Promise.resolve();
  var placa = rec.placa, faltam = rec.documentos.filter(docFalta);
  if (!faltam.length) return Promise.resolve();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
  faltam.forEach(function (d) { DOC.baixando[d.tipo] = true; delete DOC.falhou[d.tipo]; });
  docRedesenhar();
  return faltam.reduce(function (fila, d) {
    return fila.then(function () {
      if (DOC.de !== chave || rec.placa !== placa || !docAindaEAqui(chave)) return null;
      return docPostar({ acao: 'frota_obter_documento_do_carro', sessao: p.sessao, placa: placa, tipo: d.tipo }, DOC_ESPERA_DO_ARQUIVO_MS).then(function (r) {
        if (r.ok !== true || r.placa !== placa || r.tipo !== d.tipo || !r.paginas || !r.paginas.length) { if (r.recusa) DOC.falhou[d.tipo] = r.erro || ''; return null; }
        if (DOC.de !== chave || rec.placa !== placa || !docAindaEAqui(chave)) return null;
        var paginas = r.paginas.map(function (g) { return { mime: g.mime, bytes: docBytes(g.base64) }; });
        return docBanco.gravar('copias', { id: docId(chave, placa, d.tipo), paginas: paginas }).then(function () {
          rec.copias[d.tipo] = { placa: placa, versao: r.versao, baixadoEm: new Date().toISOString() };
          return docGravar(rec);
        });
      }).catch(function () { /* sem resposta: a cópia anterior fica, e tenta na próxima */ }).then(function () {
        delete DOC.baixando[d.tipo]; docRedesenhar();
      });
    });
  }, Promise.resolve());
}
function docBytes(b64) {
  var bin = atob(b64), u = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

/* "Tirar meus dados deste celular". */
function documentosEsquecer(chave) {
  if (DOC.de === chave) docEsquecerNaMemoria();
  return docBanco.ler('carros', chave).then(function (rec) {
    if (!rec) return null;
    return docApagarCopias(rec, Object.keys(rec.copias)).then(function () { return docBanco.apagar('carros', chave); });
  }).catch(function () { });
}

/* ---------- o que aparece nas telas ---------- */
function docDiaMes(dia) { return dia.slice(8, 10) + '/' + dia.slice(5, 7); }
/* Quando foi, no fuso da base: "hoje às 6h12" ou "em 25/12 às 14h05". */
function docQuando(iso) {
  var p = pessoaAtual(), fuso = fusoDe(p), d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  var dia = diaNoFuso(d, fuso), hora = d.toLocaleTimeString('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).replace(/^0/, '').replace(':', 'h');
  return (dia === diaNoFuso(new Date(), fuso) ? 'hoje' : 'em ' + docDiaMes(dia)) + ' às ' + hora;
}
/* A validade do documento na lista guardada: { texto, selo, classe }. A conta é feita aqui, com o dia de hoje, para
   continuar certa dias depois sem sinal. */
function docValidade(d) {
  var hoje = diaNoFuso(new Date(), fusoDe(pessoaAtual()));
  if (d.situacao === 'REPROVADO') return { texto: 'laudo reprovado', selo: 'Reprovado', classe: 'atraso' };
  if (d.validade) {
    var dias = diasEntre(hoje, d.validade);
    if (dias < 0) return { texto: 'venceu em ' + brDe(d.validade), selo: 'Vencido', classe: 'atraso' };
    if (dias <= DOC_DIAS_DO_VENCE_LOGO) return { texto: (dias === 0 ? 'vence hoje' : dias === 1 ? 'vence amanhã' : 'vence em ' + dias + ' dias') + ' (' + docDiaMes(d.validade) + ')', selo: 'Vence logo', classe: 'andando' };
    return { texto: 'vale até ' + brDe(d.validade) };
  }
  if (d.situacao === 'VENCIDO') return { texto: 'vencido', selo: 'Vencido', classe: 'atraso' };
  return { texto: d.situacao === 'EM_DIA' ? 'em dia' : 'sem data na Frota' };
}
function docTemCarro() { var r = DOC.rec; return !!(r && DOC.de === (E.atual && E.atual.chave) && r.motivo !== 'NAO_DIRIGE' && (r.placa || r.motivo === 'SEM_CARRO')); }
function docGuardados() { var r = DOC.rec; return r.documentos.filter(function (d) { return r.copias[d.tipo]; }).length; }
function htmlDoCartaoDoCarro() {
  if (!docTemCarro()) return '';
  var r = DOC.rec, comArquivo = r.documentos.filter(function (d) { return d.temArquivo; }).length, n = docGuardados(), baixando = Object.keys(DOC.baixando).length;
  var situacao = !r.placa ? 'Informe a placa para baixar' : baixando ? 'Baixando…' : !n ? 'Ainda não baixado neste celular' : n < comArquivo ? n + ' de ' + comArquivo + ' no celular' : 'No celular, abre sem internet';
  return '<p class="etiqueta n-secao">Carro</p><button type="button" class="cartao app-pessoal app-carro" id="cartaoCarro" data-acao="verCarro">' +
    '<b class="app-titulo">Documentos do carro' + (r.placa ? ' · ' + esc(r.placa) : '') + '</b><span class="app-data">' + situacao + '</span></button>';
}
function docLinha(d) {
  var r = DOC.rec, c = r.copias[d.tipo], v = docValidade(d), falhou = DOC.falhou[d.tipo];
  var selo = DOC.baixando[d.tipo] ? ['Baixando', 'andando'] : !d.temArquivo ? ['Sem cópia', 'atraso'] : v.selo ? [v.selo, v.classe] : c ? ['No celular', 'feito'] : ['Não baixado', 'andando'];
  var sub = !d.temArquivo ? 'sem arquivo na Frota' : c ? 'baixado ' + docQuando(c.baixadoEm) : falhou ? falhou : 'ainda não baixado';
  if (c && c.versao !== d.versao) sub += ' · chegou versão nova';
  return '<button type="button" class="cartao app-documento" data-acao="abrirDocumento" data-tipo="' + esc(d.tipo) + '"' + (c ? '' : ' disabled') + '>' +
    '<span class="app-documento-texto"><b class="app-titulo">' + esc(d.rotulo) + '</b><span class="app-texto">' + esc(v.texto) + '</span><span class="app-data">' + esc(sub) + '</span></span>' +
    '<span class="selo ' + selo[1] + '">' + selo[0] + '</span></button>';
}
function htmlDaBusca() {
  var r = DOC.rec, lista = r.carrosDaBase || [];
  if (!lista.length) return '';
  if (DOC.busca === null) return '<button type="button" class="btn secundario" data-acao="outroCarro">' + (r.placa ? 'Estou em outro carro' : 'Informar a placa') + '</button>';
  return '<div class="cartao"><div class="campo"><label for="placaDoCarro">Placa (carros da sua base)</label>' +
    '<input id="placaDoCarro" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" value="' + esc(DOC.busca) + '"></div></div>' +
    '<div id="carrosAchados">' + htmlDosAchados() + '</div>' +
    '<div class="aviso info">' + (comSinal() ? 'Os documentos do carro anterior saem do celular.' : 'Precisa de internet para baixar os documentos de outro carro.') + '</div>';
}
function htmlDosAchados() {
  var t = String(DOC.busca || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), r = DOC.rec;
  if (t.length < 2) return '<p class="app-texto">Digite o começo da placa.</p>';
  var achados = (r.carrosDaBase || []).filter(function (x) { return x.placa !== r.placa && x.placa.replace(/[^A-Z0-9]/g, '').indexOf(t) === 0; }).slice(0, 8);
  if (!achados.length) return '<p class="app-texto">Nenhum carro da sua base com essa placa.</p>';
  return achados.map(function (x) {
    return '<button type="button" class="cartao app-documento" data-acao="escolherCarro" data-placa="' + esc(x.placa) + '"' + (comSinal() && !DOC.escolhendo ? '' : ' disabled') + '>' +
      '<span class="app-documento-texto"><b class="app-titulo">' + esc(x.placa) + '</b><span class="app-texto">' + esc(x.tipo) + '</span></span><span class="selo feito">Escolher</span></button>';
  }).join('');
}
/* O vencido e o reprovado também abrem (a pessoa precisa ver o que há no carro), com a tarja em cima da página. */
function docTarja(d) {
  var v = d.tipo ? docValidade(d) : {};
  if (v.selo !== 'Vencido' && v.selo !== 'Reprovado') return '';
  return '<div class="aviso erro" id="tarja"><b>' + (v.selo === 'Reprovado' ? 'LAUDO REPROVADO' : 'VENCIDO' + (d.validade ? ' em ' + brDe(d.validade) : '')) + '</b></div>';
}
function htmlDoDocumento() {
  var r = DOC.rec, d = r.documentos.filter(function (x) { return x.tipo === DOC.aberto; })[0] || { rotulo: 'Documento' };
  var corpo = !DOC.paginas ? '<div class="carregando">Abrindo…</div>' : DOC.paginas.map(function (g, i) {
    if (g.mime !== 'application/pdf') return '<img class="app-documento-pagina" src="' + g.url + '" alt="' + esc(d.rotulo) + ', página ' + (i + 1) + '">';
    return '<a class="btn" id="abrirPdf" href="' + g.url + '" target="_blank" rel="noopener">Abrir o documento</a>' +
      (g.arquivo ? '<button type="button" class="btn secundario" data-acao="compartilharPdf">Abrir em outro aplicativo</button>' : '');
  }).join('');
  return '<p class="etiqueta n-secao app-sem-margem">' + esc(d.rotulo) + ' · ' + esc(r.placa) + '</p>' + mensagens() +
    (r.copias[DOC.aberto] ? '<p class="app-data">Baixado ' + docQuando(r.copias[DOC.aberto].baixadoEm) + '.</p>' : '') + docTarja(d) + corpo +
    '<div class="aviso atencao"><span><b>Na fiscalização:</b> se o agente não conseguir consultar o carro no sistema dele, a regra aceita o <b>documento impresso que está no carro</b> ou o aplicativo oficial do trânsito. Esta cópia é de apoio.</span></div>' +
    '<button type="button" class="btn secundario" data-acao="fecharDocumento">Voltar aos documentos</button>';
}
function telaCarro() {
  var r = DOC.rec;
  if (!r || DOC.de !== E.atual.chave) return '<div class="conteudo"><div class="carregando">Abrindo…</div></div>';
  if (DOC.aberto) return '<div class="conteudo">' + htmlDoDocumento() + '</div>';
  var h = '<p class="etiqueta n-secao app-sem-margem">Documentos do carro' + (r.placa ? ' · ' + esc(r.placa) : '') + '</p>' + mensagens();
  if (r.motivo === 'NAO_DIRIGE') return '<div class="conteudo">' + h + '<div class="vazio" id="naoDirige">' + esc(r.frase) + '</div></div>';
  // Um aviso só sobre de onde veio o carro. Quem o escolheu hoje não lê "carro de ontem" nem "hoje você está no".
  if (r.placa && docEscolhida(r, pessoaAtual()) === r.placa) {
    h += '<div class="aviso info" id="escolhido">Você escolheu este carro ' + docQuando(r.escolhida.em).replace('hoje ', '') + '.</div>';
  } else {
    var deOntem = !r.motivo && r.origem === 'ontem';
    if (r.saiu) h += '<div class="aviso info" id="carroMudou"><span>' + (deOntem ? '' : 'Hoje você está no <b>' + esc(r.placa) + '</b>. ') + 'Os documentos do ' + esc(r.saiu) + ' saíram deste celular.</span></div>';
    if (r.motivo === 'SEM_CARRO') h += '<div class="aviso atencao" id="semCarro">' + esc(r.placa ? 'Não achei o checklist de hoje nem de ontem. Abaixo, os documentos do ' + r.placa + ', conferidos ' + docQuando(r.conferidoEm) + '.' : r.frase) + '</div>';
    else if (deOntem) h += '<div class="aviso atencao" id="carroDeOntem"><span><b>Carro de ontem.</b> O checklist de hoje ainda não chegou.</span></div>';
  }
  if (r.placa) {
    var n = docGuardados(), dias = r.conferidoEm ? diasEntre(diaNoFuso(new Date(r.conferidoEm), fusoDe(pessoaAtual())), diaNoFuso(new Date(), fusoDe(pessoaAtual()))) : 0;
    if (!n) h += '<div class="aviso atencao" id="naoBaixado"><span>Os documentos do <b>' + esc(r.placa) + '</b> ainda não foram baixados. ' + (comSinal() ? 'Espere baixar antes de sair.' : 'Ligue a internet uma vez antes de sair.') + '</span></div>';
    else if (dias >= 2) h += '<div class="aviso atencao" id="copiaAntiga">Cópia conferida há ' + dias + ' dias. Pode ter mudado: atualize quando tiver sinal.</div>';
    else h += '<div class="aviso info" id="guardado"><span>Guardado neste celular. Abre <b>sem internet</b>. Conferido ' + docQuando(r.conferidoEm) + '.</span></div>';
    h += r.documentos.map(docLinha).join('');
  }
  return '<div class="conteudo">' + h + htmlDaBusca() + '</div>';
}

/* ---------- os toques ---------- */
function docFecharDocumento() {
  DOC.urls.forEach(function (u) { URL.revokeObjectURL(u); });
  DOC.urls = []; DOC.aberto = ''; DOC.paginas = null;
}
function abrirDocumento(tipo) {
  var r = DOC.rec, c = r && r.copias[tipo];
  if (!c) return;
  docFecharDocumento();
  DOC.aberto = tipo;
  desenhar(); window.scrollTo(0, 0);
  return docBanco.ler('copias', docId(r.chave, c.placa, tipo)).then(function (g) {
    if (DOC.aberto !== tipo) return;
    if (!g) {
      // O navegador apagou o arquivo por conta própria: baixa de novo na próxima vez.
      delete r.copias[tipo]; docFecharDocumento(); E.erro = 'Este documento não está mais no celular. Ligue a internet para baixar de novo.';
      return docGravar(r).then(desenhar).then(function () { return prepararDocumentos(true); });
    }
    DOC.paginas = g.paginas.map(function (x) {
      var blob = new Blob([x.bytes], { type: x.mime }), url = URL.createObjectURL(blob), arquivo = null;
      DOC.urls.push(url);
      if (x.mime === 'application/pdf' && window.File && navigator.canShare) {
        var f = new File([blob], tipo + '-' + c.placa + '.pdf', { type: x.mime });
        if (navigator.canShare({ files: [f] })) arquivo = f;
      }
      return { mime: x.mime, url: url, arquivo: arquivo };
    });
    desenhar();
  });
}
function compartilharDocumento() {
  var g = DOC.paginas && DOC.paginas.filter(function (x) { return x.arquivo; })[0];
  if (g) navigator.share({ files: [g.arquivo] }).catch(function () { });
}
function escolherCarro(placa) {
  var p = pessoaAtual(), chave = E.atual.chave, r = DOC.rec;
  if (!p || !r || !comSinal() || DOC.escolhendo) return;
  DOC.escolhendo = true; E.erro = ''; desenhar();
  // Só vira a escolha da pessoa depois que o servidor responde com ela: sem resposta, o carro de antes continua.
  // A escolha ocupa a fila desde o toque: uma conferência disparada no meio (sinal que volta) esperaria a mesma fila, em
  // vez de perguntar sem a placa e trazer de volta o carro do checklist, apagando o recém-baixado (Revisão 2 nº 3982).
  var fila = DOC.fila = (DOC.fila || Promise.resolve()).then(function () {
    return docPostar({ acao: 'frota_listar_documentos_do_carro', sessao: p.sessao, placa: placa }, DOC_ESPERA_DA_LISTA_MS);
  }).then(function (resp) {
    if (DOC.de !== chave) return null;
    DOC.escolhendo = false;
    if (resp.ok !== true || resp.placa !== placa) return mostrarErro(resp.erro || 'Não consegui buscar os documentos agora.');
    DOC.busca = null; DOC.conferidaEm = Date.now();
    DOC.rec.escolhida = { placa: placa, dia: diaNoFuso(new Date(), fusoDe(p)), em: new Date().toISOString() };
    return docAplicar(chave, resp).then(docBaixar);
  }).catch(function () {
    if (DOC.de !== chave) return;
    DOC.escolhendo = false; mostrarErro('Sem resposta: os documentos de outro carro precisam de internet.');
  }).then(function () {
    if (DOC.fila === fila) { DOC.fila = null; docRedesenhar(); }
  });
  return fila;
}
document.addEventListener('input', function (ev) {
  if (!ev.target || ev.target.id !== 'placaDoCarro') return;
  DOC.busca = ev.target.value;
  var lista = $('carrosAchados'); if (lista) lista.innerHTML = htmlDosAchados();
});
window.addEventListener('online', function () { if (telaLogada()) prepararDocumentos(true); });
document.addEventListener('visibilitychange', function () { if (!document.hidden && telaLogada()) prepararDocumentos(); });
