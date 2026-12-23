/* Atendimento do chat (Portal do SMS)
   Conversas do Chat do SMS: fila por carteira, resposta ao funcionário, carteiras por navio e indicadores.
   Os dados ficam no SMS – Gestão de Cursos e são abertos só com o login do Portal do SMS (sso-gestao.js). */
(function () {
  "use strict";
  const SB = SSO_GESTAO.cliente(); // sessão só na memória
  const $id = (i) => document.getElementById(i);
  const esc = SMS.esc;   // única cópia em comum.js (não duplicar aqui)
  const ST = {
    novo: "Nova", em_atendimento: "Em atendimento", aguardando_funcionario: "Aguardando funcionário",
    aguardando_lideranca: "Aguardando liderança", agendado: "Agendado", resolvido: "Resolvida", cancelado: "Cancelada",
  };
  const FECHADO = (s) => s === "resolvido" || s === "cancelado";
  const EV = {
    entrou_chat: "Entrou no chat", atendimento_aberto: "Conversa aberta", assumido: "Conversa assumida", sms_respondeu: "SMS respondeu",
    funcionario_escolher: "Pediu para agendar", funcionario_ja_fiz: "Disse que já fez o curso", funcionario_impedimento: "Informou impedimento",
    funcionario_desde: "Informou desde quando", funcionario_falar_sms: "Pediu para falar com o SMS", funcionario_texto: "Escreveu uma mensagem",
  };
  const dataBR = (iso) => { if (!iso) return ""; const [a, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${a}`; };
  const quando = (ts) => { if (!ts) return ""; const d = new Date(ts); const hoje = new Date();
    const h = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    return d.toDateString() === hoje.toDateString() ? h : d.toLocaleDateString("pt-BR") + " " + h; };
  const dur = (ms) => { if (ms == null || !isFinite(ms)) return "–"; const m = Math.round(ms / 60000);
    if (m < 60) return m + " min"; const h = Math.floor(m / 60); if (h < 48) return h + " h " + String(m % 60).padStart(2, "0"); return Math.round(h / 24) + " dias"; };

  let FILA = [], CART = { unidades: [], eu: "" }, ATUAL = null, CONV = null, VER = "minha", ABA = "fila", timer = null;
  try { VER = sessionStorage.getItem("at:ver") || "minha"; } catch (e) { /* sem armazenamento */ }

  // ---------- sessão do SMS – Gestão
  async function temSessao() { try { const { data } = await SB.auth.getSession(); return !!(data && data.session); } catch (e) { return false; } }
  function semAcesso(msg) { $id("login-sms").hidden = false; $id("ls-msg").textContent = msg; }
  async function rpc(fn, args, repetindo) {
    const { data, error } = await SB.rpc(fn, args || {});
    if (!error) return data;
    if (!repetindo && /jwt|token|401|sess/i.test(error.message || "")) { const r = await SSO_GESTAO.entrar(SB); if (r.ok) return rpc(fn, args, true); }
    throw new Error(error.message === "sem_permissao" ? "Seu usuário não tem acesso ao SMS – Gestão." : error.message);
  }

  // ---------- carteira: de quem é cada conversa
  const cartDe = (uid) => CART.unidades.find((u) => u.id === uid) || {};
  const soEnfermaria = () => { try { const e = SMS.eu && SMS.eu(); if (!e || e.admin) return false; const p = e.permissoes || [];
    return p.includes("atendimento.aso") && !p.includes("atendimento.ver"); } catch (x) { return false; } };
  const ehMinha = (a) => {
    const eu = (CART.eu || "").toLowerCase();
    if (soEnfermaria()) return a.fila === "enfermaria" && (!a.operador || a.operador.toLowerCase() === eu); // Enfermaria: a fila dela
    if (!eu) return false;
    if (a.operador) return a.operador.toLowerCase() === eu;
    const c = cartDe(a.unidade_id);
    return (c.responsavel || "").toLowerCase() === eu; // só o responsável (sem substituto, 22/12)
  };

  // ---------- lista
  function desenharLista() {
    const q = $id("f-q").value.trim().toLowerCase();
    let l = FILA.filter((a) => VER === "resolvidos" ? FECHADO(a.status) : !FECHADO(a.status));
    if (VER === "minha") l = l.filter(ehMinha);
    if (q) l = l.filter((a) => [a.nome, a.unidade, a.assunto, a.operador].join(" ").toLowerCase().includes(q));
    document.querySelectorAll("#f-ver .at-chip").forEach((b) => {
      const sel = b.dataset.ver === VER;
      b.classList.toggle("ativo", sel);
      b.setAttribute("aria-pressed", String(sel));   // o leitor de tela precisa do estado, não só da cor
    });
    const abertos = FILA.filter((a) => !FECHADO(a.status));
    $id("n-abertos").textContent = abertos.length ? String(abertos.length) : "";
    if (!l.length) {
      $id("lista").innerHTML = `<div class="vazio">${VER === "minha" ? "Nenhuma conversa aberta na sua carteira." : VER === "resolvidos" ? "Nenhuma conversa resolvida nos últimos 30 dias." : "Nenhuma conversa aberta."}</div>`;
      return;
    }
    $id("lista").innerHTML = l.map((a) => {
      const u = a.ultima || {};
      const espera = !FECHADO(a.status) && u.autor === "func";
      return `<button type="button" class="at-item${a.id === ATUAL ? " sel" : ""}${espera ? " espera" : ""}" data-id="${a.id}">
        <span class="at-item-l1"><b>${esc(a.nome || "Funcionário " + a.codigo)}</b><span class="at-hora">${esc(quando(a.atualizado_em))}</span></span>
        <span class="at-item-l2">${a.fila === "enfermaria" ? '<span class="at-pill enf">Enfermaria</span> ' : ""}${esc(a.unidade || "sem unidade")} · <span class="at-st st-${a.status}">${esc(ST[a.status] || a.status)}</span>${a.operador ? " · " + esc(a.operador) : ""}</span>
        <span class="at-item-l3">${u.texto && !/^Sua mensagem foi para o SMS/i.test(u.texto) ? (u.autor === "sms" ? "SMS: " : u.autor === "robo" ? "Assistente: " : "") + esc(u.texto) : esc(a.assunto || "Mensagem para o SMS")}</span>
      </button>`;
    }).join("");
  }

  // ---------- conversa
  function desenharConversa() {
    if (!CONV) { $id("conv").hidden = true; $id("conv-vazia").hidden = false; return; }
    $id("conv").hidden = false; $id("conv-vazia").hidden = true;
    const a = CONV.atendimento, s = CONV.situacao || {};
    $id("c-nome").textContent = a.nome || "Funcionário " + a.codigo;
    $id("c-info").textContent = [CONV.unidade, s.funcao, s.situacao ? "situação: " + s.situacao : "", s.rt ? "RT " + s.rt : "", "código " + a.codigo].filter(Boolean).join(" · ");
    const st = $id("c-status"); st.textContent = ST[a.status] || a.status; st.className = "at-status st-" + a.status;
    const eu = (CART.eu || "").toLowerCase();
    $id("bt-assumir").hidden = !!a.operador && a.operador.toLowerCase() === eu;
    $id("bt-assumir").textContent = a.operador ? "Assumir (está com " + a.operador + ")" : "Assumir";
    const cursos = CONV.cursos || [], ag = CONV.agendados || [];
    $id("c-resumo").innerHTML = `
      <div><h3>Cursos para fazer</h3>${cursos.length ? `<ul>${cursos.map((c) => `<li>${esc(c.curso || c.nome)} <span class="at-pill ${c.situacao === "vencido" ? "vencido" : ""}">${c.situacao === "vencido" ? "agende já" : "até " + esc(dataBR(c.agendar_ate || c.vence))}</span></li>`).join("")}</ul>` : '<p class="dica">Nada pendente.</p>'}</div>
      <div><h3>Agendados</h3>${ag.length ? `<ul>${ag.map((c) => `<li>${esc(c.curso || c.nome)}${c.data ? " · " + esc(dataBR(c.data)) : ""}${c.onde ? " · " + esc(c.onde) : ""}${c.situacao ? " · " + esc(c.situacao) : ""}</li>`).join("")}</ul>` : '<p class="dica">Nenhum agendamento.</p>'}</div>`;
    const ev = (CONV.eventos || []).filter((e) => e.tipo !== "sms_respondeu").map((e) => ({ ev: true, em: e.em, texto: EV[e.tipo] || String(e.tipo).replace(/^funcionario_/, "").replace(/_/g, " ") }));
    const ms = (CONV.mensagens || []).filter((m) => !(m.autor === "robo" && /^Sua mensagem foi para o SMS/i.test(m.texto || ""))).map((m) => ({ ...m, em: m.em }));
    const tudo = [...ms, ...ev].sort((x, y) => new Date(x.em) - new Date(y.em));
    const box = $id("c-msgs"); const noFim = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = tudo.map((m) => m.ev
      ? `<div class="at-ev">${esc(m.texto)} · ${esc(quando(m.em))}</div>`
      : `<div class="at-msg ${m.autor}"><span class="at-quem">${m.autor === "func" ? esc((a.nome || "").split(" ")[0] || "Funcionário") : m.autor === "robo" ? "Assistente" : esc(m.nome || "SMS")}</span>${esc(m.texto).replace(/\n/g, "<br>")}<span class="at-hora">${esc(quando(m.em))}</span></div>`).join("") || '<div class="vazio">Sem mensagens.</div>';
    if (noFim || box.dataset.id !== String(a.id)) box.scrollTop = box.scrollHeight;
    box.dataset.id = String(a.id);
  }
  async function abrirConversa(id) {
    ATUAL = id; desenharLista();
    try { CONV = await rpc("chat_op_conversa", { p_id: id }); desenharConversa(); }
    catch (e) { SMS.avisar("Não consegui abrir a conversa: " + e.message, "erro"); }
  }

  // ---------- carteiras (só administrador do portal, 22/12)
  let OPERADORES = null;
  const souAdmin = () => { try { const e = SMS.eu && SMS.eu(); return !!(e && e.admin); } catch (x) { return false; } };
  async function carregarOperadores() {
    if (OPERADORES) return OPERADORES;
    try { const { data, error } = await SMS.sb.rpc("atendimento_operadores"); if (error) throw error; OPERADORES = (data || []).map((o) => o.nome).filter(Boolean); }
    catch (e) { OPERADORES = []; SMS.avisar("Não consegui ler os usuários do atendimento: " + (e.message || e), "erro"); }
    return OPERADORES;
  }
  async function desenharCarteiras() {
    if (!souAdmin()) return;
    const q = $id("cart-q").value.trim().toLowerCase();
    const ops = await carregarOperadores();
    const l = CART.unidades.filter((u) => !q || [u.nome, u.cliente].join(" ").toLowerCase().includes(q));
    const opcoes = (atual) => ['<option value="">ninguém</option>', ...[...new Set([...ops, atual].filter(Boolean))].sort((x, y) => x.localeCompare(y))
      .map((n) => `<option value="${esc(n)}"${n === atual ? " selected" : ""}>${esc(n)}${n === atual && !ops.includes(n) ? " (sem acesso ao atendimento)" : ""}</option>`)].join("");
    $id("cart-corpo").innerHTML = l.map((u) => `<tr>
        <td><b>${esc(u.nome)}</b></td><td>${esc(u.cliente || "")}</td>
        <td><select class="at-op" data-u="${esc(u.id)}" data-papel="responsavel" aria-label="Responsável por ${esc(u.nome)}">${opcoes(u.responsavel || "")}</select></td>
        <td class="num">${u.abertos || 0}</td></tr>`).join("") || '<tr><td colspan="4"><div class="vazio">Nenhum navio encontrado.</div></td></tr>';
  }
  async function desenharRespCursos() {
    if (!souAdmin()) return;
    const ops = await carregarOperadores();
    let L; try { L = await rpc("chat_op_resp_cursos"); } catch (e) { $id("rt-corpo").innerHTML = `<tr><td colspan="3"><div class="vazio">${esc(e.message)}</div></td></tr>`; return; }
    const opcoes = (atual) => ['<option value="">ninguém (vale o do navio)</option>', ...[...new Set([...ops, atual].filter(Boolean))].sort((x, y) => x.localeCompare(y))
      .map((n) => `<option value="${esc(n)}"${n === atual ? " selected" : ""}>${esc(n)}</option>`)].join("");
    $id("rt-corpo").innerHTML = (L || []).map((c) => `<tr><td><b>${esc(c.nome)}</b></td><td>${esc(c.setor || "")}</td>
        <td>${c.enfermaria ? '<span class="at-pill enf">Enfermaria</span> <span class="dica">quem tem "Enfermaria (só ASO)"</span>'
          : `<select class="at-rt" data-c="${esc(c.id)}" aria-label="Responsável por ${esc(c.nome)}">${opcoes(c.responsavel || "")}</select>`}</td></tr>`).join("")
      || '<tr><td colspan="3"><div class="vazio">Nenhum treinamento na Matriz.</div></td></tr>';
  }
  async function gravarRespCurso(sel) {
    const v = sel.value.trim();
    try { await rpc("chat_op_resp_curso_gravar", { p_curso: sel.dataset.c, p_operador: v }); SMS.avisar(v ? `Responsável gravado: ${v}.` : "Treinamento sem responsável (vale o do navio).", "ok"); }
    catch (e) { SMS.avisar("Não consegui gravar: " + e.message, "erro"); desenharRespCursos(); }
  }
  async function gravarCarteira(inp) {
    const v = inp.value.trim();
    try {
      CART = await rpc("chat_op_carteira_gravar", { p_unidade: inp.dataset.u, p_papel: "responsavel", p_operador: v });
      SMS.avisar(v ? `Responsável gravado: ${v}.` : "Navio sem responsável.", "ok");
      desenharCarteiras(); desenharLista();
    } catch (e) { SMS.avisar("Não consegui gravar: " + e.message, "erro"); }
  }

  // ---------- indicador: cursos cobrados x atendidos (22/12)
  async function carregarIndCursos() {
    let D; try { D = await rpc("chat_op_ind_cursos", { p_dias: +$id("ic-dias").value }); }
    catch (e) { $id("ic-graf").innerHTML = `<div class="vazio">Não consegui carregar: ${esc(e.message)}</div>`; return; }
    const t = D.total || {}, at = (t.regularizado || 0) + (t.agendado || 0), pc = (n) => t.cobrados ? Math.round(100 * n / t.cobrados) + "%" : "–";
    $id("ic-kpis").innerHTML = [["Cursos cobrados", t.cobrados || 0, `${t.pessoas || 0} pessoas`], ["Vencidos no aviso", t.vencidos || 0, pc(t.vencidos || 0)],
      ["A vencer no aviso", t.a_vencer || 0, pc(t.a_vencer || 0)], ["Atendidos", at, pc(at)], ["Regularizados", t.regularizado || 0, pc(t.regularizado || 0)], ["Pendentes", t.pendente || 0, pc(t.pendente || 0)]]
      .map(([n, v, s]) => `<div><small>${esc(n)}</small><b>${v}</b><span>${esc(s)}</span></div>`).join("");
    const cs = D.cursos || [], max = Math.max(1, ...cs.map((c) => c.cobrados));
    $id("ic-graf").innerHTML = cs.length ? cs.map((c) => {
      const w = (n) => (100 * n / max).toFixed(2) + "%";
      return `<div class="at-ic-lin"><div class="at-ic-nome" title="${esc(c.curso)}">${esc(c.curso)}<small>${c.vencidos} vencido${c.vencidos === 1 ? "" : "s"} · ${c.a_vencer} a vencer</small></div>
        <div class="at-ic-barra"><i class="r" style="width:${w(c.regularizado)}" title="Regularizado: ${c.regularizado}"></i><i class="a" style="width:${w(c.agendado)}" title="Agendado: ${c.agendado}"></i><i class="p" style="width:${w(c.pendente)}" title="Pendente: ${c.pendente}"></i></div>
        <div class="at-ic-num"><b>${c.regularizado + c.agendado}</b>/${c.cobrados}</div></div>`; }).join("")
      : '<div class="vazio">Nenhum aviso enviado nesse período.</div>';
  }

  // ---------- indicadores
  function desenharIndicadores() {
    const abertos = FILA.filter((a) => !FECHADO(a.status));
    const semResp = abertos.filter((a) => a.ultima && a.ultima.autor === "func");
    const res = FILA.filter((a) => a.status === "resolvido");
    const conta = (s) => abertos.filter((a) => a.status === s).length;
    const k = [
      ["Em aberto", abertos.length], ["Esperando resposta do SMS", semResp.length], ["Novas (sem dono)", conta("novo")],
      ["Aguardando funcionário", conta("aguardando_funcionario")], ["Aguardando liderança", conta("aguardando_lideranca")], ["Resolvidas em 30 dias", res.length],
    ];
    $id("kpis").innerHTML = k.map(([t, n]) => `<div class="cartao at-kpi"><span>${esc(t)}</span><b>${n}</b></div>`).join("");
    const por = new Map();
    for (const a of FILA) {
      const op = a.operador || "(sem dono)"; if (!por.has(op)) por.set(op, { ab: 0, at: 0, res: 0, pr: [], tr: [] });
      const p = por.get(op); p.at++;
      if (!FECHADO(a.status)) p.ab++;
      if (a.status === "resolvido") { p.res++; if (a.fechado_em) p.tr.push(new Date(a.fechado_em) - new Date(a.aberto_em)); }
      if (a.primeira_resposta_em) p.pr.push(new Date(a.primeira_resposta_em) - new Date(a.aberto_em));
    }
    const media = (l) => l.length ? l.reduce((s, x) => s + x, 0) / l.length : null;
    $id("ind-corpo").innerHTML = [...por].sort((x, y) => y[1].at - x[1].at).map(([op, p]) => `<tr><td><b>${esc(op)}</b></td>
      <td class="num">${p.ab}</td><td class="num">${p.at}</td><td class="num">${p.res}</td><td class="num">${dur(media(p.pr))}</td><td class="num">${dur(media(p.tr))}</td></tr>`).join("")
      || '<tr><td colspan="6"><div class="vazio">Ainda não há conversas.</div></td></tr>';
  }

  // ---------- carregar e atualizar
  async function carregar() {
    const [f, c] = await Promise.all([rpc("chat_op_fila"), rpc("chat_op_carteiras")]);
    FILA = f || []; CART = c || { unidades: [], eu: "" };
    verNovas();
  }
  async function atualizar() {
    try {
      await carregar(); desenharLista();
      if (ABA === "carteiras" && !document.activeElement.classList.contains("at-op")) desenharCarteiras();
      if (ABA === "indicadores") desenharIndicadores();
      if (ATUAL) { CONV = await rpc("chat_op_conversa", { p_id: ATUAL }); desenharConversa(); }
    } catch (e) { /* tenta de novo no próximo ciclo */ }
  }
  async function abrir(repetindo) {
    $id("login-sms").hidden = true;
    if (repetindo === true || !(await temSessao())) { const r = await SSO_GESTAO.entrar(SB); if (!r.ok) return semAcesso(r.erro); }
    try { await carregar(); }
    catch (e) { if (repetindo !== true) return abrir(true); return semAcesso("Não consegui ler as conversas: " + e.message); }
    desenharLista(); desenharCarteiras();
    clearInterval(timer); timer = setInterval(atualizar, 15000);
  }
  function trocarAba(a) {
    if (a === "carteiras" && !souAdmin()) a = "fila";
    if (soEnfermaria() && a !== "fila") a = "fila";
    ABA = a;
    document.querySelectorAll(".at-aba").forEach((b) => {
      const sel = b.dataset.aba === a;
      b.classList.toggle("ativa", sel);
      b.setAttribute("aria-selected", String(sel));
      b.tabIndex = sel ? 0 : -1;   // só a aba atual fica no Tab; entre elas se anda com as setas
    });
    $id("aba-fila").hidden = a !== "fila"; $id("aba-carteiras").hidden = a !== "carteiras"; $id("aba-indicadores").hidden = a !== "indicadores"; $id("aba-avisos").hidden = a !== "avisos"; $id("aba-leitura").hidden = a !== "leitura";
    if (a === "avisos") carregarAvisos();
    if (a === "leitura") carregarLeitura();
    if (a === "carteiras") { desenharCarteiras(); desenharRespCursos(); }
    if (a === "indicadores") { desenharIndicadores(); carregarIndCursos(); }
  }

  // ---------- modal: mudar a situação
  const SIT = [
    ["em_atendimento", "Em atendimento", "Continua com você. O funcionário não recebe aviso."],
    ["aguardando_funcionario", "Aguardando funcionário", "Esperando o funcionário responder."],
    ["aguardando_lideranca", "Aguardando liderança", "O funcionário recebe: o SMS aguarda retorno da liderança."],
    ["agendado", "Agendado", "O funcionário recebe: confira em Meus agendamentos."],
    ["resolvido", "Resolvida", "Fecha a conversa. O funcionário recebe: o SMS concluiu este atendimento."],
    ["cancelado", "Cancelada", "Fecha a conversa. O funcionário recebe: atendimento encerrado."],
  ];
  let SIT_ESC = null, FOCO_ANTES = null;
  function abrirModal() {
    if (!CONV) return;
    const a = CONV.atendimento; SIT_ESC = null; $id("ms-ok").disabled = true; $id("ms-nota").textContent = "";
    $id("ms-quem").textContent = (a.nome || "Funcionário") + " · agora: " + (ST[a.status] || a.status);
    $id("ms-opcoes").innerHTML = SIT.map(([k, t]) => `<button type="button" class="at-sit st-${k}${k === a.status ? " atual" : ""}" data-k="${k}" aria-pressed="false"${k === a.status ? " disabled" : ""}>${esc(t)}</button>`).join("");
    FOCO_ANTES = document.activeElement;   // para devolver o foco a quem abriu a janela
    $id("modal-sit").hidden = false; setTimeout(() => { const b = $id("ms-opcoes").querySelector("button:not([disabled])"); if (b) b.focus(); }, 30);
  }
  // o que dá para focar dentro da janela, na ordem da tela
  function focaveisModal() {
    return [...$id("modal-sit").querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((x) => x.getClientRects().length);   // getClientRects funciona com position:fixed, offsetParent não
  }
  const fecharModal = () => {
    $id("modal-sit").hidden = true;
    // sem isto o foco cai no <body> e quem usa teclado perde o lugar (WCAG 2.4.3)
    if (FOCO_ANTES && document.contains(FOCO_ANTES)) FOCO_ANTES.focus();
    FOCO_ANTES = null;
  };
  async function confirmarModal() {
    if (!SIT_ESC) return; const bt = $id("ms-ok"); bt.disabled = true;
    try {
      CONV = await rpc("chat_op_responder", { p_id: ATUAL, p_texto: "", p_status: SIT_ESC });
      fecharModal(); SMS.avisar("Situação: " + (ST[SIT_ESC] || SIT_ESC) + ".", "ok");
      await carregar(); desenharLista(); desenharConversa();
    } catch (e) { SMS.avisar("Não consegui mudar: " + e.message, "erro"); bt.disabled = false; }
  }

  // ---------- aviso de mensagem nova do funcionário
  const VISTO = new Map(); let primeiraCarga = true, naoLidas = 0; const TITULO = document.title;
  function bip() {
    try { const c = new (window.AudioContext || window.webkitAudioContext)(); const o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.45); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.5); } catch (e) { /* sem som */ }
  }
  function marcarTitulo() { document.title = naoLidas ? `(${naoLidas}) ${TITULO}` : TITULO; }
  function verNovas() {
    const novas = [];
    for (const a of FILA) {
      const u = a.ultima || {}; const chave = u.em || a.atualizado_em;
      const antes = VISTO.get(a.id); VISTO.set(a.id, chave);
      if (!primeiraCarga && u.autor === "func" && chave !== antes) novas.push(a);
    }
    primeiraCarga = false;
    if (!novas.length) return;
    const minhas = novas.filter(ehMinha); const alvo = minhas.length ? minhas : novas;
    naoLidas += novas.length; marcarTitulo(); bip();
    const a = alvo[0]; const txt = alvo.length > 1 ? `${alvo.length} mensagens novas no chat` : `${(a.nome || "Funcionário").split(" ")[0]}: ${(a.ultima && a.ultima.texto) || ""}`;
    mostrarAviso(txt, a.id);
    try { if ("Notification" in window && Notification.permission === "granted" && document.hidden) { const n = new Notification("Chat do SMS", { body: txt, icon: "assets/img/fc.ico", tag: "chat-sms" }); n.onclick = () => { window.focus(); abrirConversa(a.id); n.close(); }; } } catch (e) { /* ok */ }
  }
  function mostrarAviso(txt, id) {
    let b = $id("at-aviso");
    if (!b) { b = document.createElement("button"); b.id = "at-aviso"; b.type = "button"; b.className = "at-aviso"; document.body.appendChild(b);
      b.addEventListener("click", () => { b.hidden = true; if (b.dataset.id) { trocarAba("fila"); abrirConversa(+b.dataset.id); } }); }
    b.innerHTML = `<b>Nova mensagem</b><span>${esc(txt)}</span><small>Clique para abrir</small>`; b.dataset.id = id || ""; b.hidden = false;
    clearTimeout(b._t); b._t = setTimeout(() => { b.hidden = true; }, 15000);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { naoLidas = 0; marcarTitulo(); } });

  // ---------- avisos: prévia de quem receberia (nada é enviado daqui)
  let AV = null;
  function textoAviso(p) {
    const nome = String(p.nome || "").split(" ")[0]; const n = (p.cursos || []).length;
    const linhas = (p.cursos || []).map((c) => "• " + c.curso + (c.situacao === "vencido" ? " – agende já" : " – agendar até " + dataBR(c.agendar_ate || c.vence)));
    return `Olá, ${nome.charAt(0) + nome.slice(1).toLowerCase()}! Aqui é o SMS da Fratelli Cosulich.\n\nVocê tem ${n} ${n > 1 ? "cursos" : "curso"} para renovar:\n${linhas.join("\n")}\n\nPara agendar, entre no Chat do SMS pelo QR code da imagem ou pelo endereço chat.fratellicosulich.tech (entre com o seu CPF e a data de nascimento).\n\nSe já fez o curso ou tem algum impedimento, avise pelo chat.`;
  }
  async function carregarAvisos() {
    $id("av-resumo").textContent = "Carregando…";
    try { AV = await rpc("chat_op_aviso_previa"); } catch (e) { $id("av-resumo").textContent = "Não consegui carregar a prévia: " + e.message; return; }
    const navios = [...new Map(AV.lista.map((p) => [p.unidade_id || "", p.unidade || "sem navio"])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const sel = $id("av-navio"), atual = sel.value;
    sel.innerHTML = '<option value="">Todos os navios</option>' + navios.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join(""); sel.value = atual;
    desenharAvisos();
  }
  function desenharAvisos() {
    if (!AV) return;
    const cfg = AV.config || {}, q = $id("av-q").value.trim().toLowerCase(), nav = $id("av-navio").value;
    const l = AV.lista.filter((p) => (!nav || (p.unidade_id || "") === nav) && (!q || [p.nome, p.unidade, p.cliente, ...(p.cursos || []).map((c) => c.curso)].join(" ").toLowerCase().includes(q)));
    const tot = AV.lista.reduce((s, p) => s + (p.cursos || []).length, 0);
    $id("av-resumo").innerHTML = `<b>${cfg.modo === "envio" ? "Envio LIGADO" : "Modo preparo: nada é enviado."}</b> Funções do piloto: <b>${esc((cfg.funcoes || []).join(", ") || "todas")}</b>. `
      + `Hoje receberiam <b>${AV.lista.length}</b> pessoas, <b>${tot}</b> cursos. A lista segue a Matriz: o que você mudar lá (função, cliente, navio) muda aqui na próxima vez que o SMS – Gestão recalcular. Clique numa linha para ver a mensagem.`;
    $id("av-corpo").innerHTML = l.map((p) => `<tr class="at-av-lin" data-cod="${p.codigo}">
        <td><b>${esc(p.unidade || "sem navio")}</b><br><span class="dica">${esc(p.cliente || "")}</span></td>
        <td>${esc(p.nome)}${p.usa_chat ? ' <span class="at-pill">usa o chat</span>' : ""}</td>
        <td>${p.situacao === "E" ? "Embarcado" : p.situacao === "D" ? "Desembarcado" : esc(p.situacao || "")}</td>
        <td>${(p.cursos || []).map((c) => `<span class="at-pill ${c.situacao === "vencido" ? "vencido" : ""}">${esc(c.curso)}${c.situacao === "vencido" ? "" : " · até " + esc(dataBR(c.agendar_ate || c.vence))}</span>`).join(" ")}</td>
        <td>${p.ultimo_aviso ? esc(quando(p.ultimo_aviso)) : "–"}</td></tr>`).join("") || '<tr><td colspan="5"><div class="vazio">Ninguém para avisar com esse filtro.</div></td></tr>';
  }
  function mostrarTexto(cod) {
    const p = AV && AV.lista.find((x) => String(x.codigo) === String(cod)); if (!p) return;
    $id("av-msg").hidden = false; $id("av-msg-titulo").textContent = "Mensagem para " + p.nome; $id("av-msg-texto").textContent = textoAviso(p);
    $id("av-msg").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // ---------- leitura e registros
  let LE = [];
  const hora = (ts) => ts ? new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  const leituraDe = (p) => p.lido_em ? `<span class="at-pill ok">Lida</span><br><span class="dica">${esc(hora(p.lido_em))}</span>`
    : p.avisos ? `<span class="at-pill vencido">${esc(p.vlp_status || "Não lida")}</span>` : '<span class="dica">sem aviso</span>';
  async function carregarLeitura() {
    $id("le-resumo").textContent = "Carregando…";
    try { LE = await rpc("chat_op_leitura", { p_dias: +$id("le-dias").value }) || []; }
    catch (e) { $id("le-resumo").textContent = "Não consegui carregar: " + e.message; return; }
    desenharLeitura();
  }
  function desenharLeitura() {
    const q = $id("le-q").value.trim().toLowerCase(), f = $id("le-filtro").value;
    const passa = (p) => !f || (f === "nao_leu" && p.avisos && !p.lido_em) || (f === "leu_sem_chat" && p.lido_em && !p.entradas)
      || (f === "chat" && p.entradas) || (f === "respondeu" && p.respostas);
    const l = LE.filter((p) => passa(p) && (!q || [p.nome, p.funcao, p.unidade].join(" ").toLowerCase().includes(q)));
    const av = LE.filter((p) => p.avisos), lidos = av.filter((p) => p.lido_em), chat = LE.filter((p) => p.entradas);
    $id("le-resumo").innerHTML = `<b>${av.length}</b> receberam aviso, <b>${lidos.length}</b> leram no app, <b>${chat.length}</b> entraram no chat. `
      + "Clique num funcionário para ver a ficha com tudo o que ele recebeu, leu e respondeu, em ordem de data e hora.";
    $id("le-corpo").innerHTML = l.map((p) => `<tr class="at-av-lin" data-cod="${p.codigo}">
        <td><b>${esc(p.nome || "")}</b>${p.teste ? ' <span class="at-pill">teste</span>' : ""}<br><span class="dica">${esc([p.funcao, p.unidade].filter(Boolean).join(" · "))}</span></td>
        <td>${p.ultimo_aviso ? esc(hora(p.ultimo_aviso)) + (p.avisos > 1 ? `<br><span class="dica">${p.avisos} avisos</span>` : "") : "–"}</td>
        <td>${leituraDe(p)}</td>
        <td>${p.entradas ? `${p.entradas}×<br><span class="dica">última ${esc(hora(p.entrou_ultima))}</span>` : '<span class="dica">não entrou</span>'}</td>
        <td>${p.respostas ? p.respostas + (p.ultima_resposta ? `<br><span class="dica">${esc(String(p.ultima_resposta.texto || "").slice(0, 60))}</span>` : "") : "–"}</td>
        <td>${p.atendimento ? esc(ST[p.atendimento.status] || p.atendimento.status) : "–"}</td></tr>`).join("")
      || '<tr><td colspan="6"><div class="vazio">Ninguém com esse filtro.</div></td></tr>';
  }
  const AUTOR = { func: "Funcionário", robo: "Assistente", sms: "SMS" };
  let FICHA_NOME = "";
  const nomeBonito = (n) => String(n || "").toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\s(D[aeo]s?|E)\s/g, (m) => m.toLowerCase());
  function itemTempo(i) {
    const d = i.detalhe || {}; let tit = "", txt = "";
    if (i.tipo === "aviso_enviado") { tit = "Aviso enviado pelo app do VLP"; txt = (i.texto ? "“" + i.texto + "”. " : "") + "Cursos: " + (d.cursos || []).map((c) => c.curso + (c.situacao === "vencido" ? " (vencido)" : "")).join(", "); }
    else if (i.tipo === "aviso_lido") { tit = "Leu o aviso no app do VLP"; txt = "Status Lida registrado pelo VLP."; }
    else if (i.tipo === "entrou_chat") { tit = "Entrou no chat"; txt = "Identidade conferida no VLP (CPF e data de nascimento)."; }
    else if (i.tipo === "atendimento_aberto") { tit = "Conversa aberta com o SMS"; txt = d.assunto || ""; }
    else if (i.tipo === "sms_respondeu") { tit = "SMS mudou a situação"; txt = (d.status ? (ST[d.status] || d.status) : "") + (d.operador ? " · por " + d.operador : ""); }
    else { tit = (i.autor === "func" ? (FICHA_NOME || "Funcionário") : (AUTOR[i.autor] || i.autor) + (i.autor === "sms" && d.nome ? " (" + d.nome + ")" : "")) + " escreveu"; txt = i.texto || ""; }
    return `<li class="at-t-${esc(i.autor)}"><time>${esc(hora(i.em))}</time><div><b>${esc(tit)}</b>${txt ? `<p>${esc(txt)}</p>` : ""}</div></li>`;
  }
  async function abrirFicha(cod) {
    let F; try { F = await rpc("chat_op_ficha", { p_codigo: +cod }); } catch (e) { return SMS.avisar("Não consegui abrir a ficha: " + e.message, "erro"); }
    const s = F.situacao || {}; FICHA_NOME = nomeBonito(F.nome);
    $id("fi-nome").textContent = F.nome + (F.teste ? " (teste)" : "");
    $id("fi-dados").textContent = ["Código VLP " + F.codigo, s.funcao, s.unidade, s.situacao === "E" ? "Embarcado" : s.situacao === "D" ? "Desembarcado" : ""].filter(Boolean).join(" · ");
    const av = F.avisos || [], lin = F.linha || [];
    const lidos = av.filter((a) => a.lido_em), entradas = lin.filter((i) => i.tipo === "entrou_chat"), resp = lin.filter((i) => i.tipo === "mensagem" && i.autor === "func");
    $id("fi-resumo").innerHTML = [["Avisos enviados", av.filter((a) => a.enviado_em).length], ["Lidos no app", lidos.length], ["Entradas no chat", entradas.length], ["Respostas", resp.length]]
      .map(([t, n]) => `<div><span>${n}</span><small>${t}</small></div>`).join("");
    $id("fi-avisos").innerHTML = av.length ? `<table class="at-tab"><thead><tr><th>Enviado</th><th>Cursos cobrados</th><th>Leitura (VLP)</th></tr></thead><tbody>${av.map((a) => `<tr>
        <td>${a.enviado_em ? esc(hora(a.enviado_em)) : esc(a.status)}${a.vlp_titulo ? `<br><span class="dica">${esc(a.vlp_titulo)}</span>` : ""}</td>
        <td>${(a.cursos || []).map((c) => `<span class="at-pill ${c.situacao === "vencido" ? "vencido" : ""}">${esc(c.curso)}</span>`).join(" ")}</td>
        <td>${a.lido_em ? "Lida em " + esc(hora(a.lido_em)) : esc(a.vlp_status || "Não lida")}${a.vlp_conferido_em ? `<br><span class="dica">conferido no VLP em ${esc(hora(a.vlp_conferido_em))}</span>` : ""}</td></tr>`).join("")}</tbody></table>`
      : '<p class="dica">Nenhum aviso enviado pelo robô.</p>';
    const MOSTRA = 4, esconde = Math.max(0, lin.length - MOSTRA);
    $id("fi-linha").innerHTML = lin.map((i, k) => itemTempo(i).replace("<li ", k < esconde ? '<li data-velho="1" hidden ' : "<li ")).join("") || '<li><div class="dica">Nada registrado.</div></li>';
    const bt = $id("fi-mais"); bt.hidden = !esconde; bt.textContent = `Ver histórico completo (${lin.length} registros)`; bt.dataset.aberto = "";
    $id("fi-rod").textContent = `Registro gerado em ${hora(F.gerado_em)} por ${F.gerado_por || "SMS"} a partir do Chat do SMS e do VLP (Gerenciar mensagem do APP). Horários de Brasília.`;
    $id("ficha").hidden = false; $id("ficha").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function iniciar() {
    if (!(await SMS.iniciarPagina("atendimento"))) return;
    $id("abas").addEventListener("click", (e) => { const b = e.target.closest("[data-aba]"); if (b) trocarAba(b.dataset.aba); });
    // setas andam entre as abas, como manda o padrão ARIA de tablist
    $id("abas").addEventListener("keydown", (e) => {
      if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
      const abas = [...document.querySelectorAll(".at-aba")].filter((b) => !b.hidden);
      const i = abas.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const alvo = e.key === "Home" ? abas[0]
        : e.key === "End" ? abas[abas.length - 1]
        : abas[(i + (e.key === "ArrowRight" ? 1 : abas.length - 1)) % abas.length];
      trocarAba(alvo.dataset.aba); alvo.focus();
    });
    $id("f-ver").addEventListener("click", (e) => { const b = e.target.closest("[data-ver]"); if (!b) return; VER = b.dataset.ver; try { sessionStorage.setItem("at:ver", VER); } catch (x) { /* ok */ } desenharLista(); });
    $id("f-q").addEventListener("input", desenharLista);
    $id("lista").addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) abrirConversa(+b.dataset.id); });
    $id("bt-assumir").addEventListener("click", async () => {
      try { CONV = await rpc("chat_op_assumir", { p_id: ATUAL }); SMS.avisar("Conversa assumida.", "ok"); await carregar(); desenharLista(); desenharConversa(); }
      catch (e) { SMS.avisar("Não consegui assumir: " + e.message, "erro"); }
    });
    $id("f-resp").addEventListener("submit", async (e) => {
      e.preventDefault();
      const t = $id("r-texto").value.trim(), st = null;
      if (!t) return SMS.avisar("Escreva a resposta para o funcionário.", "atencao");
      const bt = $id("bt-enviar"); bt.disabled = true;
      try {
        CONV = await rpc("chat_op_responder", { p_id: ATUAL, p_texto: t, p_status: st });
        $id("r-texto").value = "";
        SMS.avisar(t ? "Resposta enviada. O funcionário vê no chat." : "Situação atualizada.", "ok");
        await carregar(); desenharLista(); desenharConversa();
      } catch (x) { SMS.avisar("Não consegui enviar: " + x.message, "erro"); }
      finally { bt.disabled = false; }
    });
    $id("r-texto").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) $id("f-resp").requestSubmit(); });
    $id("le-q").addEventListener("input", desenharLeitura);
    $id("le-filtro").addEventListener("change", desenharLeitura);
    $id("le-dias").addEventListener("change", carregarLeitura);
    $id("le-corpo").addEventListener("click", (e) => { const r = e.target.closest("[data-cod]"); if (r) abrirFicha(r.dataset.cod); });
    $id("fi-fechar").addEventListener("click", () => { $id("ficha").hidden = true; });
    $id("fi-mais").addEventListener("click", (e) => { const b = e.currentTarget, abrir = !b.dataset.aberto; b.dataset.aberto = abrir ? "1" : "";
      $id("fi-linha").querySelectorAll("[data-velho]").forEach((li) => { li.hidden = !abrir; });
      b.textContent = abrir ? "Mostrar só os últimos registros" : `Ver histórico completo (${$id("fi-linha").children.length} registros)`; });
    $id("ic-dias").addEventListener("change", carregarIndCursos);
    if (souAdmin()) $id("aba-bt-carteiras").hidden = false;
    $id("rt-corpo").addEventListener("change", (e) => { const s = e.target.closest(".at-rt"); if (s) gravarRespCurso(s); });
    if (soEnfermaria()) { // Enfermaria: só as conversas (ASO)
      document.querySelectorAll(".at-aba").forEach((b) => { if (b.dataset.aba !== "fila") b.hidden = true; });
      const sub = document.querySelector(".at-topo-txt span"); if (sub) sub.textContent = "Conversas de ASO (Enfermaria) pelo Chat do SMS";
    }
    $id("fi-imprimir").addEventListener("click", () => { document.body.classList.add("imprimindo-ficha"); $id("fi-linha").querySelectorAll("[data-velho]").forEach((li) => { li.hidden = false; }); window.print(); setTimeout(() => document.body.classList.remove("imprimindo-ficha"), 500); });
    $id("cart-q").addEventListener("input", desenharCarteiras);
    $id("cart-corpo").addEventListener("change", (e) => { const i = e.target.closest(".at-op"); if (i) gravarCarteira(i); });
    $id("ls-tentar").addEventListener("click", () => abrir(true));
    $id("bt-situacao").addEventListener("click", abrirModal);
    $id("av-navio").addEventListener("change", desenharAvisos);
    $id("av-q").addEventListener("input", desenharAvisos);
    $id("av-corpo").addEventListener("click", (e) => { const tr = e.target.closest("[data-cod]"); if (tr) mostrarTexto(tr.dataset.cod); });
    $id("ms-opcoes").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (!b) return;
      SIT_ESC = b.dataset.k;
      $id("ms-opcoes").querySelectorAll("button").forEach((x) => {
        x.classList.toggle("sel", x === b);
        x.setAttribute("aria-pressed", String(x === b));   // a escolha não pode existir só na cor da borda
      });
      $id("ms-nota").textContent = (SIT.find((x) => x[0] === SIT_ESC) || [])[2] || ""; $id("ms-ok").disabled = false; });
    $id("ms-ok").addEventListener("click", confirmarModal);
    $id("ms-cancelar").addEventListener("click", fecharModal);
    $id("modal-sit").addEventListener("click", (e) => { if (e.target.id === "modal-sit") fecharModal(); });
    // prende o Tab dentro da janela: sem isto ele passeia pela página de trás, que continua ativa
    $id("modal-sit").addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const f = focaveisModal();
      if (!f.length) return;
      const pri = f[0], ult = f[f.length - 1];
      if (e.shiftKey && document.activeElement === pri) { e.preventDefault(); ult.focus(); }
      else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); pri.focus(); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$id("modal-sit").hidden) fecharModal(); });
    // notificação do navegador: pede permissão no primeiro clique na página
    document.addEventListener("click", () => { try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch (e) { /* ok */ } }, { once: true });
    abrir();
  }
  iniciar();
})();
