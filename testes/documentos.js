#!/usr/bin/env node
/*
 * AS REGRAS DO DOCUMENTO DO CARRO (830), sem navegador: o documentos.js roda aqui com um banco e um servidor imitados.
 * Confere o que se baixa, o que se apaga e o que nunca se apaga. A tela é conferida na bateria da casca (casca.js).
 * Placas e documentos inventados.
 *
 * Uso: node testes/documentos.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var CODIGO = fs.readFileSync(path.join(__dirname, '..', 'documentos.js'), 'utf8');

function celular() {
  var C = { bancos: { carros: {}, copias: {} }, pedidos: [], sinal: true, dia: '2026-12-31', servidor: null };
  var ctx = {
    console: console, setTimeout: setTimeout, clearTimeout: clearTimeout, AbortController: AbortController, URL: URL, Blob: Blob,
    Uint8Array: Uint8Array, Date: Date, Promise: Promise, atob: atob,
    navigator: {}, window: { addEventListener: function () { } }, document: { addEventListener: function () { }, activeElement: null },
    VERSAO_APP: 'teste',
    E: { tela: 'inicio', atual: { chave: 'p1' }, pessoas: { p1: { sessao: 's1' }, p2: { sessao: 's2' } } },
    pessoaAtual: function () { return ctx.E.atual && ctx.E.pessoas[ctx.E.atual.chave] || null; },
    entradaValeHoje: function () { return true; }, comSinal: function () { return C.sinal; }, telaLogada: function () { return true; },
    enderecoDoLogin: function () { return 'https://login.teste.invalid/nucleo/api/app'; },
    fusoDe: function () { return 'America/Sao_Paulo'; }, diaNoFuso: function () { return C.dia; },
    esc: function (s) { return String(s === null || s === undefined ? '' : s); }, brDe: function (i) { return i ? i.slice(0, 10).split('-').reverse().join('/') : ''; },
    diasEntre: function (a, b) { return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000); }, mensagens: function () { return ''; },
    desenhar: function () { }, mostrarErro: function (t) { C.erro = t; ctx.E.erro = t; },
    cascaBanco: function () {
      var copiar = function (v) { return v === undefined ? v : structuredClone(v); };
      return {
        ler: function (l, k) { return Promise.resolve(copiar(C.bancos[l][k])); },
        gravar: function (l, v) { C.bancos[l][v.chave || v.id] = copiar(v); return Promise.resolve(); },
        apagar: function (l, k) { delete C.bancos[l][k]; return Promise.resolve(); }
      };
    },
    fetch: function (url, op) {
      var corpo = JSON.parse(op.body);
      C.pedidos.push(corpo); C.url = url;
      if (!C.sinal) return Promise.reject(new Error('sem rede'));
      var r = C.servidor(corpo);
      return Promise.resolve({ json: function () { return r === null ? Promise.reject(new Error('não é JSON')) : Promise.resolve(r); } });
    }
  };
  vm.createContext(ctx); vm.runInContext(CODIGO, ctx);
  C.ctx = ctx;
  C.conferir = function () { return ctx.prepararDocumentos(true); };
  C.copias = function () { return Object.keys(C.bancos.copias).sort(); };
  return C;
}

/* O servidor de todo dia: um carro com dois documentos. */
function frota(placa, o) {
  o = o || {};
  var docs = o.documentos || [
    { tipo: 'crlv', rotulo: 'CRLV 2026', validade: '2027-06-30', situacao: 'EM_DIA', versao: 'v1', temArquivo: true },
    { tipo: 'diel', rotulo: 'Laudo dielétrico', validade: '2027-03-15', situacao: 'EM_DIA', versao: 'v1', temArquivo: true }];
  return function (c) {
    if (c.acao === 'frota_listar_documentos_do_carro') {
      var p = c.placa || placa;
      return { ok: true, placa: p, origem: c.placa && c.placa !== placa ? 'escolhido' : 'hoje', conferidoEm: '2026-12-31T09:12:00Z', documentos: docs, carrosDaBase: [{ placa: 'TST4B56', tipo: 'Caminhonete' }] };
    }
    var d = docs.filter(function (x) { return x.tipo === c.tipo; })[0];
    return { ok: true, placa: c.placa, tipo: c.tipo, versao: d.versao, paginas: [{ mime: 'application/pdf', base64: Buffer.from('%PDF-' + c.placa + c.tipo).toString('base64') }] };
  };
}
function baixados(C) { return C.pedidos.filter(function (p) { return p.acao === 'frota_obter_documento_do_carro'; }).length; }

var TESTES = {
  async desligado_nao_guarda_nem_mostra() {
    for (var resposta of [{ ok: false, recusa: true, erro: 'Não disponíveis.' }, null, { ok: false, erro: 'Ação desconhecida.' }]) {
      var C = celular(); C.servidor = function () { return resposta; };
      await C.conferir();
      assert.deepStrictEqual(C.copias(), []); assert.strictEqual(C.ctx.htmlDoCartaoDoCarro(), '');
    }
  },
  async baixa_uma_vez_no_servidor_do_login_e_mostra_a_data() {
    var C = celular(); C.servidor = frota('TST1A23');
    await C.conferir();
    assert.strictEqual(C.url, 'https://login.teste.invalid/frota/api/app');
    assert.strictEqual(C.pedidos[0].sessao, 's1');
    assert.deepStrictEqual(C.copias(), ['p1|TST1A23|crlv', 'p1|TST1A23|diel']);
    await C.conferir();
    assert.strictEqual(baixados(C), 2);
    C.ctx.E.tela = 'carro';
    var h = C.ctx.telaCarro();
    assert.match(h, /TST1A23/); assert.match(h, /baixado /); assert.match(h, /No celular/); assert.match(h, /sem internet/);
  },
  async versao_nova_baixa_de_novo_e_sem_resposta_fica_a_anterior() {
    var C = celular(); C.servidor = frota('TST1A23'); await C.conferir();
    var novos = [{ tipo: 'crlv', rotulo: 'CRLV 2027', validade: '2027-06-30', situacao: 'EM_DIA', versao: 'v2', temArquivo: true }];
    var servidor = frota('TST1A23', { documentos: novos });
    C.servidor = function (c) { return c.acao === 'frota_obter_documento_do_carro' ? null : servidor(c); };
    await C.conferir();
    assert.deepStrictEqual(C.copias(), ['p1|TST1A23|crlv'], 'o que saiu da lista é apagado; a versão velha fica até a nova chegar');
    assert.strictEqual(C.bancos.carros.p1.copias.crlv.versao, 'v1');
    C.servidor = servidor; await C.conferir();
    assert.strictEqual(C.bancos.carros.p1.copias.crlv.versao, 'v2');
  },
  async nada_apaga_sem_resposta_boa() {
    var C = celular(); C.servidor = frota('TST1A23'); await C.conferir();
    var antes = C.copias();
    C.sinal = false; await C.conferir(); C.sinal = true;
    for (var resposta of [null, { ok: false, tentarDeNovo: true }, { ok: false, sessaoExpirada: true }, { ok: false, recusa: true, erro: 'Modo gravação.' }]) {
      C.servidor = function () { return resposta; };
      await C.conferir();
      assert.deepStrictEqual(C.copias(), antes, JSON.stringify(resposta));
    }
    C.servidor = function () { return { ok: true, placa: null, motivo: 'SEM_CARRO', frase: 'Sem carro.', documentos: [], carrosDaBase: [] }; };
    await C.conferir();
    assert.deepStrictEqual(C.copias(), antes, 'SEM_CARRO não apaga');
    C.ctx.E.tela = 'carro';
    assert.match(C.ctx.telaCarro(), /Não achei o checklist/);
  },
  async outro_carro_apaga_os_do_anterior() {
    var C = celular(); C.servidor = frota('TST1A23'); await C.conferir();
    vm.runInContext("DOC.busca = 'TS'", C.ctx);
    C.servidor = frota('TST4B56'); await C.conferir();
    assert.deepStrictEqual(C.copias(), ['p1|TST4B56|crlv', 'p1|TST4B56|diel']);
    assert.strictEqual(vm.runInContext('DOC.busca', C.ctx), null, 'a busca aberta se fecha');
    C.ctx.E.tela = 'carro';
    assert.match(C.ctx.telaCarro(), /do TST1A23 saíram deste celular/);
  },
  async quem_nao_dirige_perde_a_copia_e_o_cartao() {
    var C = celular(); C.servidor = frota('TST1A23'); await C.conferir();
    C.servidor = function () { return { ok: true, placa: null, motivo: 'NAO_DIRIGE', frase: 'Só para quem dirige.', documentos: [], carrosDaBase: [] }; };
    await C.conferir();
    assert.deepStrictEqual(C.copias(), []); assert.strictEqual(C.ctx.htmlDoCartaoDoCarro(), '');
  },
  async escolha_de_outro_carro_vale_no_dia() {
    var C = celular(); C.servidor = frota('TST1A23'); await C.conferir();
    await C.ctx.escolherCarro('TST4B56');
    assert.deepStrictEqual(C.copias(), ['p1|TST4B56|crlv', 'p1|TST4B56|diel']);
    await C.conferir();
    assert.strictEqual(C.pedidos[C.pedidos.length - 1].placa, 'TST4B56', 'no mesmo dia continua o escolhido');
    C.dia = '2027-01-01'; await C.conferir();
    assert.deepStrictEqual(C.copias(), ['p1|TST1A23|crlv', 'p1|TST1A23|diel'], 'no outro dia volta o do checklist');
  },
  async escolha_sem_internet_nao_muda_nada() {
    var C = celular(); C.servidor = frota('TST1A23'); await C.conferir();
    C.sinal = false; await C.ctx.escolherCarro('TST4B56');
    assert.deepStrictEqual(C.copias(), ['p1|TST1A23|crlv', 'p1|TST1A23|diel']);
  },
  async outra_pessoa_nao_ve_e_tirar_os_dados_apaga() {
    var C = celular(); C.servidor = frota('TST1A23'); await C.conferir();
    C.sinal = false;
    C.ctx.E.atual = { chave: 'p2' }; await C.conferir();
    assert.strictEqual(C.ctx.htmlDoCartaoDoCarro(), '', 'a outra pessoa não vê');
    C.ctx.E.atual = { chave: 'p1' }; await C.conferir();
    assert.match(C.ctx.htmlDoCartaoDoCarro(), /TST1A23/, 'e a dona vê, sem internet');
    delete C.ctx.E.pessoas.p1; C.ctx.E.atual = null;
    await C.ctx.documentosEsquecer('p1');
    assert.deepStrictEqual(C.copias(), []); assert.deepStrictEqual(Object.keys(C.bancos.carros), []);
  },
  async tirar_os_dados_no_meio_do_download_nao_deixa_resto() {
    var C = celular(), servidor = frota('TST1A23');
    C.servidor = function (c) {
      if (c.acao === 'frota_obter_documento_do_carro') { delete C.ctx.E.pessoas.p1; C.ctx.E.atual = null; }
      return servidor(c);
    };
    await C.conferir();
    assert.deepStrictEqual(C.copias(), []);
  }
};

(async function () {
  var falhas = 0;
  for (var nome of Object.keys(TESTES)) {
    try { await TESTES[nome](); console.log('ok    ' + nome); } catch (e) { falhas++; console.log('FALHA ' + nome + ': ' + e.message); }
  }
  console.log(Object.keys(TESTES).length - falhas + ' de ' + Object.keys(TESTES).length);
  process.exit(falhas ? 1 : 0);
})();
