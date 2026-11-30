/* Teste da fila do bloco Segurança (envio.js), sem navegador: carrega o arquivo como o service worker carrega e conversa
   com ele por um `ctx` de mentira. Roda com `node blocos/seguranca/envio.teste.js`.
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
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'envio.js'), 'utf8'), caixa);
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

  // 3. servidor novo em modo só consulta (virada de 30/11/2026): a recusa de "só para consulta" é do MOMENTO (o interruptor do servidor
  //    volta a NAO), e não do registro. Se virasse "recusado", a fila inteira do celular se perdia na hora da troca.
  var c = carregar(), ch3 = [], r3 = registroNovo('r3'); r3.estado = 'guardado';
  await c.banco.gravar('registros', r3);
  await c.bloco.enviar(ctxCom({ ok: false, recusa: true, somenteLeitura: true, erro: 'Esta tela é só para consulta agora.' }, ch3));
  afirmar(c.tabelas.registros.r3.estado === 'guardado', 'só consulta (campo somenteLeitura): continua guardado, não vira recusado');
  var d = carregar(), r4 = registroNovo('r4'); r4.estado = 'guardado';
  await d.banco.gravar('registros', r4);
  await d.bloco.enviar(ctxCom({ ok: false, recusa: true, erro: 'O site novo está só para consulta… faça onde você fazia.' }, []));
  afirmar(d.tabelas.registros.r4.estado === 'guardado', 'só consulta (pela frase, enquanto o servidor não manda o campo): continua guardado');
  var e = carregar(), r5 = registroNovo('r5'); r5.estado = 'guardado';
  await e.banco.gravar('registros', r5);
  var res5 = await e.bloco.enviar(ctxCom({ ok: false, recusa: true, erro: 'Perfil sem direito a este registro.' }, []));
  afirmar(e.tabelas.registros.r5.estado === 'recusado' && res5.pendentes === 0, 'recusa de regra de verdade continua tirando da fila');
  // 4. sessão da porta antiga (Apps Script) mandada ao servidor novo: sessaoExpirada, o registro espera e a marca de sessão sai.
  var f = carregar(), r6 = registroNovo('r6'); r6.estado = 'guardado';
  await f.banco.gravar('registros', r6); await f.banco.gravar('config', { chave: 'sessao:000001', valor: { valeAte: 1 } });
  var res6 = await f.bloco.enviar(ctxCom({ ok: false, sessaoExpirada: true }, []));
  afirmar(f.tabelas.registros.r6.estado === 'guardado' && f.tabelas.config['sessao:000001'].valor === null && res6.pendentes === 1, 'sessão antiga no servidor novo: o registro espera, e a marca de sessão sai para a tela pedir outra');

  console.log(falhas ? '\n' + falhas + ' falha(s).' : '\nTodos passaram.');
  process.exit(falhas ? 1 : 0);
})();
