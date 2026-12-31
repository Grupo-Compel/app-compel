/* O registro recusado pelo servidor não vale: não conta como feito, nem na meta, e a fila avisa quando ele sai do celular.
   Roda com `node blocos/seguranca/recusado.teste.js`. Dados inventados. */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');
var fonte = fs.readFileSync(path.join(__dirname, 'tela.js'), 'utf8'), falhas = 0;
function afirmar(c, msg) { if (!c) { falhas++; console.log('  FALHA ' + msg); } else console.log('  ok    ' + msg); }
function funcao(nome) { var m = new RegExp('^function ' + nome + '\\([\\s\\S]*?(\\n}|}$)', 'm').exec(fonte); return m ? m[0] : ''; }
function reg(tipo, estado) {
  return { id: tipo + estado, tipo: tipo, estado: estado, dia: '2026-12-30', guardadoEm: '2026-12-30T12:00:00.000Z', ultimoErro: 'sem acesso à base',
    carimbo: { feitoEm: '2026-12-30T12:00:00.000Z', emNomeDe: { matricula: '1', nome: 'Pessoa Inventada' } } };
}
var caixa = { S: { pacote: { feitasNoMes: { sqp: 2 } }, registros: [], pessoa: { matricula: '1' } }, SEG_DIAS_GUARDADOS: 35, h: String,
  hoje: function () { return '2026-12-30'; }, TITULOS: { epi: 'EPI', luvas: 'Luvas', sqp: 'SQP', veicular: 'Veicular' } };
vm.createContext(caixa);
vm.runInContext(['valeu', 'itemDoDia', 'jaRefeito', 'pacoteAindaDe', 'sqpNoMes', 'feitoHoje', 'luvasNaSemana', 'telaMeus', 'saiDoCelularEm', 'telaFila'].map(funcao).join('\n'), caixa);

caixa.S.registros = [reg('epi', 'recusado'), reg('luvas', 'recusado'), reg('sqp', 'recusado'), reg('veicular', 'recusado')];
afirmar(!caixa.feitoHoje('epi', '1') && !caixa.feitoHoje('veicular', '1'), 'recusado não conta como feito hoje');
afirmar(!caixa.luvasNaSemana('1'), 'luva recusada não cumpre a semana');
afirmar(caixa.sqpNoMes() === 2, 'SQP recusada não entra na meta');
afirmar(/EPI\/EPC: <b>0<\/b>/.test(caixa.telaMeus()), '"Meus dados" não conta o recusado');
var fila = caixa.telaFila();
afirmar(/RECUSADO: sem acesso à base/.test(fila) && /não conta como feito/.test(fila), 'a fila diz que o recusado não conta');
afirmar(/sai deste celular em 03\/02\/2027/.test(fila), 'a fila diz o dia em que o recusado sai do celular');

caixa.S.registros = [reg('epi', 'guardado'), reg('sqp', 'guardado'), reg('sqp', 'enviado'), reg('luvas', 'enviado')];
afirmar(!!caixa.feitoHoje('epi', '1') && caixa.luvasNaSemana('1') && caixa.sqpNoMes() === 3, 'o que espera sinal e o enviado continuam valendo');
afirmar(!/sai deste celular/.test(caixa.telaFila()), 'quem só espera sinal não ganha aviso de saída');

/* Refeito: o recusado perde o "Mandar de novo", para não subir em dobro (carta 3989). */
/* Os aceitos e os da fila são feitos depois do recusado, salvo quando o caso diz outra hora. */
function com(tipo, estado, id, mais) { return Object.assign(reg(tipo, estado), { id: id }, estado === 'recusado' ? {} : { guardadoEm: '2026-12-30T15:00:00.000Z' }, mais); }
function botoes(l) { caixa.S.registros = l; return (caixa.telaFila().match(/data-acao="reenviar" data-id="[^"]*"/g) || []).map(function (x) { return x.split('"')[3]; }).join(','); }
['guardado', 'enviado'].forEach(function (e) {
  afirmar(botoes([com('epi', 'recusado', 'a'), com('epi', e, 'b')]) === '', 'EPI refeito (' + e + '): sem botão');
});
botoes([com('epi', 'recusado', 'a'), com('epi', 'guardado', 'b')]);
afirmar(/já foi refeito/.test(caixa.telaFila()), 'a fila explica por que não há botão');
afirmar(botoes([com('epi', 'recusado', 'a'), com('epi', 'recusado', 'b')]) === 'a,b', 'dois recusados, nenhum aceito: os dois podem subir');
afirmar(botoes([com('epi', 'recusado', 'a'), com('epi', 'enviado', 'b', { dia: '2026-12-29' })]) === 'a', 'de outro dia não substitui');
afirmar(botoes([com('epi', 'recusado', 'a'), com('epi', 'enviado', 'b', { carimbo: { feitoEm: '', emNomeDe: { matricula: '2' } } })]) === 'a', 'de outra pessoa não substitui');
var carro = function (e, id, placa) { return com('veicular', e, id, { veiculo: { placa: placa } }); };
afirmar(botoes([carro('recusado', 'a', 'ABC-1D23'), carro('enviado', 'b', 'abc1d23')]) === '', 'o mesmo carro: sem botão');
afirmar(botoes([carro('recusado', 'a', 'ABC1D23'), carro('enviado', 'b', 'XYZ9A88')]) === 'a', 'outro carro no mesmo dia continua podendo subir');
var luva = function (e, id, codigos) { return com('luvas', e, id, { luvas: { itens: codigos.map(function (c) { return { codigo: c }; }) } }); };
afirmar(botoes([luva('recusado', 'a', ['10', '11']), luva('enviado', 'b', ['11', '10', '12'])]) === '', 'as mesmas luvas refeitas: sem botão');
afirmar(botoes([luva('recusado', 'a', ['10', '11']), luva('enviado', 'b', ['10'])]) === 'a', 'faltou uma luva: o botão fica');
var sqp = function (e, id, local) { return com('sqp', e, id, { inspecao: { equipe: 'EQ1', local: local, obra: '' } }); };
afirmar(botoes([sqp('recusado', 'a', 'Rua A'), sqp('guardado', 'b', 'Rua A')]) === '' && botoes([sqp('recusado', 'a', 'Rua A'), sqp('guardado', 'b', 'Rua B')]) === 'a', 'SQP: só a da mesma equipe e local substitui');
var blitz = function (e, id, alvo) { return com('blitz', e, id, { inspecao: { alvo: { tipo: 'pessoa', id: alvo } } }); };
afirmar(botoes([blitz('recusado', 'a', '7'), blitz('enviado', 'b', '7')]) === '' && botoes([blitz('recusado', 'a', '7'), blitz('enviado', 'b', '8')]) === 'a', 'Blitz: por quem ou o que foi inspecionado');
var corr = function (e, id, irr, dia) { return com('correcao', e, id, { dia: dia, correcao: { idIrregularidade: irr } }); };
afirmar(botoes([corr('recusado', 'a', 'I1', '2026-12-29'), corr('enviado', 'b', 'I1', '2026-12-30')]) === '', 'correção da mesma irregularidade, em qualquer dia');
afirmar(/if \(a === 'reenviar'\)[^\n]*jaRefeito\(r, S\.registros\)/.test(fonte), 'o toque também confere, se a tela estiver velha');
/* Aceito de manhã e recusado à tarde (Revisão 2 nº 3990): o recusado é outro trabalho, e o botão fica. */
var cedo = { guardadoEm: '2026-12-30T08:00:00.000Z' };
afirmar(botoes([com('epi', 'enviado', 'b', cedo), com('epi', 'recusado', 'a')]) === 'a', 'aceito antes do recusado não substitui');
afirmar(botoes([com('sqp', 'enviado', 'b', Object.assign({ inspecao: { equipe: 'EQ1', local: 'Rua A' } }, cedo)), sqp('recusado', 'a', 'Rua A')]) === 'a', 'SQP de antes, no mesmo local: o botão fica');
var antiga = luva('enviado', 'b', ['10']); Object.assign(antiga, cedo);
afirmar(botoes([antiga, luva('recusado', 'a', ['10'])]) === 'a', 'luva testada antes não substitui');
afirmar(botoes([Object.assign(corr('enviado', 'b', 'I1', '2026-12-30'), cedo), corr('recusado', 'a', 'I1', '2026-12-30')]) === 'a', 'correção de antes: o botão fica');
process.exit(falhas ? 1 : 0);
