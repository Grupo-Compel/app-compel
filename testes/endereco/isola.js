/* Endereço de TESTE (só existe na pasta montada por montar.js; o App publicado não leva nada disto).
   A pasta fica no mesmo domínio de outros sistemas, e o que o navegador guarda é por DOMÍNIO: sem um prefixo, o teste
   apagaria ou leria o cache e o banco deles (o bloco Operação e o celular da Operação no site usam "operacao-campo-"). */
(function (g) {
  'use strict';
  var P = 'teste-';
  var fab = g.indexedDB, abrir = fab.open.bind(fab), apagar = fab.deleteDatabase.bind(fab);
  fab.open = function (nome, versao) { return versao === undefined ? abrir(P + nome) : abrir(P + nome, versao); };
  fab.deleteDatabase = function (nome) { return apagar(P + nome); };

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

  // Sem aviso no aparelho no teste: a permissão vale para o domínio inteiro e a inscrição iria para o servidor de verdade.
  if (g.document) { delete g.PushManager; delete g.Notification; }
})(self);
