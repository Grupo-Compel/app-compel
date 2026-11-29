/* Teste da fila do bloco Segurança (envio.js), sem navegador: carrega o arquivo como o service worker carrega e conversa
   com ele por um `ctx` de mentira. Roda com `node testes/seguranca-envio.js`.
   Por que existe (29/11/2026, carta nº 5 da Segurança): o servidor passou a responder `permanente: true` nas falhas que
   não mudam na próxima tentativa (destino não configurado, credencial, 4xx). O bloco tem de PARAR de reenviar e mostrar
   a frase; só a falha passageira continua na fila. Sem dado pessoal: tudo inventado. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');

var falhas = 0;
function afirmar(c, msg) { if (!c) { falhas++; console.log('  FALHA ' + msg); } else console.log('  ok    ' + msg); }

function carregar() {
  var tabelas = {}, registrado = null;
  var banco = {
    gravar: function (t, o) { var k = t === 'registros' || t === 'fotos' ? o.id : o.chave; (tabelas[t] = tabelas[t] || {})[k] = o; return Promise.resolve(); },
    ler: function (t, k) { return Promise.resolve((tabelas[t] || {})[k]); },
    listar: function (t) { return Promise.resolve(Object.keys(tabelas[t] || {}).map(function (k) { return tabelas[t][k]; })); },
    apagar: function (t, k) { delete (tabelas[t] || {})[k]; return Promise.resolve(); }
  };
  var caixa = { console: console, Date: Date, Promise: Promise, Uint8Array: Uint8Array, btoa: function (s) { return Buffer.from(s, 'binary').toString('base64'); },
    cascaBanco: function () { return banco; }, cascaBlocoEnvia: function (id, o) { registrado = o; } };
  vm.createContext(caixa);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'blocos', 'seguranca', 'envio.js'), 'utf8'), caixa);
  return { tabelas: tabelas, bloco: registrado, banco: banco };
}

function registroNovo(id) { return { id: id, tipo: 'relato', carimbo: { feitoEm: '2026-11-29T10:00:00Z', feitoPor: { matricula: '000001' } }, relato: { descricao: 'teste' } }; }
function ctxCom(resposta, chamadas) {
  return { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve('sessao-de-teste'); }, postar: function (c) { chamadas.push(c.acao); return Promise.resolve(c.acao === 'registro' ? resposta : { ok: true }); } };
}

(async function () {
  // 1. falha permanente: não reenvia e guarda a frase
  var a = carregar(), chamadas = [];
  await a.banco.gravar('registros', Object.assign(registrado(a), {}));
  function registrado(x) { var r = registroNovo('r1'); r.estado = 'guardado'; return r; }
  var res1 = await a.bloco.enviar(ctxCom({ ok: false, permanente: true, erro: 'O destino do envio não está configurado.' }, chamadas));
  var r1 = a.tabelas.registros.r1;
  afirmar(r1.estado === 'recusado', 'falha permanente: o registro sai da fila (estado recusado, estava ' + r1.estado + ')');
  afirmar(/destino do envio/.test(r1.ultimoErro || ''), 'falha permanente: a frase do servidor fica para a tela mostrar');
  afirmar(res1.pendentes === 0, 'falha permanente: nada pendente para reenviar');
  var antes = chamadas.length;
  await a.bloco.enviar(ctxCom({ ok: false, permanente: true, erro: 'x' }, chamadas));
  afirmar(chamadas.length === antes, 'falha permanente: o segundo envio não chama o servidor de novo');

  // 2. falha passageira continua na fila
  var b = carregar(), ch2 = [], r2 = registroNovo('r2'); r2.estado = 'guardado';
  await b.banco.gravar('registros', r2);
  await b.bloco.enviar(ctxCom({ ok: false, erro: 'Servidor ocupado, tente de novo.' }, ch2));
  afirmar(b.tabelas.registros.r2.estado === 'guardado', 'falha passageira: continua guardado para a próxima');

  console.log(falhas ? '\n' + falhas + ' falha(s).' : '\nTodos passaram.');
  process.exit(falhas ? 1 : 0);
})();
