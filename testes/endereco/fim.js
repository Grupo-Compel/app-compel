/* Endereço de TESTE: a faixa, a porta de administrador e a foto com a equipe já ligada neste aparelho. */
(function () {
  'use strict';
  var faixa = document.createElement('div');
  faixa.id = 'faixaDeTeste';
  faixa.textContent = 'TESTE · o que você salvar vai para a base de verdade';
  faixa.style.cssText = 'position:sticky;top:0;z-index:2000000000;background:#FFD400;color:#231F20;font:600 13px/1.3 system-ui,sans-serif;text-align:center;padding:6px 8px';
  document.body.insertBefore(faixa, document.body.firstChild);

  // A trava da foto vale só AQUI: o parâmetro do servidor fica vazio, e ninguém do App de verdade é avisado nem recusado.
  if (typeof regraDaFotoDaEquipe === 'function') regraDaFotoDaEquipe = function () { var d = hoje(); return { desde: d, trava: d }; };

  /* Porta de tela, e não de segurança: o código é público e o servidor confere cada pessoa como no App. Serve para
     ninguém usar o teste por engano. */
  if (typeof pessoaAtual !== 'function') return;
  setInterval(function () {
    var p = pessoaAtual(), barrar = !!p && !(p.modulos || []).some(function (m) { return String(m.perfil || '').toUpperCase() === 'ADMIN'; });
    var porta = document.getElementById('portaDeTeste');
    if (!barrar) { if (porta) porta.remove(); return; }
    if (porta) return;
    porta = document.createElement('div');
    porta.id = 'portaDeTeste';
    porta.style.cssText = 'position:fixed;inset:0;z-index:2100000000;background:#231F20;color:#fff;display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;padding:24px;text-align:center;font:16px/1.5 system-ui,sans-serif';
    porta.innerHTML = '<p>Este é o endereço de teste do App. Só abre para administrador.<br>Use o App Compel de sempre.</p><button type="button" style="font:inherit;padding:12px 24px;border-radius:12px;border:0">Sair</button>';
    porta.querySelector('button').addEventListener('click', function () { sair(); });
    document.body.appendChild(porta);
  }, 500);
})();
