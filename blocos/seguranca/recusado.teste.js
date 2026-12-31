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
vm.runInContext(['valeu', 'sqpNoMes', 'feitoHoje', 'luvasNaSemana', 'telaMeus', 'saiDoCelularEm', 'telaFila'].map(funcao).join('\n'), caixa);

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
process.exit(falhas ? 1 : 0);
