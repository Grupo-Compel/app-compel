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
  return { tabelas: tabelas, bloco: registrado, banco: banco, fn: caixa };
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

  // 5. sessão renovada pela sessão do App, sem a tela (1/12/2026): sessaoExpirada → renova uma vez → o MESMO registro vai de novo e sobe.
  var g = carregar(), r7 = registroNovo('r7'); r7.estado = 'guardado';
  await g.banco.gravar('registros', r7);
  var sessaoAtual = 'sessao-antiga', renovou = 0, chamadas7 = [];
  var ctx7 = { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve(sessaoAtual); },
    renovarSessao: function () { renovou++; sessaoAtual = 'sessao-nova'; return Promise.resolve({ ok: true, valeAte: 123, perfil: 'X' }); },
    postar: function (c) { chamadas7.push(c.acao + ':' + c.sessao); return Promise.resolve(c.sessao === 'sessao-antiga' ? { ok: false, sessaoExpirada: true } : { ok: true }); } };
  var res7 = await g.bloco.enviar(ctx7);
  afirmar(g.tabelas.registros.r7.estado === 'enviado' && renovou === 1 && res7.pendentes === 0, 'sessaoExpirada com renovação possível: renova uma vez e o registro sobe sozinho (' + chamadas7.join(', ') + ')');
  afirmar(g.tabelas.config['sessao:000001'] && g.tabelas.config['sessao:000001'].valor && g.tabelas.config['sessao:000001'].valor.perfil === 'X', 'a marca de sessão da tela fica de pé depois de renovar');
  // 6. a renovação falha ou o servidor ainda recusa: uma tentativa só por envio, e cai no caminho de antes (espera e apaga a marca)
  var h = carregar(), r8 = registroNovo('r8'), r9 = registroNovo('r9'); r8.estado = r9.estado = 'guardado'; r9.carimbo.feitoEm = '2026-11-29T11:00:00Z';
  await h.banco.gravar('registros', r8); await h.banco.gravar('registros', r9); await h.banco.gravar('config', { chave: 'sessao:000001', valor: { valeAte: 1 } });
  var renovou8 = 0, ctx8 = { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve('sessao-antiga'); }, renovarSessao: function () { renovou8++; return Promise.resolve({ ok: true, valeAte: 1 }); },
    postar: function () { return Promise.resolve({ ok: false, sessaoExpirada: true }); } };
  var res8 = await h.bloco.enviar(ctx8);
  afirmar(renovou8 === 1 && h.tabelas.registros.r8.estado === 'guardado' && h.tabelas.registros.r9.estado === 'guardado' && h.tabelas.config['sessao:000001'].valor === null, 'se a sessão nova também é recusada: uma tentativa só, e tudo espera como antes (' + renovou8 + ' renovações)');
  var k = carregar(), r10 = registroNovo('r10'); r10.estado = 'guardado'; await k.banco.gravar('registros', r10);
  var ctx10 = { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve('sessao-antiga'); }, renovarSessao: function () { return Promise.resolve({ ok: false }); }, postar: function () { return Promise.resolve({ ok: false, sessaoExpirada: true }); } };
  await k.bloco.enviar(ctx10);
  afirmar(k.tabelas.registros.r10.estado === 'guardado' && k.tabelas.config['sessao:000001'].valor === null, 'renovação que não deu: o registro espera e a marca sai, como antes');
  // 7. sem sessão nenhuma guardada: tenta renovar antes de pedir que a pessoa abra a tela
  var m = carregar(), r11 = registroNovo('r11'); r11.estado = 'guardado'; await m.banco.gravar('registros', r11);
  var guardada = '', ctx11 = { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve(guardada); }, renovarSessao: function () { guardada = 's-nova'; return Promise.resolve({ ok: true }); }, postar: function () { return Promise.resolve({ ok: true }); } };
  await m.bloco.enviar(ctx11);
  afirmar(m.tabelas.registros.r11.estado === 'enviado', 'sem sessão guardada e com a sessão do App: renova e envia');

  // 8. espera de 10 minutos entre renovações, por matrícula (revisão nº 20, leve 1): a tentativa que falhou também conta, e a espera
  //    passa. Dois envios seguidos pedem UM token; com a última tentativa de 11 minutos atrás, pede de novo.
  var n8 = carregar(), r12 = registroNovo('r12'); r12.estado = 'guardado'; await n8.banco.gravar('registros', r12);
  var pedidos12 = 0, ctx12 = { enviadoPor: 'teste', sessaoDe: function () { return Promise.resolve('sessao-antiga'); }, renovarSessao: function () { pedidos12++; return Promise.resolve({ ok: false }); }, postar: function () { return Promise.resolve({ ok: false, sessaoExpirada: true }); } };
  await n8.bloco.enviar(ctx12); await n8.bloco.enviar(ctx12); await n8.bloco.enviar(ctx12);
  afirmar(pedidos12 === 1, 'três envios seguidos com a renovação falhando pedem um token só (pediram ' + pedidos12 + ')');
  await n8.banco.gravar('config', { chave: 'renovouEm:000001', valor: Date.now() - 11 * 60000 });
  await n8.bloco.enviar(ctx12);
  afirmar(pedidos12 === 2, 'passados 11 minutos, a renovação tenta de novo (pediram ' + pedidos12 + ')');
  var outra = registroNovo('r13'); outra.estado = 'guardado'; outra.carimbo.feitoPor = { matricula: '000002' }; await n8.banco.gravar('registros', outra);
  await n8.bloco.enviar(ctx12);
  afirmar(pedidos12 === 3, 'a espera é por matrícula: outra pessoa da fila tem a vez dela (pediram ' + pedidos12 + ')');

  // "já foi corrigido?" (pedido 292): de qual checklist sai a pergunta, e o que fica no aparelho.
  var q = carregar().fn, hoje = '2026-12-24';
  function epi(dia, itens, dono, quem) { return { tipo: 'epi', dia: dia, guardadoEm: dia + 'T10:00', estado: 'guardado', carimbo: { feitoPor: { matricula: quem || dono }, emNomeDe: { matricula: dono } }, itens: itens }; }
  var pac = { problemasDeEpi: { '000001': { d: '2026-12-23', itens: ['Luva', 'Perneira'], estados: { Perneira: 'falta' } }, '000002': { d: '2026-12-23', itens: ['Capacete'] } } };
  var p1 = q.segProblemaDeOntem(pac, [], '1', hoje);
  afirmar(p1.d === '2026-12-23' && p1.estados.Luva === 'problema' && p1.estados.Perneira === 'falta' && !p1.estados.Capacete, 'do pacote: só o da própria pessoa; sem estado, vale problema');
  var p2 = q.segProblemaDeOntem(pac, [epi('2026-12-23', [{ item: 'Luva', estado: 'ok' }, { item: 'Botina', estado: 'problema' }], '000001')], '000001', hoje);
  afirmar(p2.estados.Botina === 'problema' && !p2.estados.Luva, 'o checklist deste aparelho do mesmo dia vale mais que o do pacote');
  afirmar(!q.segProblemaDeOntem({}, [epi('2026-12-23', [{ item: 'Luva', estado: 'problema' }], '000002', '000001')], '000001', hoje), 'o checklist que fiz por um colega não é meu');
  afirmar(!q.segProblemaDeOntem({}, [epi('2026-12-19', [{ item: 'Luva', estado: 'problema' }], '000001')], '000001', hoje), 'passou de 4 dias: não pergunta');
  afirmar(!q.segProblemaDeOntem({}, [epi(hoje, [{ item: 'Luva', estado: 'problema' }], '000001')], '000001', hoje), 'o checklist de hoje não é o de ontem');
  afirmar(q.segQuandoFoi('2026-12-23', hoje) === 'Ontem' && q.segQuandoFoi('2026-12-20', hoje) === 'No domingo (20/12)', 'a frase diz o dia certo');
  var so = q.segSoOMeuProblema(pac, '000001');
  afirmar(Object.keys(so.problemasDeEpi).join() === '000001' && pac.problemasDeEpi['000002'], 'no aparelho fica só o meu (e o pacote que chegou não é alterado)');
  var sem = carregar();
  await sem.banco.gravar('config', { chave: 'ultimaMatricula', valor: '000001' }); await sem.banco.gravar('config', { chave: 'pacote', valor: pac });
  await sem.bloco.enviar({ sessaoDe: function () { return Promise.resolve(''); }, postar: function () { return Promise.resolve({ ok: true }); } });
  afirmar(!sem.tabelas.config.pacote.valor.problemasDeEpi, 'sem sessão (a pessoa saiu do aparelho), o que ela marcou sai');

  // "Tirar meus dados": nada da pessoa fica, menos o que ainda não subiu; o colega não é tocado.
  var z = carregar(), meu = { matricula: '000001' }, outro = { matricula: '000002' };
  function poe(t, o) { return z.banco.gravar(t, o); }
  await poe('config', { chave: 'ultimaMatricula', valor: '000001' }); await poe('config', { chave: 'pacote', valor: pac }); await poe('config', { chave: 'sessao:000001', valor: { valeAte: 1 } });
  await poe('config', { chave: 'sessao:000002', valor: { valeAte: 1 } }); await poe('config', { chave: 'rascunho', valor: { form: {} } });
  await poe('registros', { id: 'a', estado: 'enviado', carimbo: { feitoPor: meu } }); await poe('registros', { id: 'b', estado: 'guardado', carimbo: { feitoPor: meu } });
  await poe('registros', { id: 'c', estado: 'enviado', carimbo: { feitoPor: outro } }); await poe('fotos', { id: 'fa', idRegistro: 'a' });
  await z.bloco.esquecer('000001');
  var cfg = Object.keys(z.tabelas.config).sort().join();
  afirmar(cfg === 'sessao:000002', 'do guardado em config sobra só o do colega: ' + cfg);
  afirmar(Object.keys(z.tabelas.registros).sort().join() === 'b,c' && !z.tabelas.fotos.fa, 'o meu já enviado e a foto saem; o que falta enviar e o do colega ficam');

  // Celular dividido (carta 2447 L1): a lista de A sai quando B abre sem sinal, e tem de descer de novo quando A volta.
  var d = carregar(), pedidas = [], quem = 's-a';
  var ctxD = { sessaoDe: function () { return Promise.resolve(quem); }, postar: function (c) {
    pedidas.push(c.versaoQueTenho);
    return Promise.resolve(c.versaoQueTenho === 'v1' ? { ok: true, igual: true } : { ok: true, versao: 'v1', problemasDeEpi: { '000001': { d: '2026-12-23', itens: ['Luva'] }, '000002': { d: '2026-12-23', itens: ['Capacete'] } } });
  } };
  await d.banco.gravar('config', { chave: 'ultimaMatricula', valor: '000001' }); await d.bloco.enviar(ctxD);
  quem = ''; await d.banco.gravar('config', { chave: 'ultimaMatricula', valor: '000002' }); await d.bloco.enviar(ctxD);
  quem = 's-a'; await d.banco.gravar('config', { chave: 'ultimaMatricula', valor: '000001' }); await d.bloco.enviar(ctxD);
  var volta = d.tabelas.config.pacote.valor.problemasDeEpi;
  afirmar(pedidas.join('|') === '|' && volta && volta['000001'], 'a lista de A desce de novo: pedidos ' + JSON.stringify(pedidas) + ', lista ' + JSON.stringify(volta));
  // Carta 2452: o pacote que acabou de chegar é marcado como de quem pediu; o envio seguinte dele não pede outra vez.
  await d.bloco.enviar(ctxD);
  afirmar(pedidas.length === 2, 'dois envios seguidos da mesma pessoa pedem o pacote uma vez só: ' + JSON.stringify(pedidas));

  console.log(falhas ? '\n' + falhas + ' falha(s).' : '\nTodos passaram.');
  process.exit(falhas ? 1 : 0);
})();
