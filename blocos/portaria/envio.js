/* envio.js — a fila do bloco Portaria no App Compel (30/11/2026).
 *
 * Roda na tela E no service worker da casca (blocos/README.md): nada de `document` nem `window`. A porta é do vigia no
 * portão, muitas vezes sem sinal: o registro nasce no celular, e só depois sobe. Servidor: a rota da Frota (dona dos dados).
 *
 * O QUE FAZER COM CADA RESPOSTA (a mesma lógica da Segurança, pelo mesmo motivo):
 *   ok ou jaTinha  → enviado. A chave do registro (id) é a proteção contra duplicidade: com sinal e sem resposta, a fila
 *                    manda de novo, e o servidor que já gravou responde jaTinha em vez de gravar duas vezes;
 *   sessaoExpirada ou semSessao → apaga a sessão guardada dessa pessoa (a tela pede outra, com sinal) e espera;
 *   recusa ou permanente → a regra do servidor disse não e repetir não adianta: fica "recusado", com a frase dele;
 *   qualquer outro "não" (servidor ocupado, tempo esgotado) → continua guardado e vai na próxima;
 *   erro de rede   → para tudo; o que não subiu espera, e a casca tenta de novo.
 * A hora que vale na planilha é a do SERVIDOR ao receber; a do aparelho vai junto (aparelhoEm) para o servidor ver a diferença
 * quando o registro esperou na fila.
 */
var POR_BANCO = cascaBanco('portaria-bloco', 1, { registros: 'id', config: 'chave' });
var POR_DIAS_GUARDADOS = 35;   // o enviado fica no celular para a lista "últimos registros"; depois disso sai

function porGuardarRegistro(r) { r.estado = 'guardado'; r.guardadoEm = new Date().toISOString(); return POR_BANCO.gravar('registros', r); }
function porConfig(chave) { return POR_BANCO.ler('config', chave).then(function (x) { return x ? x.valor : undefined; }); }
function porGravarConfig(chave, valor) { return POR_BANCO.gravar('config', { chave: chave, valor: valor }); }

function porEsperando() {
  return POR_BANCO.listar('registros').then(function (l) {
    return l.filter(function (r) { return r.estado === 'guardado'; }).sort(function (a, b) { return a.aparelhoEm < b.aparelhoEm ? -1 : 1; });
  });
}

/* O que fica só no celular (estado da fila, erros) não vai ao servidor. */
function porSemCamposLocais(r) {
  var c = {}; Object.keys(r).forEach(function (k) { if (['estado', 'guardadoEm', 'enviadoEm', 'ultimoErro', 'resposta', 'tentativas'].indexOf(k) < 0) c[k] = r[k]; });
  return c;
}

function porLimparVelhos() {
  var limite = new Date(Date.now() - POR_DIAS_GUARDADOS * 86400000).toISOString();
  return POR_BANCO.listar('registros').then(function (l) {
    return Promise.all(l.filter(function (r) { return (r.estado === 'enviado' && r.enviadoEm < limite) || (r.estado === 'recusado' && r.guardadoEm < limite); })
      .map(function (r) { return POR_BANCO.apagar('registros', r.id); }));
  });
}

cascaBlocoEnvia('portaria', {
  pendentes: function () { return porEsperando().then(function (l) { return l.length; }); },
  enviar: function (ctx) {
    var resumo = { enviados: 0, pendentes: 0, erro: '', semRede: false, servidorFora: false }, semSessao = {};
    function sessaoVenceu(mat) { semSessao[mat] = true; resumo.erro = 'A sessão venceu: abra a Portaria com sinal.'; return porGravarConfig('sessao:' + mat, null); }
    return porEsperando().then(function (fila) {
      var i = 0;
      function proximo() {
        if (i >= fila.length) return Promise.resolve();
        var r = fila[i++], mat = r.carimbo && r.carimbo.feitoPor && r.carimbo.feitoPor.matricula;
        if (!mat || semSessao[mat]) return proximo();
        return ctx.sessaoDe(mat).then(function (sessao) {
          if (!sessao) { semSessao[mat] = true; resumo.erro = 'Falta abrir a Portaria com sinal uma vez (sessão).'; return proximo(); }
          return ctx.postar({ acao: 'portariaMovimento', sessao: sessao, enviadoPor: ctx.enviadoPor, registro: porSemCamposLocais(r) }).then(function (resp) {
            if (resp && (resp.sessaoExpirada || resp.semSessao)) return sessaoVenceu(mat).then(proximo);
            if (resp && resp.ok) { r.estado = 'enviado'; r.enviadoEm = new Date().toISOString(); r.resposta = { jaTinha: !!resp.jaTinha, recebidoEm: resp.recebidoEm || '' }; resumo.enviados++; }
            else if (resp && (resp.recusa || resp.permanente)) { r.estado = 'recusado'; r.ultimoErro = resp.erro || 'recusado pelo servidor'; }
            else { r.ultimoErro = (resp && resp.erro) || 'o servidor não aceitou agora'; r.tentativas = (r.tentativas || 0) + 1; resumo.erro = r.ultimoErro; }
            return POR_BANCO.gravar('registros', r).then(proximo);
          });
        });
      }
      return proximo();
    }).then(porLimparVelhos)
      .then(porEsperando).then(function (l) { resumo.pendentes = l.length; return resumo; })
      .catch(function (e) {
        // Sem rede no meio: o que não subiu continua "guardado". A casca tenta de novo.
        resumo.erro = e && e.msg || String(e && e.message || e); if (e && e.rede && e.comSinal) resumo.servidorFora = true; else if (e && e.rede) resumo.semRede = true;
        return porEsperando().then(function (l) { resumo.pendentes = l.length; return resumo; });
      });
  }
});
