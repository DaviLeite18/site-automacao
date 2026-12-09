/*
 * Portal do SMS – efeitos leves (sem biblioteca): texto que "decodifica" e holofote nos cartões.
 * Tudo respeita "reduzir movimento" do sistema.
 * Carregue depois do comum.js e antes do script da página.
 */
(function () {
  "use strict";
  const calmo = matchMedia("(prefers-reduced-motion: reduce)");

  // ------------------------------------------------------------------ texto que decodifica
  /**
   * Mostra `texto` em `alvo` com caracteres embaralhados que se resolvem da esquerda para a direita.
   * O leitor de tela recebe só o texto final (o embaralhado fica em aria-hidden). Não repete se o texto não mudou.
   */
  const SINAIS = "01<>/#%&*+=?$";
  function decodificar(alvo, texto, duracao) {
    if (!alvo || alvo.dataset.texto === texto) return;
    alvo.dataset.texto = texto;
    const leitor = document.createElement("span");
    leitor.className = "so-leitor";
    leitor.textContent = texto;
    const visivel = document.createElement("span");
    visivel.setAttribute("aria-hidden", "true");
    visivel.className = "decodifica";
    alvo.replaceChildren(leitor, visivel);
    if (calmo.matches) { visivel.textContent = texto; return; }
    const total = duracao || 650, inicio = performance.now();
    const quadro = (agora) => {
      if (alvo.dataset.texto !== texto) return;            // chegou outro texto no meio
      const p = Math.min((agora - inicio) / total, 1);
      const pronto = Math.floor(p * texto.length);
      let s = texto.slice(0, pronto);
      for (let i = pronto; i < texto.length; i++) {
        s += texto[i] === " " ? " " : SINAIS[(Math.random() * SINAIS.length) | 0];
      }
      visivel.textContent = s;
      if (p < 1) requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
  }

  // ------------------------------------------------------------------ holofote nos cartões
  // a posição do mouse vai para --mx/--my do cartão; o CSS desenha a luz (app.css, "holofote")
  function holofote() {
    if (calmo.matches || !matchMedia("(hover: hover)").matches) return;
    // no máximo uma atualização por quadro, e só no cartão sob o mouse
    let pendente = null;
    document.addEventListener("pointermove", (e) => {
      const primeiro = !pendente;
      pendente = e;
      if (!primeiro) return;
      requestAnimationFrame(() => {
        const ev = pendente;
        pendente = null;
        const c = ev.target.closest && ev.target.closest(".cartao");
        if (!c) return;
        const r = c.getBoundingClientRect();
        c.style.setProperty("--mx", `${ev.clientX - r.left}px`);
        c.style.setProperty("--my", `${ev.clientY - r.top}px`);
      });
    }, { passive: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", holofote);
  else holofote();

  window.SMS = Object.assign(window.SMS || {}, { decodificar });
})();
