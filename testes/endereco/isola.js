/* Endereço de TESTE (só existe na pasta montada por montar.js; o App publicado não leva nada disto).
   A pasta fica no mesmo domínio de outros sistemas, e o que o navegador guarda é por DOMÍNIO: sem um prefixo, o teste
   apagaria ou leria o cache e o banco deles (o bloco Operação e o celular da Operação no site usam "operacao-campo-"). */
(function (g) {
  'use strict';
  var P = 'teste-';
  var fab = g.indexedDB, abrir = fab.open.bind(fab), apagar = fab.deleteDatabase.bind(fab);
  fab.open = function (nome, versao) { return versao === undefined ? abrir(P + nome) : abrir(P + nome, versao); };
  fab.deleteDatabase = function (nome) { return apagar(P + nome); };
  // A casca conta os diários parados por `databases()`: só os do teste, pelo nome que ela conhece.
  if (fab.databases) {
    var listar = fab.databases.bind(fab);
    fab.databases = function () {
      return listar().then(function (l) {
        return l.filter(function (d) { return d.name.indexOf(P) === 0; }).map(function (d) { return { name: d.name.slice(P.length), version: d.version }; });
      });
    };
  }

  var cs = g.caches;
  if (cs) {
    var co = cs.open.bind(cs), ch = cs.has.bind(cs), cd = cs.delete.bind(cs), ck = cs.keys.bind(cs), cm = cs.match.bind(cs);
    var meus = function () { return ck().then(function (l) { return l.filter(function (n) { return n.indexOf(P) === 0; }); }); };
    cs.open = function (n) { return co(P + n); };
    cs.has = function (n) { return ch(P + n); };
    cs.delete = function (n) { return cd(P + n); };
    cs.keys = function () { return meus().then(function (l) { return l.map(function (n) { return n.slice(P.length); }); }); };
    cs.match = function (req, op) {
      if (op && op.cacheName) return cm(req, Object.assign({}, op, { cacheName: P + op.cacheName }));
      return meus().then(function (l) {
        return l.reduce(function (antes, n) {
          return antes.then(function (r) { return r || cm(req, Object.assign({}, op || {}, { cacheName: n })); });
        }, Promise.resolve(undefined));
      });
    };
  }

  var travas = g.navigator && g.navigator.locks;
  if (travas) {
    var pedir = travas.request.bind(travas);
    travas.request = function (nome, a, b) { return b === undefined ? pedir(P + nome, a) : pedir(P + nome, a, b); };
  }

  /* NADA É SALVO (Linha, 26/12/2026): o teste fala com o servidor de verdade, e uma inspeção de teste entraria nos números
     do SQP. Só passam a entrada e as consultas desta lista; o resto, inclusive verbo novo que ninguém listou, é recusado
     aqui mesmo, sem sair do aparelho. Vale na tela e no envio em segundo plano. */
  var SO_CONSULTA = ['entrar', 'loginPedeMatricula', 'modulos', 'sessaoDoNucleo', 'token', 'localizacaoLigada', 'chaveDaNotificacao',
    'avisos', 'agenda', 'pacote', 'documento', 'testar', 'frota_listar_placas_ativas', 'meusCaixas', 'caixa', 'classificacoes',
    'minhasPerguntas', 'quemResponde', 'retidos', 'fotoRetido'];
  var FRASE = 'teste: nada foi salvo';
  var buscar = g.fetch.bind(g);
  function avisarNaTela(frase) {
    if (!g.document || !g.document.body) return;
    var a = g.document.getElementById('avisoDeTeste') || g.document.createElement('div');
    a.id = 'avisoDeTeste'; a.textContent = frase || FRASE;
    a.style.cssText = 'position:fixed;left:16px;right:16px;bottom:88px;z-index:2050000000;background:#231F20;color:#fff;font:600 15px/1.4 system-ui,sans-serif;text-align:center;padding:12px;border-radius:12px';
    g.document.body.appendChild(a);
    clearTimeout(g.relogioDoAvisoDeTeste);
    g.relogioDoAvisoDeTeste = setTimeout(function () { a.remove(); }, 6000);
  }
  g.avisarNoTeste = avisarNaTela;
  g.fetch = function (req, op) {
    var metodo = String((op && op.method) || (req && req.method) || 'GET').toUpperCase();
    if (metodo === 'GET' || metodo === 'HEAD') return buscar(req, op);
    var acao = '';
    try { acao = String(JSON.parse(op.body).acao || ''); } catch (e) { /* corpo que não se lê é recusado */ }
    if (SO_CONSULTA.indexOf(acao) >= 0) return buscar(req, op);
    avisarNaTela();
    // `recusa` e `permanente`: a fila marca o registro com a frase e não fica tentando de novo.
    return Promise.resolve(new Response(JSON.stringify({ ok: false, recusa: true, permanente: true, erro: FRASE }), { headers: { 'Content-Type': 'application/json' } }));
  };

  // Sem aviso no aparelho no teste: a permissão vale para o domínio inteiro e a inscrição iria para o servidor de verdade.
  if (g.document) { delete g.PushManager; delete g.Notification; }
})(self);
