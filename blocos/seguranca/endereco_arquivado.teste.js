/* Teste: o que a fila da Segurança faz quando o endereço ANTIGO (Apps Script /exec) foi arquivado e responde erro do Google.
   Roda com `node blocos/seguranca/endereco_arquivado.teste.js` (1/12/2026, pergunta da Segurança na carta Linha nº 24).
   Usa o `cascaPostar` REAL (recortado de servicos.js) com um `fetch` de mentira nos formatos que o Google devolve, e o envio.js
   de cada versão do bloco (0.7.8, 0.7.9 e a atual), lido do git. Sem dado pessoal: tudo inventado. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
var raiz = path.join(__dirname, '..', '..');
var falhas = 0;
function afirmar(c, m) { if (!c) { falhas++; console.log('  FALHA ' + m); } else console.log('  ok    ' + m); }

var serv = fs.readFileSync(path.join(raiz, 'servicos.js'), 'utf8');
var ini = serv.indexOf('function cascaPostar('), fim = serv.indexOf('/* ---------- a trava única');
var postarFonte = serv.slice(ini, fim);

var versoes = {
  '0.7.8':  cp.execSync('git show a0ae2ab^:blocos/seguranca/envio.js', { cwd: raiz }).toString(),
  '0.7.9':  cp.execSync('git show a0ae2ab:blocos/seguranca/envio.js', { cwd: raiz }).toString(),
  'atual':  fs.readFileSync(path.join(__dirname, 'envio.js'), 'utf8')
};

/* Os formatos do /exec arquivado. O Google não devolve JSON em nenhum. */
var HTML = '<!DOCTYPE html><html><body>Não foi possível abrir o arquivo.</body></html>';
var formatos = {
  '404 com página HTML': function () { return Promise.resolve({ status: 404, text: function () { return Promise.resolve(HTML); } }); },
  '200 com página HTML': function () { return Promise.resolve({ status: 200, text: function () { return Promise.resolve(HTML); } }); },
  'redirecionamento ao login (seguido, HTML do login)': function () { return Promise.resolve({ status: 200, redirected: true, text: function () { return Promise.resolve('<html>Fazer login - Contas do Google</html>'); } }); },
  'redirecionamento ao login (o navegador recusa por CORS)': function () { return Promise.reject(new TypeError('Failed to fetch')); }
};

function montar(envioFonte, fetchFalso) {
  var tabelas = {};
  var banco = {
    gravar: function (t, o) { var k = t === 'registros' || t === 'fotos' ? o.id : o.chave; (tabelas[t] = tabelas[t] || {})[k] = JSON.parse(JSON.stringify(o, function (k2, v) { return v; })); if (t === 'fotos') tabelas[t][k].blob = o.blob; return Promise.resolve(); },
    ler: function (t, k) { return Promise.resolve((tabelas[t] || {})[k]); },
    listar: function (t) { return Promise.resolve(Object.keys(tabelas[t] || {}).map(function (k) { return tabelas[t][k]; })); },
    apagar: function (t, k) { delete (tabelas[t] || {})[k]; return Promise.resolve(); }
  };
  var registrado = null;
  var caixa = { console: console, Date: Date, Promise: Promise, Uint8Array: Uint8Array, JSON: JSON, TypeError: TypeError, Object: Object, Math: Math, String: String,
    btoa: function (s) { return Buffer.from(s, 'binary').toString('base64'); }, setTimeout: setTimeout, clearTimeout: clearTimeout,
    navigator: { onLine: true }, fetch: fetchFalso, VERSAO_APP: 'teste', CASCA_ESPERA_DO_ENVIO_MS: 1000,
    cascaBanco: function () { return banco; }, cascaBlocoEnvia: function (id, o) { registrado = o; } };
  vm.createContext(caixa);
  vm.runInContext(postarFonte + '\n;this.cascaPostar = cascaPostar;', caixa);
  vm.runInContext(envioFonte, caixa);
  return { tabelas: tabelas, bloco: registrado, banco: banco, postar: caixa.cascaPostar };
}

(async function () {
  for (var v in versoes) for (var f in formatos) {
    console.log('\n[' + v + '] ' + f);
    var chamadas = 0;
    var m = montar(versoes[v], function () { chamadas++; return formatos[f](); });
    var reg = { id: 'r1', tipo: 'relato', estado: 'guardado', carimbo: { feitoEm: '2026-12-01T10:00:00Z', feitoPor: { matricula: '000001' } }, relato: { descricao: 'teste' } };
    await m.banco.gravar('registros', reg);
    await m.banco.gravar('fotos', { id: 'f1', idRegistro: 'r1', estado: 'guardada', guardadaEm: new Date().toISOString(), blob: { arrayBuffer: function () { return Promise.resolve(new Uint8Array([1, 2, 3]).buffer); } } });
    await m.banco.gravar('config', { chave: 'pacote', valor: { versao: 'v1', catalogo: ['x'] } });
    var ctx = { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve('sessao-antiga'); }, postar: function (c, ms) { return m.postar('https://exec.invalido/x', c, { app: 'seguranca', versao: v, ms: ms }); } };
    var res;
    // 12 envios seguidos (um dia de tentativas do segundo plano e do "Enviar agora")
    for (var i = 0; i < 12; i++) res = await m.bloco.enviar(ctx);
    var r = m.tabelas.registros.r1, foto = m.tabelas.fotos.f1;
    afirmar(r.estado === 'guardado', 'o registro continua guardado depois de 12 envios (estado ' + r.estado + ')');
    afirmar(res.pendentes === 1, 'pendentes = 1');
    afirmar(!!foto && foto.estado === 'guardada' && !!foto.blob, 'a foto continua no celular, com a imagem');
    afirmar(chamadas >= 12, 'tentou de novo a cada envio (' + chamadas + ' chamadas)');
    afirmar(!!res.erro, 'o resumo traz uma frase para a pessoa: "' + String(res.erro).slice(0, 90) + '…"');
    afirmar(m.tabelas.config.pacote && m.tabelas.config.pacote.valor.versao === 'v1', 'o pacote do dia continua guardado');
  }
  // (e) o mesmo registro, depois da troca do endereço, sobe sozinho com a sessão nova
  console.log('\n[atual] depois da troca: a fila velha sobe');
  var enviados = [];
  var m2 = montar(versoes.atual, function () { return Promise.reject(new TypeError('x')); });
  await m2.banco.gravar('registros', { id: 'r9', tipo: 'relato', estado: 'guardado', carimbo: { feitoEm: '2026-12-01T10:00:00Z', feitoPor: { matricula: '000001' } }, relato: { descricao: 'teste' } });
  var sessoes = ['sessao-do-apps-script'];
  var ctx2 = { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve(sessoes[0]); },
    postar: function (c) { enviados.push(c.sessao + ':' + c.acao); return Promise.resolve(c.sessao === 'sessao-do-apps-script' ? { ok: false, sessaoExpirada: true } : { ok: true }); } };
  await m2.bloco.enviar(ctx2);
  afirmar(m2.tabelas.registros.r9.estado === 'guardado', 'servidor novo diz sessaoExpirada: fica guardado');
  afirmar(m2.tabelas.config['sessao:000001'] && m2.tabelas.config['sessao:000001'].valor === null, 'a marca da sessão é apagada (a tela vai pedir outra)');
  sessoes[0] = 'sessao-nova';
  await m2.bloco.enviar(ctx2);
  afirmar(m2.tabelas.registros.r9.estado === 'enviado', 'com a sessão nova o mesmo registro sobe sem ação da pessoa além de abrir o bloco');
  console.log(falhas ? '\n' + falhas + ' falha(s).' : '\nTodos passaram.');
  process.exit(falhas ? 1 : 0);
})();
