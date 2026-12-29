/* Prova da pasta de teste, num servidor local que faz o papel do site: o que já existe no domínio não é lido nem
   apagado, a faixa aparece, só administrador passa, sem aviso no aparelho e a foto com a equipe vem ligada.
   Uso: node testes/endereco/teste.js [pasta das capturas] */
'use strict';
var fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
var pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/npm-tools/node_modules/playwright'); }
var montar = require('./montar.js').montar;
var TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };

// Montado na hora: nenhum CPF escrito no repositório.
function cpfInventado() {
  var d = [1, 2, 3, 1, 2, 3, 1, 2, 3];
  [10, 11].forEach(function (peso) { var soma = d.reduce(function (s, n, i) { return s + n * (peso - i); }, 0); d.push((soma * 10) % 11 % 10); });
  return d.join('');
}

(async function () {
  var site = fs.mkdtempSync(path.join(os.tmpdir(), 'endereco-')), capturas = process.argv[2] || '';
  montar(path.join(site, 'app-teste'));
  fs.writeFileSync(path.join(site, 'vazio.html'), '<!doctype html><title>site</title>');
  var servidor = http.createServer(function (q, r) {
    var c = decodeURIComponent(q.url.split('?')[0]); if (c.endsWith('/')) c += 'index.html';
    var arq = path.join(site, path.normalize(c));
    if (!arq.startsWith(site) || !fs.existsSync(arq)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq)] || 'application/octet-stream' }); fs.createReadStream(arq).pipe(r);
  });
  await new Promise(function (ok) { servidor.listen(0, '127.0.0.1', ok); });
  var base = 'http://127.0.0.1:' + servidor.address().port, navegador = await pw.chromium.launch();
  try {
    for (var perfil of ['ADMIN', 'INSPETOR']) {
      var ctx = await navegador.newContext({ viewport: { width: 375, height: 812 } });
      var p = await ctx.newPage(), erros = []; p.on('pageerror', function (e) { erros.push(e.message); });
      var chegaram = [];
      await ctx.route('https://sgi.grupocompel.com.br/**', function (rota) {
        var c = JSON.parse(rota.request().postData() || '{}');
        chegaram.push(c.acao);
        var modulos = [{ modulo: 'SEGURANCA', nome: 'Segurança', url: 'https://exemplo.invalid/seguranca', perfil: perfil, liberado: true },
          { modulo: 'PORTAL', nome: 'Portal', url: 'https://sgi.grupocompel.com.br/portal', perfil: perfil, liberado: true }];
        var resp = c.acao === 'token' ? { ok: true, token: 'tk' } : /entrar/i.test(c.acao) ? { ok: true, pessoa: { nome: 'Ana Teste Exemplo', matricula: '99901' }, sessao: 'ss-inventada', valeAte: new Date(Date.now() + 36e5).toISOString(), modulos: modulos } : { ok: true, modulos: modulos, comunicacoes: [] };
        rota.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(resp) });
      });
      // O que o site já guarda neste domínio antes de o teste abrir.
      await p.goto(base + '/vazio.html');
      await p.evaluate(async function () {
        await (await caches.open('operacao-campo-9')).put('/operacao/celular', new Response('do site'));
        await new Promise(function (ok) { var r = indexedDB.open('so-do-site', 1); r.onsuccess = function () { r.result.close(); ok(); }; });
        await new Promise(function (ok) { var r = indexedDB.open('operacao-campo', 1); r.onupgradeneeded = function () { r.result.createObjectStore('do_site'); }; r.onsuccess = function () { r.result.close(); ok(); }; });
      });
      await p.goto(base + '/app-teste/');
      await p.evaluate(function () { return navigator.serviceWorker.ready; });
      await p.reload();
      await p.waitForSelector('#cpf', { timeout: 15000 });
      await p.fill('#cpf', cpfInventado()); await p.fill('#senha', 'senha-inventada'); await p.click('[data-acao="entrarCpf"]');
      await p.waitForFunction(function () { return !!pessoaAtual(); }, null, { timeout: 15000 });
      await p.waitForTimeout(1200);
      var visto = await p.evaluate(async function () {
        return { faixa: !!document.getElementById('faixaDeTeste'), porta: !!document.getElementById('portaDeTeste'), aviso: !!document.getElementById('cartaoNotificacao'),
          push: 'PushManager' in window, caches: await (async function () { return (await CacheStorage.prototype.keys.call(caches)).sort(); })(),
          vistosPeloApp: (await indexedDB.databases()).map(function (b) { return b.name; }),
          bancos: (await IDBFactory.prototype.databases.call(indexedDB)).map(function (b) { return b.name; }).sort() };
      });
      // O App conta diários parados por `databases()`: tem de ver os do teste pelo nome dele, e nunca os do site.
      assert(visto.vistosPeloApp.indexOf('app-compel-casca') >= 0 && visto.vistosPeloApp.indexOf('so-do-site') < 0 && visto.vistosPeloApp.indexOf('site') < 0 && visto.vistosPeloApp.every(function (n) { return n.indexOf('teste-') !== 0; }), 'databases() sem isolar: ' + visto.vistosPeloApp);
      assert(visto.faixa, 'sem a faixa');
      assert.strictEqual(visto.porta, perfil !== 'ADMIN', 'a porta de administrador: ' + perfil);
      assert(!visto.push && !visto.aviso, 'o aviso no aparelho tinha de estar desligado');
      assert(visto.caches.indexOf('operacao-campo-9') >= 0, 'o cache do site sumiu: ' + visto.caches);
      assert(visto.caches.filter(function (n) { return n !== 'operacao-campo-9'; }).every(function (n) { return n.indexOf('teste-') === 0; }), 'cache sem prefixo: ' + visto.caches);
      assert(visto.caches.some(function (n) { return /^teste-operacao-campo-/.test(n); }), 'o bloco Operação guardado com prefixo: ' + visto.caches);
      assert(visto.bancos.indexOf('teste-app-compel-casca') >= 0 && visto.bancos.indexOf('app-compel-casca') < 0, 'bancos: ' + visto.bancos);
      if (capturas) await p.screenshot({ path: path.join(capturas, 'teste-' + perfil + '-375.png') });
      if (perfil === 'ADMIN') {
        // Nada se grava: nem pela tela, nem pelo envio em segundo plano, nem com verbo que ninguém listou.
        var gravar = function () {
          return Promise.all(['registro', 'foto', 'salvarCompromisso', 'marcarAvisoLido', 'enviarPosicoes', 'verboNovo'].map(function (acao) {
            return cascaPostar('https://sgi.grupocompel.com.br/x', { acao: acao }, {});
          }));
        };
        var naTela = await p.evaluate(gravar), noFundo = await ctx.serviceWorkers()[0].evaluate(gravar);
        naTela.concat(noFundo).forEach(function (r) { assert(r.ok === false && r.recusa && r.erro === 'teste: nada foi salvo', 'gravação não recusada: ' + JSON.stringify(r)); });
        assert.strictEqual(await p.textContent('#avisoDeTeste'), 'teste: nada foi salvo');
        assert(chegaram.indexOf('entrar') >= 0, 'a entrada tinha de chegar');
        assert.deepStrictEqual(chegaram.filter(function (a) { return ['registro', 'foto', 'salvarCompromisso', 'marcarAvisoLido', 'enviarPosicoes', 'verboNovo'].indexOf(a) >= 0; }), [], 'gravação chegou ao servidor');
        if (capturas) await p.screenshot({ path: path.join(capturas, 'teste-nada-salvo-375.png') });
        // Veículo retido (231): ver passa (senão o App avisaria "nada foi salvo" só de abrir); decidir e relatar não.
        await p.evaluate(function () { return Promise.all(['retidos', 'fotoRetido'].map(function (acao) { return cascaPostar('https://sgi.grupocompel.com.br/x', { acao: acao }, {}); })); });
        assert(chegaram.indexOf('retidos') >= 0 && chegaram.indexOf('fotoRetido') >= 0, 'a consulta dos retidos tinha de chegar: ' + chegaram);
        var presos = ['liberarRetido', 'manterRetido', 'enviarRelato'];
        (await p.evaluate(function (l) { return Promise.all(l.map(function (acao) { return cascaPostar('https://sgi.grupocompel.com.br/x', { acao: acao }, {}); })); }, presos))
          .forEach(function (r) { assert(r.ok === false && r.erro === 'teste: nada foi salvo', 'decisão não recusada: ' + JSON.stringify(r)); });
        assert.deepStrictEqual(chegaram.filter(function (a) { return presos.indexOf(a) >= 0; }), [], 'decisão chegou ao servidor');
        // Tela do site não abre: ela é a de verdade, sem faixa, e grava.
        var onde = p.url(), telaDoSite = 'https://sgi.grupocompel.com.br/portal';
        async function nadaAbriu(como) {
          await p.waitForTimeout(700);
          assert.strictEqual(ctx.pages().length, 1, 'abriu uma aba: ' + como + ' ' + ctx.pages().map(function (x) { return x.url(); }));
          assert.strictEqual(p.url(), onde, 'saiu do teste: ' + como);
          assert((await p.textContent('body')).indexOf('tela do site não abre') >= 0, 'sem o porquê na tela: ' + como);
          await p.evaluate(function () { var a = document.getElementById('avisoDeTeste'); if (a) a.remove(); E.erro = ''; desenhar(); });
        }
        await p.evaluate(function () { abrirModulo(pessoaAtual().modulos.map(function (m) { return m.modulo; }).indexOf('PORTAL')); }); await nadaAbriu('cartão');
        await p.evaluate(function () { NOTIF.abrir = { modulo: 'PORTAL', caminho: '/portal/avisos' }; abrirAvisoPendente(); }); await nadaAbriu('aviso do aparelho');
        for (var alvo of ['_blank', '_self']) {
          await p.evaluate(function (x) { var a = document.createElement('a'); a.id = 'linkDoSite'; a.href = x.href; a.target = x.alvo; a.textContent = 'Abrir'; document.getElementById('faixaDeTeste').after(a); }, { href: telaDoSite, alvo: alvo });
          await p.click('#linkDoSite'); await nadaAbriu('link ' + alvo);
          await p.evaluate(function () { document.getElementById('linkDoSite').remove(); });
        }
        await p.goto(base + '/app-teste/blocos/seguranca/index.html');
        await p.waitForFunction(function () { return typeof regraDaFotoDaEquipe === 'function' && !!regraDaFotoDaEquipe(); }, null, { timeout: 15000 });
        assert(await p.evaluate(function () { var r = regraDaFotoDaEquipe(); return r.desde === hoje() && r.trava === hoje() && !!document.getElementById('faixaDeTeste'); }), 'bloco Segurança: foto ligada e faixa');
        if (capturas) await p.screenshot({ path: path.join(capturas, 'teste-seguranca-375.png') });
        var r = await p.evaluate(function () { return Casca.abrirSistema(); });
        await p.waitForTimeout(700);
        assert(ctx.pages().length === 1 && /tela do site não abre/.test(r.erro || ''), 'Abrir o sistema no bloco: ' + JSON.stringify(r) + ' · abas ' + ctx.pages().length);
      }
      assert.deepStrictEqual(erros, [], 'erros na página');
      console.log('  ok    ' + perfil);
      await ctx.close();
    }
    console.log('Endereço de teste: tudo certo.');
  } finally { await navegador.close(); servidor.close(); fs.rmSync(site, { recursive: true, force: true }); }
})().catch(function (e) { console.log('FALHA: ' + e.message); process.exit(1); });
