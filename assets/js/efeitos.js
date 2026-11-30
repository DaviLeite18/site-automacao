/*
 * SMS Web – efeitos leves (sem biblioteca): radar no login, texto que "decodifica" e holofote nos cartões.
 * Tudo respeita "reduzir movimento" do sistema e para quando a aba fica escondida.
 * Carregue depois do comum.js e antes do script da página.
 */
(function () {
  "use strict";
  const calmo = matchMedia("(prefers-reduced-motion: reduce)");
  // cor de um token já resolvida em rgb() (o canvas não entende var() nem todo color-mix)
  let provador = null;
  const cache = {};
  function css(nome) {
    if (cache[nome]) return cache[nome];
    if (!provador) { provador = document.createElement("span"); provador.hidden = true; document.body.append(provador); }
    provador.style.color = `var(${nome})`;
    return (cache[nome] = getComputedStyle(provador).color);
  }
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { for (const k in cache) delete cache[k]; });

  // ------------------------------------------------------------------ texto que decodifica
  /**
   * Mostra `texto` em `alvo` com caracteres embaralhados que se resolvem da esquerda para a direita.
   * O leitor de tela recebe só o texto final (o embaralhado fica em aria-hidden). Não repete se o texto não mudou.
   */
  const SINAIS = "01<>/#%&*+=?$";   // só ASCII: a Bahnschrift não tem os blocos gráficos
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

  // ------------------------------------------------------------------ radar do login
  function radar(painel) {
    const tela = document.createElement("canvas");
    tela.className = "radar";
    tela.setAttribute("aria-hidden", "true");
    painel.append(tela);
    const ctx = tela.getContext("2d");
    let w = 0, h = 0, cx = 0, cy = 0, raio = 0, angulo = -Math.PI / 2, ultimo = 0, rodando = true;
    const VOLTA = 6000;                                     // ms por volta
    // "navios": ângulo e distância do centro; acendem quando a varredura passa
    const navios = Array.from({ length: 9 }, () => ({
      a: Math.random() * Math.PI * 2, d: 0.25 + Math.random() * 0.7, brilho: 0,
      deriva: (Math.random() - 0.5) * 0.00004, alerta: Math.random() < 0.2,
    }));
    function medir() {
      const r = painel.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 1.5);
      w = r.width; h = r.height;
      tela.width = w * dpr; tela.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = w * 0.74; cy = h * 0.4; raio = Math.max(w, h) * 0.48;
    }
    const QUADRO = 1000 / 30;                               // 30 quadros por segundo bastam para o radar
    function desenhar(t) {
      if (rodando && ultimo && t - ultimo < QUADRO) { requestAnimationFrame(desenhar); return; }
      const dt = ultimo ? t - ultimo : 16;
      ultimo = t;
      const anterior = angulo;
      angulo = (angulo + (dt / VOLTA) * Math.PI * 2) % (Math.PI * 2);
      const linha = css("--radar-linha"), varredura = css("--radar-varredura");
      ctx.clearRect(0, 0, w, h);
      // anéis e eixos
      ctx.strokeStyle = linha; ctx.lineWidth = 1;
      for (let i = 1; i <= 4; i++) { ctx.beginPath(); ctx.arc(cx, cy, (raio * i) / 4, 0, Math.PI * 2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(cx - raio, cy); ctx.lineTo(cx + raio, cy); ctx.moveTo(cx, cy - raio); ctx.lineTo(cx, cy + raio); ctx.stroke();
      // rastro da varredura (fatia que some para trás)
      const rastro = ctx.createConicGradient ? ctx.createConicGradient(angulo - 0.9, cx, cy) : null;
      if (rastro) {
        rastro.addColorStop(0, "transparent");
        rastro.addColorStop(0.9 / (Math.PI * 2), varredura);
        rastro.addColorStop(0.9 / (Math.PI * 2) + 0.001, "transparent");
        ctx.fillStyle = rastro;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, raio, angulo - 0.9, angulo); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = varredura; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(angulo) * raio, cy + Math.sin(angulo) * raio); ctx.stroke();
      // navios
      for (const n of navios) {
        n.a = (n.a + n.deriva * dt + Math.PI * 2) % (Math.PI * 2);
        const passou = anterior <= angulo ? n.a > anterior && n.a <= angulo : n.a > anterior || n.a <= angulo;
        if (passou) n.brilho = 1;
        n.brilho = Math.max(0, n.brilho - dt / 4500);
        if (n.brilho <= 0) continue;
        const x = cx + Math.cos(n.a) * n.d * raio, y = cy + Math.sin(n.a) * n.d * raio;
        const cor = css(n.alerta ? "--radar-alerta" : "--radar-ponto");
        ctx.globalAlpha = n.brilho;
        ctx.fillStyle = cor;
        ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = n.brilho * 0.35;
        ctx.beginPath(); ctx.arc(x, y, 3 + (1 - n.brilho) * 14, 0, Math.PI * 2); ctx.strokeStyle = cor; ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (rodando) requestAnimationFrame(desenhar);
    }
    // só gira com o painel visível (o login nasce escondido) e com a aba à vista
    const deveRodar = () => !calmo.matches && !document.hidden && w > 0;
    function retomar() {
      const antes = rodando;
      rodando = deveRodar();
      ultimo = 0;
      if (rodando && !antes) requestAnimationFrame(desenhar);
      if (!rodando && w > 0) desenhar(0);               // parado: um quadro só
    }
    rodando = false;
    new ResizeObserver(() => { medir(); retomar(); }).observe(painel);
    document.addEventListener("visibilitychange", retomar);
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

  // ------------------------------------------------------------------ início
  function iniciar() {
    const painel = document.querySelector(".login-marca");
    if (painel) {
      radar(painel);
      // o nome decodifica quando o login aparece de fato
      const h1 = painel.querySelector("h1"), nome = h1.textContent.trim();
      const vigia = new ResizeObserver(() => {
        if (!painel.getBoundingClientRect().width) return;
        vigia.disconnect();
        decodificar(h1, nome, 1100);
      });
      vigia.observe(painel);
    }
    holofote();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();

  window.SMS = Object.assign(window.SMS || {}, { decodificar });
})();
