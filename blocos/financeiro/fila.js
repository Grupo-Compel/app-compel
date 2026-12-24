/* fila.js — as fotos do "Gastei do meu bolso" guardadas neste celular (pedido 784, 23/12/2026).
 *
 * Roda na tela E no service worker da casca (blocos/README.md): por isso nada de `document` nem `window`.
 *
 * TODA foto passa por aqui, com sinal ou sem: ela é gravada no celular antes de subir e só sai dele quando o servidor responde que a tem.
 * Com um caminho só, o sinal que cai no meio do envio é igual ao sinal que nunca houve, e a foto não se perde.
 *
 * E NÃO ENTRA DUAS VEZES: o número da foto nasce no toque e vai em toda tentativa. Se o servidor gravou e a resposta se perdeu, a segunda
 * tentativa volta como `jaTinha` (ou `jaEnviada`, se o reembolso já foi), e a foto só sai da fila.
 *
 * O QUE FAZER COM CADA RESPOSTA:
 *   ok (com ou sem jaTinha/jaEnviada) → sai do celular;
 *   sessaoExpirada → tenta renovar uma vez (no máximo a cada 10 minutos por matrícula) e, se não deu, espera;
 *   fotoRecusada   → o arquivo não serve e repetir não adianta: fica à vista, com a frase, até a pessoa tirar;
 *   listaCheia, ocupado, TELA_EM_AJUSTE → a próxima daria o mesmo: para por agora, e nada sai da fila;
 *   outro "não"    → fica, com a frase, e segue para a próxima;
 *   erro de rede   → para tudo; a casca tenta de novo quando o sinal volta.
 */
var FIN_BANCO = cascaBanco('financeiro-bloco', 1, { fotos: 'id', minis: 'id', config: 'chave' });
var FIN_RENOVAR_MS = 10 * 60000;

function finMatricula(m) { return cascaMatricula(m); }

function finFotos(matricula) {
  return FIN_BANCO.listar('fotos').then(function (l) {
    return l.filter(function (f) { return !matricula || f.matricula === finMatricula(matricula); })
      .sort(function (a, b) { return a.ordem - b.ordem; });
  });
}
function finEsperando() { return finFotos().then(function (l) { return l.filter(function (f) { return f.estado === 'guardada'; }); }); }

/* Em pedaços: String.fromCharCode com 300 mil argumentos estoura a pilha. */
function finBase64(blob) {
  return blob.arrayBuffer().then(function (buf) {
    var b = new Uint8Array(buf), s = '', passo = 0x8000;
    for (var i = 0; i < b.length; i += passo) s += String.fromCharCode.apply(null, b.subarray(i, i + passo));
    return btoa(s);
  });
}

/* A pessoa pode ter tirado a foto da lista enquanto ela subia: gravar o erro sem reler a traria de volta. */
function finAnotar(id, muda) {
  return FIN_BANCO.ler('fotos', id).then(function (f) {
    if (!f) return null;
    muda(f);
    return FIN_BANCO.gravar('fotos', f);
  });
}

/* A miniatura passa a valer pelo número que o servidor deu à foto, para a lista não baixar a foto inteira de novo. */
function finSubiu(f, resp) {
  var dono = f.papel === 'recibo'
    ? (resp.recibos || []).filter(function (r) { return r.id === f.recibo; })[0]
    : (resp.despesas || []).filter(function (d) { return d.id === (resp.despesa || f.id); })[0];
  var daqui = dono && dono.fotos && dono.fotos[dono.fotos.length - 1];
  var mini = daqui && f.mini && !resp.jaTinha ? FIN_BANCO.gravar('minis', { id: daqui, url: f.mini }).catch(function () { }) : Promise.resolve();
  return mini.then(function () { return FIN_BANCO.apagar('fotos', f.id); });
}

cascaBlocoEnvia('financeiro', {
  pendentes: function () { return finEsperando().then(function (l) { return l.length; }); },
  enviar: function (ctx) {
    var resumo = { enviados: 0, pendentes: 0, erro: '', semRede: false, servidorFora: false, ultima: null, avisos: [] };
    var vistas = {}, semSessao = {}, tentouRenovar = {};

    /* A hora é gravada ANTES de pedir: a tentativa que falha também conta, senão cada abertura do app gastaria um token do Núcleo. */
    function renovou(mat) {
      if (!ctx.renovarSessao || tentouRenovar[mat]) return Promise.resolve(false);
      tentouRenovar[mat] = true;
      return FIN_BANCO.ler('config', 'renovouEm:' + mat).then(function (x) {
        var agora = Date.now();
        if (x && x.valor <= agora && agora - x.valor < FIN_RENOVAR_MS) return false;
        return FIN_BANCO.gravar('config', { chave: 'renovouEm:' + mat, valor: agora })
          .then(function () { return ctx.renovarSessao(mat); })
          .then(function (n) { return !!(n && n.ok === true); }, function () { return false; });
      });
    }
    function semEntrada(f) {
      return renovou(f.matricula).then(function (ok) {
        if (ok) { delete vistas[f.id]; return; }
        semSessao[f.matricula] = true; resumo.erro = 'Abra o Gastei do meu bolso com sinal para as fotos subirem.';
      });
    }

    function subir(f) {
      return ctx.sessaoDe(f.matricula).then(function (sessao) {
        if (!sessao) return semEntrada(f);
        return criarRecibo(f, sessao).then(function (antes) {
          return antes || finBase64(f.blob).then(function (dados) { return mandar(f, sessao, dados); });
        }).then(function (r) { return entender(f, r); });
      });
    }
    /* O comprovante que chega antes do recibo ficaria solto na lista. Devolve a recusa, se houver; vazio, pode seguir. */
    function criarRecibo(f, sessao) {
      if (!f.reciboNovo || f.papel) return Promise.resolve(null);
      return ctx.postar({ acao: 'reembolsoRecibo', sessao: sessao, chave: f.recibo, recibo: f.recibo }).then(function (r) {
        return r && r.ok ? reciboExiste(f.recibo) : (r || {});
      });
    }
    /* Uma vez criado, não se cria de novo: a pessoa pode tê-lo tirado no computador. */
    function reciboExiste(recibo) {
      return finFotos().then(function (l) {
        return Promise.all(l.filter(function (x) { return x.recibo === recibo && x.reciboNovo; }).map(function (x) { return finAnotar(x.id, function (y) { y.reciboNovo = false; }); }));
      }).then(function () { return null; });
    }
    function mandar(f, sessao, dados) {
      return ctx.postar({ acao: 'reembolsoFoto', sessao: sessao, chave: f.id, foto: f.id, dados: dados, tipo: 'image/jpeg', dia: f.dia,
        recibo: f.recibo || undefined, papel: f.papel || undefined }, 120000);
    }
    function entender(f, r) {
      if (r && r.sessaoExpirada) return semEntrada(f);
      if (r && r.ok) {
        resumo.enviados++;
        if (r.aviso) resumo.avisos.push(r.aviso);
        if (r.despesas) resumo.ultima = { matricula: f.matricula, resposta: r };
        return (f.papel && f.reciboNovo ? reciboExiste(f.recibo) : Promise.resolve()).then(function () { return finSubiu(f, r); });
      }
      var frase = (r && r.erro) || 'O Financeiro não respondeu agora.';
      if (r && r.fotoRecusada) return finAnotar(f.id, function (x) { x.estado = 'recusada'; x.erro = frase; });
      resumo.erro = frase;
      if (!r || r.listaCheia || r.ocupado || r.codigo === 'TELA_EM_AJUSTE') semSessao[f.matricula] = true;
      return finAnotar(f.id, function (x) { x.erro = frase; });
    }

    /* Relê a fila a cada foto: a que a pessoa tirou enquanto a anterior subia vai no mesmo envio. */
    function proxima() {
      return finEsperando().then(function (l) {
        var f = l.filter(function (x) { return !vistas[x.id] && !semSessao[x.matricula]; })[0];
        if (!f) return;
        vistas[f.id] = true;
        return subir(f).then(proxima);
      });
    }
    return proxima().catch(function (e) {
      resumo.erro = e && (e.msg || e.message) || String(e);
      if (e && e.rede && e.comSinal) resumo.servidorFora = true; else if (e && e.rede) resumo.semRede = true;
    }).then(finEsperando).then(function (l) { resumo.pendentes = l.length; return resumo; });
  }
});
