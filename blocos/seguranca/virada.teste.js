/* A virada do mês e do dia com o pacote guardado no celular. Roda com `node blocos/seguranca/virada.teste.js`. Dados inventados. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
function ler(a) { return fs.readFileSync(path.join(__dirname, a), 'utf8'); }
var fonte = ler('tela.js'), falhas = 0;
function afirmar(c, msg) { if (!c) { falhas++; console.log('  FALHA ' + msg); } else console.log('  ok    ' + msg); }
function funcao(nome) { /* De uma linha só, ou até a chave na primeira coluna. */
  var m = new RegExp('^function ' + nome + '\\(.*}$', 'm').exec(fonte) || new RegExp('^function ' + nome + '\\([\\s\\S]*?\\n}', 'm').exec(fonte); return m ? m[0] : ''; }
var FUSO = 'America/Sao_Paulo';
var caixa = { S: { pessoa: { fuso: FUSO }, registros: [], pacote: {} }, Intl: Intl, Date: Date,
  diaNoFuso: function (d, f) { return new Intl.DateTimeFormat('en-CA', { timeZone: f, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } };
vm.createContext(caixa);
vm.runInContext(['hoje', 'diaDaPessoa', 'pacoteAindaDe', 'valeu', 'sqpNoMes'].map(funcao).join('\n'), caixa);
function meta(confirmadoEm) { caixa.S.pacote = { feitasNoMes: { sqp: 4 }, confirmadoEm: confirmadoEm }; return caixa.sqpNoMes(); }
var agora = new Date(), antes = new Date(Date.now() - 40 * 86400000);
afirmar(meta(agora.toISOString()) === 4, 'pacote deste mês: conta o que o servidor disse');
afirmar(meta(antes.toISOString()) === 0, 'pacote de um mês que passou: a meta recomeça');
afirmar(meta(undefined) === 4, 'pacote guardado sem a data vale como antes');
afirmar(/pacoteAindaDe\(10\) && p\.hoje/.test(fonte), 'o "de hoje" só vem do pacote confirmado hoje');

/* O "igual" do servidor renova a data do pacote guardado. */
(async function () {
  var tabelas = { config: {} }, bloco = null;
  var banco = { gravar: function (t, o) { (tabelas[t] = tabelas[t] || {})[o.id || o.chave] = o; return Promise.resolve(); },
    ler: function (t, k) { return Promise.resolve((tabelas[t] || {})[k]); },
    listar: function (t) { return Promise.resolve(Object.keys(tabelas[t] || {}).map(function (k) { return tabelas[t][k]; })); },
    apagar: function (t, k) { delete (tabelas[t] || {})[k]; return Promise.resolve(); } };
  var c = { console: console, Date: Date, Promise: Promise, Uint8Array: Uint8Array, cascaBanco: function () { return banco; }, cascaBlocoEnvia: function (id, o) { bloco = o; } };
  vm.createContext(c);
  vm.runInContext(ler('envio.js'), c);
  await banco.gravar('config', { chave: 'ultimaMatricula', valor: '99901' });
  await banco.gravar('config', { chave: 'pacote', valor: { versao: 'v1', problemasDe: '99901', confirmadoEm: antes.toISOString() } });
  await bloco.enviar({ sessaoDe: function () { return Promise.resolve('s'); }, postar: function () { return Promise.resolve({ ok: true, igual: true }); } });
  afirmar(tabelas.config.pacote.valor.confirmadoEm > agora.toISOString().slice(0, 10), 'resposta "igual" renova a data: ' + tabelas.config.pacote.valor.confirmadoEm);
  console.log(falhas ? '\n' + falhas + ' falha(s).' : '\nTodos passaram.');
  process.exit(falhas ? 1 : 0);
})();
