/* envio.js — a fila do bloco Portaria no App Compel (30/11/2026, 0.2.0: alinhado ao contrato da Frota).
 *
 * Roda na tela E no service worker da casca (blocos/README.md): nada de `document` nem `window`. A porta é do vigia no portão,
 * muitas vezes sem sinal: o registro nasce no celular e só depois sobe. O servidor é a rota da Frota (dona dos dados), ação
 * `frota_registrar_portaria` (docs/frota/CARTA_FROTA_PARA_APP_1.md).
 *
 * O QUE FAZER COM CADA RESPOSTA, e por quê (a Revisão, 30/11/2026, achou que a recusa da Frota virava reenvio para sempre):
 *   ok: true (repetido ou não) → enviado; só aqui o registro deixa de esperar. A chaveAparelho é a MESMA em toda tentativa;
 *                    com a rede caída no meio, o servidor que já gravou responde repetido:true e não grava de novo;
 *   ok: false COM `codigo` → a Frota recusou por regra (placa fora do cadastro, km inválido…): repetir não adianta. Sai da fila
 *                    como "recusado", com a frase dela (`mensagem`), e a tela avisa o vigia. Nunca é reenviado;
 *   sessaoExpirada / semSessao / 401 → apaga a marca de sessão dessa pessoa; a tela pede outra, com sinal, e a fila espera;
 *   qualquer outro "não" sem código (servidor ocupado, 5xx) → continua guardado e tenta de novo, MAS com teto: depois de
 *                    POR_MAX_TENTATIVAS respostas assim o registro vira "recusado" com aviso, para nada ficar subindo para sempre
 *                    e gastando o plano de dados do vigia;
 *   erro de rede   → para tudo, sem contar tentativa (sem sinal não é culpa do registro); a casca tenta de novo.
 * A hora que vale é a do servidor ao receber: o registro que esperou na fila sai com a hora do envio (a Frota avisou).
 */
var POR_BANCO = cascaBanco('portaria-bloco', 1, { registros: 'id', config: 'chave' });
var POR_DIAS_GUARDADOS = 35;   // o enviado fica no celular para a lista "últimos registros"; depois disso sai
var POR_MAX_TENTATIVAS = 12;   // respostas "não" sem código; passado disso o registro é dado como recusado, com aviso

function porGuardarRegistro(r) { r.estado = 'guardado'; r.guardadoEm = new Date().toISOString(); return POR_BANCO.gravar('registros', r); }
function porConfig(chave) { return POR_BANCO.ler('config', chave).then(function (x) { return x ? x.valor : undefined; }); }
function porGravarConfig(chave, valor) { return POR_BANCO.gravar('config', { chave: chave, valor: valor }); }

function porEsperando() {
  return POR_BANCO.listar('registros').then(function (l) {
    return l.filter(function (r) { return r.estado === 'guardado'; }).sort(function (a, b) { return a.aparelhoEm < b.aparelhoEm ? -1 : 1; });
  });
}

/* O que a Frota recebe: SÓ os campos do contrato. Base, data, hora e quem registrou ela ignora (vêm do cadastro da placa, do
   relógio dela e da sessão); o estado da fila e os erros ficam no celular. Campo vazio não vai. */
function porCorpoDoRegistro(r) {
  var c = { chaveAparelho: r.chaveAparelho, placa: r.placa, tipo: r.tipo };
  if (r.km !== undefined && r.km !== '') c.km = r.km;
  if (r.combustivel) c.combustivel = r.combustivel;
  if (r.motoristaMatricula) c.motoristaMatricula = r.motoristaMatricula;
  if (r.observacoes) c.observacoes = r.observacoes;
  if (r.saiuMaterial) { c.saiuMaterial = true; c.materiais = r.materiais; }
  if (r.atraso) { c.atraso = true; c.motivoDoAtraso = r.motivoDoAtraso; }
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
          var corpo = Object.assign({ acao: 'frota_registrar_portaria', sessao: sessao, enviadoPor: ctx.enviadoPor }, porCorpoDoRegistro(r));
          return ctx.postar(corpo).then(function (resp) {
            if (resp && (resp.sessaoExpirada || resp.semSessao)) return sessaoVenceu(mat).then(proximo);
            if (resp && resp.ok === true) { r.estado = 'enviado'; r.enviadoEm = new Date().toISOString(); r.resposta = { repetido: !!resp.repetido, id: resp.id }; r.ultimoErro = ''; resumo.enviados++; }
            else if (resp && resp.codigo) { r.estado = 'recusado'; r.visto = false; r.ultimoErro = resp.mensagem || resp.erro || 'A Frota recusou este registro.'; r.codigo = String(resp.codigo); }
            else {
              r.tentativas = (r.tentativas || 0) + 1; r.ultimoErro = (resp && (resp.mensagem || resp.erro)) || 'o servidor não aceitou agora'; resumo.erro = r.ultimoErro;
              if (r.tentativas >= POR_MAX_TENTATIVAS) { r.estado = 'recusado'; r.visto = false; r.ultimoErro = 'O servidor não aceitou depois de ' + r.tentativas + ' tentativas (' + r.ultimoErro + '). Avise a administração e lance no formulário antigo.'; }
            }
            return POR_BANCO.gravar('registros', r).then(proximo);
          });
        });
      }
      return proximo();
    }).then(porLimparVelhos)
      .then(porEsperando).then(function (l) { resumo.pendentes = l.length; return resumo; })
      .catch(function (e) {
        // Sem rede no meio: o que não subiu continua "guardado", sem contar tentativa. A casca tenta de novo.
        resumo.erro = e && e.msg || String(e && e.message || e); if (e && e.rede && e.comSinal) resumo.servidorFora = true; else if (e && e.rede) resumo.semRede = true;
        return porEsperando().then(function (l) { resumo.pendentes = l.length; return resumo; });
      });
  }
});
