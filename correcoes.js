/* correcoes.js — a foto da correção de um item de notificação, também sem internet (casca 1.39.0; pedido 840).
 *
 * O contrato é o das Notificações: `notificacoes_meus_itens` e `notificacoes_enviar_prova`, em /notificacoes/api/app,
 * no mesmo servidor do login, com a sessão do aparelho. Só vem o que está no nome de quem entrou.
 *
 * DESLIGADO POR PADRÃO, e quem liga é o servidor: enquanto ele não responder com item, nada aparece.
 *
 * A foto entra numa fila no celular ANTES de qualquer envio, com a hora do aparelho, e só sai dela quando o servidor
 * confirma. Recusa definitiva fica guardada com o motivo, para a pessoa ler e apagar. O `envio` (identificador feito
 * aqui) faz o servidor ignorar a repetição, então tentar de novo nunca duplica.
 */
'use strict';

var COR_ESPERA_DA_LISTA_MS = 30000;
var COR_ESPERA_DO_ENVIO_MS = 90000;
var COR_INTERVALO_MS = 60000;            // entre duas consultas da lista sem ninguém pedir
var COR_TETO_DA_FOTO = 400 * 1024;
var COR_LINK = 'app-compel-item';        // o ?item= do link, guardado até a pessoa entrar

var COR = { de: '', lista: null, envios: [], rascunho: null, id: '', conferidaEm: 0, fila: null, enviando: null, repetir: false, aviso: '' };

var corBanco = cascaBanco('app-compel-correcoes', 1, { listas: 'chave', envios: 'id' });

/* O link (?item=) e o QR (?veiculo=, ainda sem uso: o código só passa a ser gerado depois) saem do endereço na hora. O
   item espera a entrada normal do App. */
(function () {
  var q = new URLSearchParams(location.search), item = q.get('item');
  if (item === null && q.get('veiculo') === null) return;
  if (item && /^[A-Za-z0-9._:-]{1,80}$/.test(item)) { try { sessionStorage.setItem(COR_LINK, item); } catch (e) { } }
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { }
})();

function corPostar(corpo, espera) {
  var login = enderecoDoLogin();
  if (!login) return Promise.reject({ semEndereco: true });
  corpo.app = 'casca'; corpo.versaoApp = VERSAO_APP;
  var controle = new AbortController(), relogio = setTimeout(function () { controle.abort(); }, espera);
  return fetch(new URL('/notificacoes/api/app', login).href, { method: 'POST', body: JSON.stringify(corpo), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: controle.signal })
    .then(function (r) { return r.json(); })
    .then(function (r) { clearTimeout(relogio); return r || {}; }, function (e) { clearTimeout(relogio); throw e; });
}

function corChave() { return E.atual && E.atual.chave || ''; }
function corEsquecerNaMemoria() {
  corLargarRascunho();
  COR.de = ''; COR.lista = null; COR.id = ''; COR.conferidaEm = 0; COR.fila = null; COR.aviso = '';
}
function corRedesenhar() {
  // Quem está escrevendo a observação não perde o cursor.
  if (document.activeElement && document.activeElement.id === 'corObs') return;
  if (telaLogada() && ['inicio', 'correcoes', 'correcao', 'envio'].indexOf(E.tela) >= 0) desenhar();
}
function corLerFila() {
  return corBanco.listar('envios').then(function (l) {
    COR.envios = (l || []).sort(function (a, b) { return a.horaDoAparelho < b.horaDoAparelho ? -1 : 1; });
  });
}
function corCarregar() {
  var chave = corChave();
  if (!chave) return Promise.resolve();
  if (COR.de === chave) return corLerFila();
  corEsquecerNaMemoria();
  COR.de = chave;
  return Promise.all([corBanco.ler('listas', chave), corLerFila()]).then(function (v) {
    if (COR.de !== chave) return;
    COR.lista = v[0] || null;
    // Sem nada guardado, nada a mostrar: redesenhar à toa mexeria na tela de quem não tem item.
    if (COR.lista || COR.envios.length) corRedesenhar();
  });
}

/* Chamada ao chegar no Início e nas telas da correção, quando o sinal volta e quando o app volta à frente: manda o que
   espera e relê a lista. Sem resposta boa, a lista guardada continua. */
function prepararCorrecoes(forcar) {
  var p = pessoaAtual(), chave = corChave();
  if (!p || !chave || !entradaValeHoje()) return Promise.resolve();
  return corCarregar().then(corEnviar).then(function () {
    if (!p.sessao || !comSinal() || COR.de !== chave) return null;
    if (COR.fila) return COR.fila;
    if (!forcar && COR.conferidaEm && Date.now() - COR.conferidaEm < COR_INTERVALO_MS) return null;
    var fila = COR.fila = corConsultar(p, chave).then(soltar, soltar);
    function soltar() { if (COR.fila === fila) COR.fila = null; }
    return fila;
  }).catch(function () { });
}
function corConsultar(p, chave) {
  return corPostar({ acao: 'notificacoes_meus_itens', sessao: p.sessao }, COR_ESPERA_DA_LISTA_MS).then(function (r) {
    if (r.ok !== true || !Array.isArray(r.itens) || COR.de !== chave || !E.pessoas[chave]) return null;
    COR.conferidaEm = Date.now();
    var antes = JSON.stringify(COR.lista && COR.lista.itens || []);
    COR.lista = { chave: chave, itens: r.itens, conferidoEm: r.conferidoEm || new Date().toISOString() };
    return corBanco.gravar('listas', COR.lista).then(function () { if (antes !== JSON.stringify(r.itens)) corRedesenhar(); });
  });
}

/* O item do link, depois da entrada. */
function corAbrirDoLink() {
  var id = '';
  try { id = sessionStorage.getItem(COR_LINK) || ''; } catch (e) { }
  if (!id || !E.atual || !telaLogada()) return;
  try { sessionStorage.removeItem(COR_LINK); } catch (e) { }
  corAbrir(id);
}
function corAbrir(id) {
  corLargarRascunho();
  COR.id = id; COR.aviso = '';
  irPara('correcao');
  return prepararCorrecoes(true).then(function () {
    if (COR.id !== id || corItem(id)) return corRedesenhar();
    var p = pessoaAtual();
    if (!p || !p.sessao || !comSinal()) { COR.aviso = 'Conecte o celular para abrir este item.'; return corRedesenhar(); }
    // Fora da lista: quem diz o porquê é o servidor.
    return corPostar({ acao: 'notificacoes_meus_itens', sessao: p.sessao, item: id }, COR_ESPERA_DA_LISTA_MS).then(function (r) {
      COR.aviso = r.recusa && r.erro ? r.erro : 'Este item não apareceu na sua lista.';
    }, function () { COR.aviso = 'Sem resposta. Tente de novo com sinal.'; }).then(corRedesenhar);
  });
}

/* ---------- a foto e a fila ---------- */
function corLargarRascunho() {
  if (COR.rascunho && COR.rascunho.url) URL.revokeObjectURL(COR.rascunho.url);
  COR.rascunho = null;
}
function corRascunho(id) {
  if (!COR.rascunho || COR.rascunho.item !== id) { corLargarRascunho(); COR.rascunho = { item: id, foto: null, url: '', obs: '' }; }
  return COR.rascunho;
}
function corEscolherFoto(arquivo) {
  var id = COR.id;
  if (!arquivo || !id) return Promise.resolve();
  return cascaReduzirFoto(arquivo, [1600, 1280, 1024, 800], COR_TETO_DA_FOTO, []).then(function (f) {
    if (COR.id !== id) return;
    if (f.blob.size > COR_TETO_DA_FOTO) throw new Error('grande');
    var r = corRascunho(id);
    if (r.url) URL.revokeObjectURL(r.url);
    r.foto = f.blob; r.url = URL.createObjectURL(f.blob);
    E.erro = ''; desenhar();
  }).catch(function () { mostrarErro('Não consegui ler esta foto. Tire outra.'); });
}
function corIdNovo() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return (Math.random() * 16 | 0).toString(16); });
}
function corGuardarEnvio(ultima) {
  var chave = corChave(), item = corItem(COR.id), r = COR.rascunho;
  if (!item || !r || !r.foto || r.item !== item.id || r.gravando) return Promise.resolve();
  r.gravando = true;
  var envio = { id: corIdNovo(), chave: chave, item: item.id, titulo: item.titulo || '', foto: r.foto,
                horaDoAparelho: new Date().toISOString(), observacao: (r.obs || '').trim().slice(0, 500), ultima: !!ultima, estado: 'esperando', erro: '' };
  return corBanco.gravar('envios', envio).then(function () {
    corLargarRascunho();
    E.erro = '';
    E.ok = comSinal() ? 'Foto guardada. Enviando…' : 'Sem sinal. A foto ficou guardada neste celular e sobe quando houver internet, com o App aberto.';
    return corLerFila().then(desenhar);
  }, function () { r.gravando = false; mostrarErro('Não consegui guardar a foto neste celular. Libere espaço e tente de novo.'); })
    .then(function () { return prepararCorrecoes(true); }).then(function () {
      if (!comSinal() || E.tela !== 'correcao') return;
      var ficou = COR.envios.filter(function (x) { return x.id === envio.id; })[0];
      // Recusada ou não subiu: o quadro da própria foto já diz, e o "Enviando…" sai.
      E.ok = ficou ? '' : envio.ultima ? 'Enviado para conferência.' : 'Foto enviada.';
      desenhar();
    });
}
function corBase64(blob) {
  return new Promise(function (ok, falha) {
    var l = new FileReader();
    l.onload = function () { ok(String(l.result).split(',')[1] || ''); };
    l.onerror = falha;
    l.readAsDataURL(blob);
  });
}
/* Um de cada vez, o mais antigo primeiro. Se uma foto de um item não sobe, as seguintes dele esperam: a última é a que
   manda o item para conferência. Sem rede, para. */
function corEnviar() {
  // Quem chega com um envio em andamento pode ter guardado uma foto depois da leitura da fila: roda outra vez no fim.
  if (COR.enviando) { COR.repetir = true; return COR.enviando; }
  if (!comSinal() || !entradaValeHoje()) return Promise.resolve();
  var presos = {}, semRede = false, mexeu = false;
  var tudo = corLerFila().then(function () {
    // Item com foto recusada espera a pessoa apagá-la: senão a última o mandaria para conferência faltando uma.
    COR.envios.forEach(function (x) { if (x.estado === 'recusado') presos[x.chave + x.item] = true; });
    return COR.envios.filter(function (x) { return x.estado === 'esperando'; }).reduce(function (fila, x) {
      return fila.then(function () {
        var p = E.pessoas[x.chave];
        if (semRede || presos[x.chave + x.item] || !p || !p.sessao) return null;
        return corBase64(x.foto).then(function (b64) {
          var pedido = { acao: 'notificacoes_enviar_prova', sessao: p.sessao, item: x.item, envio: x.id, foto: { mime: 'image/jpeg', base64: b64 }, horaDoAparelho: x.horaDoAparelho, ultima: x.ultima };
          if (x.observacao) pedido.observacao = x.observacao;
          return corPostar(pedido, COR_ESPERA_DO_ENVIO_MS);
        }).then(function (r) {
          if (!E.pessoas[x.chave]) return null;
          mexeu = true;
          if (r.ok === true) return corBanco.apagar('envios', x.id).then(function () { if (x.chave === COR.de) COR.conferidaEm = 0; });
          presos[x.chave + x.item] = true;
          if (r.recusa && r.permanente) x.estado = 'recusado';
          x.erro = r.erro || '';
          return corBanco.gravar('envios', x);
        }, function () { semRede = true; });
      });
    }, Promise.resolve());
  }).then(corLerFila).then(soltar, soltar);
  function soltar() {
    COR.enviando = null; if (mexeu) corRedesenhar();
    if (COR.repetir) { COR.repetir = false; return corEnviar(); }
  }
  COR.enviando = tudo;
  return tudo;
}
function corApagarEnvio(id) {
  if (!window.confirm('Apagar esta foto? Ela não foi enviada.')) return;
  return corBanco.apagar('envios', id).then(corLerFila).then(desenhar).then(corEnviar);
}
function corMinhasEsperando() { return COR.envios.filter(function (x) { return x.chave === corChave(); }); }
function correcoesPorEnviar(chave) {
  return corBanco.listar('envios').then(function (l) { return (l || []).filter(function (x) { return x.chave === chave; }).length; }).catch(function () { return 0; });
}
/* "Tirar meus dados deste celular": a lista e as fotos saem. */
function correcoesEsquecer(chave) {
  if (COR.de === chave) corEsquecerNaMemoria();
  return corBanco.listar('envios').then(function (l) {
    return Promise.all((l || []).filter(function (x) { return x.chave === chave; }).map(function (x) { return corBanco.apagar('envios', x.id); }));
  }).then(function () { return corBanco.apagar('listas', chave); }).then(corLerFila).catch(function () { });
}

/* ---------- o que aparece nas telas ---------- */
function corItens() { return COR.lista && COR.de === corChave() && COR.lista.itens || []; }
function corItem(id) { return corItens().filter(function (x) { return x.id === id; })[0]; }
function corPorCorrigir(i) { return i.situacao === 'aberto' || i.situacao === 'devolvido'; }
/* A conta do vencido é feita aqui, com o dia de hoje, para continuar certa dias depois sem sinal. */
function corVencido(i) { return corPorCorrigir(i) && !!i.prazo && i.prazo < diaNoFuso(new Date(), fusoDe(pessoaAtual())); }
var COR_SITUACOES = { aberto: ['Aberto', 'app-azul'], devolvido: ['Devolvido', 'andando'], para_conferir: ['Para conferir', 'andando'], concluido: ['Concluído', 'feito'] };
/* As cores da Tratativa, sempre com o nome escrito. */
function corSelos(i) {
  var s = COR_SITUACOES[i.situacao] || [i.situacao, ''];
  return (corVencido(i) ? '<span class="selo atraso">Vencido</span> ' : '') + '<span class="selo ' + s[1] + '">' + esc(s[0]) + '</span>';
}
function corLegenda(i) {
  return [i.veiculo, i.prazo ? 'até ' + i.prazo.slice(8, 10) + '/' + i.prazo.slice(5, 7) : ''].filter(Boolean).map(esc).join(' · ');
}
function corPlural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
function htmlDoCartaoDasCorrecoes() {
  var l = corItens();
  if (!l.length) return '';
  var n = l.filter(corPorCorrigir).length, v = l.filter(corVencido).length;
  return '<p class="etiqueta n-secao">Para você corrigir</p><button type="button" class="cartao app-pessoal app-carro" id="cartaoCorrecoes" data-acao="verCorrecoes">' +
    '<b class="app-titulo">' + (n ? corPlural(n, 'item', 'itens') : 'Nada pendente') + '</b>' +
    (v ? '<span><span class="selo atraso">' + corPlural(v, 'vencido', 'vencidos') + '</span></span>' : '') +
    '<span class="app-data">Ver os itens e mandar a foto</span></button>';
}
function telaCorrecoes() {
  var l = corItens(), h = '<div class="conteudo"><h1>Para você corrigir</h1>' + mensagens();
  if (!l.length) h += '<p class="vazio">Nenhum item no seu nome.</p>';
  h += l.map(function (i) {
    var esperando = corMinhasEsperando().filter(function (x) { return x.item === i.id; }).length;
    return '<button type="button" class="cartao app-carro app-correcao" data-acao="verCorrecao" data-id="' + esc(i.id) + '"><b class="app-titulo">' + esc(i.titulo) + '</b>' +
      // O título repete entre os itens da mesma notificação: quem separa é o que fazer.
      '<span class="app-texto">' + esc(i.oQueFazer) + '</span>' +
      '<span class="app-texto">' + corLegenda(i) + '</span>' +
      (i.situacao === 'devolvido' && i.motivoDaDevolucao ? '<span class="app-texto">Devolvido: ' + esc(i.motivoDaDevolucao) + '</span>' : '') +
      (esperando ? '<span class="app-data">' + corPlural(esperando, 'foto neste celular', 'fotos neste celular') + '</span>' : '') +
      '<span>' + corSelos(i) + '</span></button>';
  }).join('');
  return h + '</div>';
}
function corLinhasDaFila(lista, comTitulo) {
  return lista.map(function (x) {
    var quando = new Date(x.horaDoAparelho).toLocaleString('pt-BR', { timeZone: fusoDe(pessoaAtual()), day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
    var que = (comTitulo ? esc(x.titulo) + ' · ' : '') + 'Foto de ' + quando;
    if (x.estado === 'recusado') return '<div class="aviso erro cor-recusada">' + que + ' não foi aceita: ' + esc(x.erro) +
      '<div><button type="button" class="btn fantasma auto" data-acao="apagarEnvio" data-id="' + esc(x.id) + '">Apagar a foto</button></div></div>';
    var presa = COR.envios.some(function (y) { return y.estado === 'recusado' && y.chave === x.chave && y.item === x.item; });
    return '<div class="aviso atencao cor-esperando">' + que + ' guardada neste celular. ' + (presa ? 'Sobe depois que você apagar a foto que não foi aceita.' : 'Sobe sozinha com internet e o App aberto.') + (x.erro ? ' ' + esc(x.erro) : '') + '</div>';
  }).join('');
}
function telaCorrecao() {
  var i = corItem(COR.id), fila = corMinhasEsperando().filter(function (x) { return x.item === COR.id; });
  if (!i) return '<div class="conteudo"><h1>Item para corrigir</h1>' + mensagens() + '<p class="vazio" id="corAviso">' + esc(COR.aviso || 'Abrindo…') + '</p>' + corLinhasDaFila(fila) +
    '<button type="button" class="btn secundario" data-acao="verCorrecoes">Ver meus itens</button></div>';
  var h = '<div class="conteudo"><h1>' + esc(i.titulo) + '</h1><p>' + corLegenda(i) + ' ' + corSelos(i) + '</p>' + mensagens();
  if (i.situacao === 'devolvido' && i.motivoDaDevolucao) h += '<div class="aviso atencao">Devolvido: ' + esc(i.motivoDaDevolucao) + '</div>';
  h += '<div class="cartao"><b class="app-titulo">O que fazer</b><p>' + esc(i.oQueFazer) + '</p>' +
    (i.fotosEnviadas ? '<p class="app-data">' + corPlural(+i.fotosEnviadas, 'foto já enviada', 'fotos já enviadas') + '</p>' : '') + '</div>';
  h += corLinhasDaFila(fila);
  // Com a última foto na fila, a parte da pessoa está feita: nada mais a tirar até o servidor responder.
  if (!i.podeEnviar || fila.some(function (x) { return x.ultima && x.estado === 'esperando'; })) return h + '</div>';
  var r = COR.rascunho && COR.rascunho.item === i.id ? COR.rascunho : null;
  if (r && r.url) h += '<img class="app-documento-pagina" id="corFotoVista" alt="Foto da correção" src="' + r.url + '">';
  h += '<label class="btn secundario app-foto">' + (r && r.foto ? 'Tirar outra foto' : 'Tirar foto da correção') + '<input type="file" id="corFoto" accept="image/*" capture="environment" class="sr"></label>';
  h += '<div class="campo"><label for="corObs">Observação (opcional)</label><textarea id="corObs" rows="2" maxlength="500">' + esc(r && r.obs || '') + '</textarea></div>';
  var sem = !(r && r.foto);
  h += botao('corEnviar', 'Enviar para conferência', false, false, sem);
  h += botao('corMaisUma', 'Salvar e acrescentar outra foto', false, true, sem);
  return h + '</div>';
}
function htmlDasCorrecoesNoEnvio() {
  var l = corMinhasEsperando();
  return l.length ? '<p class="etiqueta n-secao">Fotos de correção</p>' + corLinhasDaFila(l, true) : '';
}

document.addEventListener('change', function (ev) {
  if (ev.target && ev.target.id === 'corFoto') corEscolherFoto(ev.target.files && ev.target.files[0]);
});
document.addEventListener('input', function (ev) {
  if (ev.target && ev.target.id === 'corObs' && COR.id) corRascunho(COR.id).obs = ev.target.value;
});
window.addEventListener('online', function () { prepararCorrecoes(true); });
document.addEventListener('visibilitychange', function () { if (!document.hidden) prepararCorrecoes(false); });
