/* Portal do SMS – Robôs do VLP (dados no SMS – Gestão de Cursos, abertos só com o login do Portal do SMS – veja sso-gestao.js) */
(function () {
  "use strict";
  // Portal do SMS – Robôs do VLP: rodar cada robô (ou todos) e acompanhar o percentual. Os robôs só LEEM o VLP.
  const SB = SSO_GESTAO.cliente();   // sessão só na memória, aberta com o login do Portal do SMS
  const $id = (i) => document.getElementById(i);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDH = (iso) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
  const fmtD = (d) => d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—";
  const ROBOS = [
    { n: 1, id: "vlp_cadastro", nome: "Cadastro", txt: "Funcionários ativos com matrícula, nome, função e unidade (os mesmos do relatório Colaboradores), (os desligados ficam guardados só para casar nomes e não aparecem).", quando: "de hora em hora, 06:10–22:10", painel: "base dos outros robôs" },
    { n: 2, id: "vlp_afastamento", nome: "Afastamento", txt: "Relatório Restrição de embarque › Afastamento, de 1 mês atrás a 2 anos à frente. Sem médico e sem CID.", quando: "de hora em hora, 06:13–22:13", painel: "quadro da logística e SMS (tag de afastado)" },
    { n: 3, id: "vlp_ferias", nome: "Férias", txt: "Relatório Restrição de embarque › Férias, de 60 dias atrás a 60 à frente, ordenado por data fim. Só férias em vigor ou futuras.", quando: "de hora em hora, 06:15–22:15", painel: "quadro da logística e SMS (tag de férias)" },
    { n: 4, id: "vlp_restricao", nome: "Restrição", txt: "Cadastro de cada funcionário › Restrição de embarque: confere se ele tem a restrição de cada curso da matriz ativa. Sem a restrição, o SMS mostra \"Novo\".", quando: "3 vezes ao dia: 05:50, 11:50 e 17:50", painel: "SMS (status Novo)" },
    { n: 5, id: "sms", nome: "Documento e emissor", txt: "Cadastro de cada funcionário › Documentos: documento, datas e emissor.", quando: "de hora em hora, 06:40–22:40", painel: "SMS (situação e emissor)" },
    { n: 6, id: "vlp_treinamento", nome: "Treinamento (módulo interno)", txt: "Cadastro de cada funcionário › Treinamento, sem filtro de data: aulas concluídas com presença e quando vencem. Só aulas dos módulos ativos.", quando: "1 vez ao dia: 04:10", painel: "SMS (módulos vencendo)" },
    { n: 7, id: "vlp_agendamento", nome: "Agendamento", txt: "Movimentação › Solicitação de cursos e Solicitação de exames em andamento: quem já está agendado sai das pendências.", quando: "de hora em hora, 06:17–22:17", painel: "SMS (botão Agendados)" },
    { n: 8, id: "vlp_situacao", nome: "Situação (dias desembarcado)", txt: "Cadastro de cada funcionário desembarcado › Sit. Colaborador: só fica quem tem a primeira situação DESEMBARCADO, com a data em que desembarcou e os dias em casa.", quando: "2 vezes ao dia: 05:25 e 12:25", painel: "logística (Dias sem embarcar)" },
  ];
  let EST = new Map(), CONT = {}, timer = null;
  // detalhes de cada robô: fechados por padrão; "Mostrar detalhes" abre todos (a escolha fica guardada neste navegador)
  const ABERTOS = new Set();
  let TODOS_ABERTOS = false;
  try { TODOS_ABERTOS = localStorage.getItem("robos:detalhes") === "1"; } catch (e) { /* sem armazenamento */ }

  const situacao = (e) => {
    if (!e) return { cls: "", txt: "Ainda não rodou", pct: 0 };
    if (!e.fim_em && !e.iniciado_em) return { cls: "atencao", txt: "Na fila", pct: 0, ativo: true };
    if (!e.fim_em) return { cls: "atencao", txt: "Rodando", pct: e.pct || 0, ativo: true };
    return e.ok ? { cls: "ok", txt: "Concluído", pct: 100 } : { cls: "erro", txt: "Falhou", pct: e.pct || 0 };
  };
  async function carregarEstado() {
    const { data, error } = await SB.rpc("vlp_robos_estado");
    if (error) throw error;
    EST = new Map((data || []).map((e) => [e.rotina, e]));
  }
  async function carregarContagens() {
    // só funcionários ativos (desligados ficam guardados, mas não aparecem nem contam)
    const { data: c } = await SB.rpc("vlp_robos_contagens"); if (!c) return;
    CONT = {
      vlp_cadastro: `${c.ativos} funcionários ativos`, vlp_afastamento: `${c.afast_vig} afastados agora · ${c.afast_fut} futuros`, vlp_ferias: `${c.fer_vig} de férias agora · ${c.fer_fut} programadas`,
      vlp_restricao: `${c.rest_lidos} funcionários lidos · ${c.rest} restrições da matriz`, sms: "", vlp_treinamento: `${c.trein} aulas · ${c.trein_vence} vencendo em 30 dias`,
      vlp_agendamento: `${c.ag_curso} cursos · ${c.ag_exame} exames agendados`,
      vlp_situacao: c.desemb == null ? "" : `${c.desemb} desembarcados · ${c.desemb_14} há mais de 14 dias`,
    };
    const bv = document.querySelector('[data-lista="verif"]'); if (bv) bv.textContent = `Nomes para verificar (${c.verificar})`;
  }
  function desenhar() {
    let algumAtivo = false;
    // um robô por linha; a explicação e os detalhes abrem em "Detalhes"
    $id("robos").innerHTML = ROBOS.map((r) => {
      const e = EST.get(r.id), s = situacao(e); if (s.ativo) algumAtivo = true;
      const quando = e ? (e.fim_em ? `terminou ${fmtDH(e.fim_em)}` : e.iniciado_em ? `começou ${fmtDH(e.iniciado_em)}` : `pedido ${fmtDH(e.pedido_em)}`) : "";
      const resumo = s.ativo ? (e && e.progresso) || "" : CONT[r.id] || (e && e.progresso) || "";
      const aberto = TODOS_ABERTOS || ABERTOS.has(r.id);
      const quem = e && e.pedido_por ? (e.pedido_por === "agendada" ? "automático" : e.pedido_por) : "";
      return `<div class="rb-linha ${s.cls}">
        <span class="rb-num">${r.n}</span>
        <div class="rb-nome"><b>${esc(r.nome)}</b><span class="rb-sub" title="${esc(resumo)}">${esc(resumo)}</span></div>
        <div class="rb-prog"><progress max="100" value="${s.pct}" aria-label="Progresso do robô ${r.n}"></progress><b>${s.pct}%</b></div>
        <span class="res-selo ${s.cls || "neutra"}">${s.txt}</span>
        <span class="rb-quando">${esc(quando)}</span>
        <button type="button" class="bt pequeno linha rb-det-bt" data-det="${r.id}" aria-expanded="${aberto}" aria-controls="rb-det-${r.id}">Detalhes <span class="seta" aria-hidden="true">▾</span></button>
        <button type="button" class="bt pequeno ${s.ativo ? "linha" : "primario"}" data-rodar="${r.id}" ${s.ativo ? "disabled" : ""}>${s.ativo ? "Rodando…" : "Rodar agora"}</button>
      </div>
      <div class="rb-det" id="rb-det-${r.id}" ${aberto ? "" : "hidden"}>
        <p>${esc(r.txt)}</p>
        <dl class="rb-dl">
          ${e && e.progresso ? `<dt>Última leitura</dt><dd>${esc(e.progresso)}</dd>` : ""}
          ${CONT[r.id] ? `<dt>Hoje</dt><dd>${esc(CONT[r.id])}</dd>` : ""}
          ${quando ? `<dt>Quando</dt><dd>${esc(quando)}${quem ? " · pedido por " + esc(quem) : ""}</dd>` : ""}
          <dt>Automático</dt><dd>${esc(r.quando)}</dd>
          <dt>Alimenta</dt><dd>${esc(r.painel)}</dd>
        </dl>
      </div>`;
    }).join("");
    const feitos = ROBOS.filter((r) => { const e = EST.get(r.id); return e && e.fim_em; }).length;
    const media = Math.round(ROBOS.reduce((a, r) => a + situacao(EST.get(r.id)).pct, 0) / ROBOS.length);
    $id("rb-geral").innerHTML = `<span>Andamento geral: <b>${media}%</b></span><progress max="100" value="${media}" aria-label="Andamento geral"></progress>`
      + `<span class="suave">${feitos} de ${ROBOS.length} com leitura concluída${algumAtivo ? " · atualizando sozinho" : ""}</span>`;
    const bt = $id("bt-detalhes");
    if (bt) { bt.textContent = TODOS_ABERTOS ? "Ocultar detalhes" : "Mostrar detalhes"; bt.setAttribute("aria-pressed", String(TODOS_ABERTOS)); }
    clearTimeout(timer); timer = setTimeout(atualizar, algumAtivo ? 3000 : 30000);
  }
  function alternarDetalhe(id) {
    const caixa = $id("rb-det-" + id), bt = document.querySelector(`[data-det="${id}"]`);
    if (!caixa) return;
    const abrir = caixa.hidden;
    caixa.hidden = !abrir;
    if (bt) bt.setAttribute("aria-expanded", String(abrir));
    if (abrir) ABERTOS.add(id); else ABERTOS.delete(id);
    if (!abrir && TODOS_ABERTOS) { TODOS_ABERTOS = false; ROBOS.forEach((r) => { if (r.id !== id && !$id("rb-det-" + r.id).hidden) ABERTOS.add(r.id); }); }
  }
  function alternarTodos() {
    TODOS_ABERTOS = !TODOS_ABERTOS;
    ABERTOS.clear();
    try { localStorage.setItem("robos:detalhes", TODOS_ABERTOS ? "1" : "0"); } catch (e) { /* sem armazenamento */ }
    desenhar();
  }
  async function atualizar() { try { await carregarEstado(); await carregarContagens(); } catch (e) { /* mantém a tela */ } desenhar(); }
  async function pedir(id) {
    const { data, error } = id === "sms" ? await SB.rpc("sms_pedir_leitura") : await SB.rpc("robo_pedir_leitura", { p_rotina: id });
    if (error) { SMS.avisar("Não consegui pedir: " + error.message, "erro"); return false; }
    if (data && data.bloqueado) SMS.avisar("Esse robô já está na fila ou rodando.", "atencao");
    return true;
  }
  async function rodar(id) { await pedir(id); await atualizar(); }
  async function rodarTodos() {
    const bt = $id("bt-todos"); bt.disabled = true;
    for (const r of ROBOS) { const s = situacao(EST.get(r.id)); if (!s.ativo) await pedir(r.id); }
    SMS.avisar("Os robôs foram para a fila e rodam em sequência.", "ok");
    bt.disabled = false; await atualizar();
  }

  // ------------------------------------------------------------------ listas (afastados, férias, agendados)
  async function lista(tipo) {
    const caixa = $id("rb-lista"); caixa.hidden = false;
    $id("rb-lista-tab").innerHTML = '<tr><td><div class="vazio">Carregando…</div></td></tr>';
    for (const b of document.querySelectorAll("[data-lista]")) b.classList.toggle("ativa", b.dataset.lista === tipo);
    let cab = [], linhas = [];
    if (tipo === "afast") {
      const { data } = await SB.rpc("vlp_lista", { p_tipo: "afast" });
      cab = ["Colaborador", "Função", "Unidade", "Restrição", "Início", "Fim", "Situação"];
      linhas = (data || []).map((x) => [x.nome, x.funcao, x.unidade, x.restricao, fmtD(x.inicio), fmtD(x.fim), x.status === "vigente" ? "Afastado" : "Futuro"]);
    } else if (tipo === "ferias") {
      const { data } = await SB.rpc("vlp_lista", { p_tipo: "ferias" });
      cab = ["Colaborador", "Função", "Início", "Fim", "Situação"];
      linhas = (data || []).map((x) => [x.nome, x.funcao, fmtD(x.inicio), fmtD(x.fim), x.status === "vigente" ? "De férias" : "Programada"]);
    } else if (tipo === "verif") {
      const { data } = await SB.rpc("vlp_nomes_verificar");
      cab = ["Colaborador (como veio no relatório)", "Veio de", "Detalhe", "Início / pedido", "Fim / agenda", "Situação"];
      linhas = (data || []).map((x) => [x.nome, x.origem, x.detalhe, fmtD(x.inicio), fmtD(x.fim), x.situacao]);
    } else {
      const { data } = await SB.rpc("vlp_lista", { p_tipo: "agend" });
      cab = ["Tipo", "Colaborador", "Curso / exame", "Fornecedor", "Pedido", "Agendado para", "Nº solicitação"];
      linhas = (data || []).map((x) => [x.tipo === "curso" ? "Curso" : "Exame", x.nome, x.item, x.fornecedor, fmtD(x.pedido), fmtD(x.agenda), x.solic]);
    }
    $id("rb-lista-tab").innerHTML = `<thead><tr>${cab.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>`
      + (linhas.length ? linhas.map((l) => `<tr>${l.map((c, i) => `<td class="${i === 0 ? "forte" : ""}">${esc(c ?? "")}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${cab.length}"><div class="vazio">Nada nesta lista.</div></td></tr>`)
      + "</tbody>";
    $id("rb-lista-info").textContent = tipo === "verif" ? `${linhas.length} nome(s) que não batem com nenhum cadastro do VLP: confira a grafia no relatório ou se é candidato em admissão. Desligados não aparecem.` : `${linhas.length} linha(s), só de funcionários ativos.`;
  }

  // ------------------------------------------------------------------ dados do SMS – Gestão: só com o login do Portal do SMS (sso-gestao.js)
  async function temSessao() { const { data } = await SB.auth.getSession(); return !!(data && data.session); }
  function semAcesso(msg) { $id("painel").hidden = true; $id("login-sms").hidden = false; $id("ls-msg").textContent = msg || "Não consegui abrir os dados do SMS."; }
  async function abrir(repetindo) {
    $id("login-sms").hidden = true; $id("painel").hidden = false;
    if (repetindo === true || !(await temSessao())) {
      const r = await SSO_GESTAO.entrar(SB);
      if (!r.ok) return semAcesso(r.erro);
    }
    try { await carregarEstado(); }
    catch (e) {
      if (repetindo !== true) return abrir(true);   // a sessão pode ter vencido: pega outra com o login do Portal do SMS e tenta de novo
      return semAcesso("Não consegui ler os robôs no SMS: " + (e.message || e));
    }
    try { await carregarContagens(); } catch (e) { /* contagens são extra */ }
    desenhar();
  }
  async function iniciar() {
    if (!(await SMS.iniciarPagina("robos"))) return;
    $id("robos").addEventListener("click", (e) => {
      const d = e.target.closest("[data-det]"); if (d) { alternarDetalhe(d.dataset.det); return; }
      const b = e.target.closest("[data-rodar]"); if (b) { b.disabled = true; rodar(b.dataset.rodar); }
    });
    $id("bt-detalhes").addEventListener("click", alternarTodos);
    $id("bt-todos").addEventListener("click", rodarTodos);
    $id("bt-atualizar").addEventListener("click", atualizar);
    for (const b of document.querySelectorAll("[data-lista]")) b.addEventListener("click", () => lista(b.dataset.lista));
    $id("ls-tentar").addEventListener("click", () => abrir(true));
    abrir();
  }
  iniciar();
})();
