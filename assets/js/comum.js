/*
 * SMS Web – peças usadas por todas as páginas.
 * Tudo que vem do banco é mostrado com textContent (nunca como HTML).
 */
(function () {
  "use strict";

  const CFG = window.SMS_CONFIG || {};
  // aceita o endereço copiado com "/rest/v1/" ou "/" no final
  const URL_SB = String(CFG.supabaseUrl || "").trim().replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  const configurado = URL_SB && !/SEU-PROJETO/.test(URL_SB) && CFG.supabaseAnonKey && !/COLE-AQUI/.test(CFG.supabaseAnonKey);
  const sb = configurado ? window.supabase.createClient(URL_SB, CFG.supabaseAnonKey.trim()) : null;

  const NOMES_ACAO = {
    "reef/buscar": "Busca no VLP + formulário",
    "reef/regerar": "Ajuste do formulário",
    "reef/enviar": "E-mail para a REEF + lançamento",
    "reef/lancar": "Lançamento no VLP",
    "reef/kemis": "Certificados Kemis → VLP",
    "automacao/executar": "Kemis / Asurre / SharePoint → VLP",
  };
  const NOMES_STATUS = { pendente: "Na fila", rodando: "Rodando", concluida: "Concluída", erro: "Erro", cancelada: "Cancelada" };

  // ------------------------------------------------------------------ elementos
  function el(tag, props, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
      else if (k === "dataset") Object.assign(e.dataset, v);
      else if (k in e && typeof v !== "string") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const f of filhos.flat()) {
      if (f === null || f === undefined || f === false) continue;
      e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return e;
  }
  const $ = (sel, raiz) => (raiz || document).querySelector(sel);

  function avisar(msg, tipo) {
    let caixa = $("#avisos");
    if (!caixa) { caixa = el("div", { id: "avisos", role: "status", "aria-live": "polite" }); document.body.append(caixa); }
    const t = el("div", { class: "toast " + (tipo || ""), text: msg });
    caixa.append(t);
    setTimeout(() => t.remove(), tipo === "erro" ? 9000 : 4500);
  }

  // ------------------------------------------------------------------ datas
  const pad = (n) => String(n).padStart(2, "0");
  function dataHora(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function hora(iso) {
    const d = iso ? new Date(iso) : new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function isoLocal(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function haQuanto(iso) {
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return "agora";
    if (s < 3600) return `há ${Math.round(s / 60)} min`;
    if (s < 86400) return `há ${Math.round(s / 3600)} h`;
    return dataHora(iso);
  }

  // ------------------------------------------------------------------ login
  async function sessao() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session;
  }
  async function exigirLogin() {
    const s = await sessao();
    if (!s) { location.replace("index.html"); throw new Error("sem login"); }
    return s;
  }
  async function sair() {
    await sb.auth.signOut();
    location.replace("index.html");
  }

  // ------------------------------------------------------------------ topo + robô
  function montarTopo(ativo, s) {
    const pill = el("span", { class: "robo", title: "Robô no servidor" }, el("i"), el("span", { text: "Robô…" }));
    const pillAuto = el("a", { class: "robo", href: "index.html", title: "Automático (Iniciar / Parar no Painel)" }, el("i"), el("span", { text: "Automático…" }));
    const topo = el("header", { class: "topo" },
      el("div", { class: "topo-dentro" },
        el("a", { class: "marca", href: "index.html" }, el("b", { text: "SMS · Treinamentos" }), el("small", { text: "Fratelli Cosulich" })),
        el("nav", { class: "nav", "aria-label": "Sistemas" },
          ...[["painel", "index.html", "Painel"], ["acompanhamento", "acompanhamento.html", "Acompanhamento"]]
            .map(([id, href, txt]) => el("a", { href, class: id === ativo ? "ativo" : "", text: txt })),
          el("span", { class: "nav-sep", "aria-hidden": "true" }),
          ...[["reef", "reef.html", "REEF (manual)"], ["automacao", "automacao.html", "Automação (manual)"]]
            .map(([id, href, txt]) => el("a", { href, class: "avancado" + (id === ativo ? " ativo" : ""), text: txt, title: "Tela manual (avançado)" }))),
        el("div", { class: "topo-dir" },
          pillAuto,
          pill,
          el("span", { class: "usuario", text: s && s.user ? s.user.email : "" }),
          el("button", { class: "bt pequeno linha", text: "Sair", onclick: sair }))));
    // "Pular para o conteúdo": primeiro item do Tab, leva direto ao <main> sem passar pelo menu
    const conteudo = document.querySelector("main.pagina");
    if (conteudo) { if (!conteudo.id) conteudo.id = "conteudo"; conteudo.setAttribute("tabindex", "-1"); }
    document.body.prepend(topo);
    if (conteudo) document.body.prepend(el("a", { class: "pular", href: "#" + conteudo.id, text: "Pular para o conteúdo" }));
    vigiarRobo((info) => {
      pill.className = "robo " + info.estado;
      pill.lastChild.textContent = info.texto;
      pill.title = info.detalhe;
    });
    vigiarSistema((e) => {
      pillAuto.className = "robo " + ({ ligado: "ligado", erro: "desligado", desligado: "" })[e.estado];
      pillAuto.lastChild.textContent = e.texto;
      pillAuto.title = e.detalhe;
    });
  }

  // ------------------------------------------------------------------ automático (Iniciar / Parar)
  const ouvintesSistema = [];
  let sistemaAtual = null;
  function estadoSistema(v) {
    v = v || {};
    if (v.ligado) return { estado: "ligado", texto: "Automático ligado", v,
      detalhe: `Ligado${v.ligado_por ? " por " + v.ligado_por : ""}${v.ligado_em ? " em " + dataHora(v.ligado_em) : ""}.` };
    if (v.parado_por_erro) return { estado: "erro", texto: "Parado por erro", v,
      detalhe: `Parado ${v.parado_em ? "em " + dataHora(v.parado_em) : ""}: ${v.parado_por_erro}` };
    return { estado: "desligado", texto: "Automático desligado", v,
      detalhe: v.desligado_por ? `Desligado por ${v.desligado_por}${v.desligado_em ? " em " + dataHora(v.desligado_em) : ""}.` : "Clique em Iniciar no Painel." };
  }
  function vigiarSistema(cb) {
    ouvintesSistema.push(cb);
    if (ouvintesSistema.length > 1) { if (sistemaAtual) cb(estadoSistema(sistemaAtual)); return; }
    const avisarTodos = () => ouvintesSistema.forEach((f) => f(estadoSistema(sistemaAtual)));
    const carregar = async () => {
      const { data } = await sb.from("configuracoes").select("valor").eq("chave", "sistema").maybeSingle();
      sistemaAtual = (data && data.valor) || { ligado: false };
      avisarTodos();
    };
    carregar();
    sb.channel("sistema").on("postgres_changes", { event: "UPDATE", schema: "public", table: "configuracoes", filter: "chave=eq.sistema" }, (p) => {
      if (p.new && p.new.valor) { sistemaAtual = p.new.valor; avisarTodos(); }
    }).subscribe();
    setInterval(carregar, 10000);
  }
  async function ligarSistema(ligar) {
    const s = await sessao();
    const quem = s && s.user ? s.user.email : "";
    const valor = ligar
      ? { ligado: true, ligado_por: quem, ligado_em: new Date().toISOString(), parado_por_erro: null }
      : { ligado: false, desligado_por: quem, desligado_em: new Date().toISOString(), parado_por_erro: null };
    const { data, error } = await sb.from("configuracoes").update({ valor }).eq("chave", "sistema").select();
    if (error || !data || !data.length) {
      avisar("Não consegui " + (ligar ? "ligar" : "parar") + (error ? ": " + error.message : " (rode o 03_modo_automatico.sql no Supabase)."), "erro");
      return false;
    }
    sistemaAtual = valor;
    ouvintesSistema.forEach((f) => f(estadoSistema(sistemaAtual)));
    avisar(ligar ? "Automático ligado. O robô começa em instantes." : "Automático parado.", ligar ? "ok" : "");
    return true;
  }

  const ouvintesRobo = [];
  let roboAtual = null;
  function estadoRobo(r) {
    if (!r) return { estado: "desligado", texto: "Robô desligado", detalhe: "O robô nunca se conectou. Ligue o INICIAR_ROBO.bat no servidor." };
    const idade = (Date.now() - new Date(r.visto_em).getTime()) / 1000;
    if (idade > 45) return { estado: "desligado", texto: "Robô desligado", detalhe: `Visto pela última vez ${haQuanto(r.visto_em)}. As tarefas ficam na fila até ele ligar.`, r };
    if (r.tarefa) return { estado: "ocupado", texto: "Robô trabalhando", detalhe: "Executando uma tarefa. As novas esperam na fila.", r };
    return { estado: "ligado", texto: "Robô ligado", detalhe: "Pronto para executar.", r };
  }
  function vigiarRobo(cb) {
    ouvintesRobo.push(cb);
    if (ouvintesRobo.length > 1) { cb(estadoRobo(roboAtual)); return; }
    const avisarTodos = () => ouvintesRobo.forEach((f) => f(estadoRobo(roboAtual)));
    const carregar = async () => {
      const { data } = await sb.from("robo_status").select("*").order("visto_em", { ascending: false }).limit(1);
      roboAtual = data && data[0] ? data[0] : null;
      avisarTodos();
    };
    carregar();
    sb.channel("robo").on("postgres_changes", { event: "*", schema: "public", table: "robo_status" }, (p) => {
      if (p.new && p.new.visto_em) { roboAtual = p.new; avisarTodos(); }
    }).subscribe();
    setInterval(carregar, 20000);
  }

  // ------------------------------------------------------------------ tarefas
  /** Trava o botão que disparou a ação enquanto o pedido vai ao banco (evita pedir a mesma tarefa duas vezes). */
  async function comBotaoOcupado(fn) {
    const bt = document.activeElement && document.activeElement.closest ? document.activeElement.closest("button") : null;
    const estava = bt ? bt.disabled : false;
    if (bt) { bt.disabled = true; bt.setAttribute("aria-busy", "true"); }
    try { return await fn(); }
    finally { if (bt) { bt.disabled = estava; bt.removeAttribute("aria-busy"); } }
  }
  async function criarTarefa(sistema, acao, parametros) {
    return comBotaoOcupado(async () => {
      const { data, error } = await sb.from("tarefas").insert({ sistema, acao, parametros: parametros || {} }).select().single();
      if (error) { avisar("Não consegui pedir a tarefa: " + error.message, "erro"); throw error; }
      avisar("Pedido enviado ao robô.", "ok");
      return data;
    });
  }
  async function cancelarTarefa(id) {
    const { error } = await sb.from("tarefas").update({ cancelar: true }).eq("id", id);
    if (error) avisar("Não consegui cancelar: " + error.message, "erro");
    else avisar("Cancelamento pedido. O robô para em alguns segundos.");
  }
  async function ultimaTarefa(sistema, acao, filtroStatus) {
    let q = sb.from("tarefas").select("*").eq("sistema", sistema).eq("acao", acao);
    if (filtroStatus) q = q.in("status", filtroStatus);
    const { data } = await q.order("criado_em", { ascending: false }).limit(1);
    return data && data[0] ? data[0] : null;
  }
  async function listarTarefas(sistema, acao, limite) {
    let q = sb.from("tarefas").select("*");
    if (sistema) q = q.eq("sistema", sistema);
    if (acao) q = q.eq("acao", acao);
    const { data } = await q.order("criado_em", { ascending: false }).limit(limite || 10);
    return data || [];
  }
  function nomeAcao(t) { return NOMES_ACAO[`${t.sistema}/${t.acao}`] || `${t.sistema}/${t.acao}`; }
  function resumoCurto(t) {
    const r = t.resumo || {};
    if (t.status === "erro") return t.erro || "erro";
    if (t.status === "cancelada") return t.erro || "cancelada";
    if (t.status === "pendente") return "esperando o robô";
    if (t.status === "rodando") return t.progresso ? `${t.progresso.atual}/${t.progresso.total}` : "rodando…";
    const k = `${t.sistema}/${t.acao}`;
    if (k === "reef/buscar" || k === "reef/regerar") return `${r.no_formulario ?? "?"} no formulário, ${r.retirados ?? "?"} retirados`;
    if (k === "reef/enviar") return `e-mail enviado; ${r.criadas ?? 0} solicitação(ões) criada(s)` + (r.erros ? `, ${r.erros} com erro` : "");
    if (k === "reef/lancar") return (r.criar ? `${r.criadas ?? 0} criada(s)` : `${r.a_lancar ?? 0} para lançar`) + (r.erros ? `, ${r.erros} com erro` : "");
    if (k === "reef/kemis") return `${r.aprovados ?? 0} aprovados, ${r.atualizados ?? 0} → Apto` + (r.erros ? `, ${r.erros} com erro` : "");
    if (k === "automacao/executar") return `${r.gravados ?? 0} gravado(s), ${r.pendentes ?? 0} pendente(s), ${r.erros ?? 0} erro(s)`;
    return "";
  }
  function nomeStatus(status) { return NOMES_STATUS[status] || status; }
  function seloStatus(status) { return el("span", { class: "status " + status, text: NOMES_STATUS[status] || status }); }
  const terminou = (t) => t && ["concluida", "erro", "cancelada"].includes(t.status);

  /**
   * Quadro de uma tarefa: situação, barra de progresso, botão Cancelar e o andamento ao vivo.
   * opcoes.resumo(tarefa) -> lista de [texto, valor, classe] para os "chips" do resumo.
   * opcoes.aoTerminar(tarefa) é chamado quando ela termina.
   */
  function QuadroTarefa(container, opcoes) {
    opcoes = opcoes || {};
    const titulo = el("span", { class: "titulo" });
    const selo = el("span");
    const quando = el("span", { class: "quando" });
    const btCancelar = el("button", { class: "bt pequeno linha", text: "Cancelar", hidden: true });
    const barra = el("div");
    const resumo = el("div", { class: "resumo", hidden: true });
    const consoleEl = el("div", { class: "console", role: "log", "aria-live": "off", tabindex: "0" });
    const caixa = el("section", { class: "tarefa", hidden: true },
      el("div", { class: "tarefa-cab" }, titulo, selo, quando, btCancelar),
      el("div", { class: "barra" }, barra), resumo, consoleEl);
    container.append(caixa);

    let atual = null, canal = null, timer = null, ultimoLog = 0, avisouFim = false;

    function linha(texto, em, classe) {
      const perto = consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 40;
      consoleEl.append(el("span", { class: "h", text: hora(em) + "  " }), el("span", { class: classe || "", text: texto + "\n" }));
      if (perto) consoleEl.scrollTop = consoleEl.scrollHeight;
    }
    function desenhar(t) {
      atual = t;
      caixa.hidden = false;
      titulo.textContent = nomeAcao(t) + (t.automatica ? " (automático)" : "");
      selo.replaceChildren(seloStatus(t.status));
      quando.textContent = `pedido ${dataHora(t.criado_em)} por ${t.criado_por_email || "—"}` + (t.terminado_em ? ` · terminou ${dataHora(t.terminado_em)}` : "");
      btCancelar.hidden = terminou(t) || t.cancelar;
      const p = t.progresso;
      barra.style.width = terminou(t) ? "100%" : (p && p.total ? Math.round((100 * p.atual) / p.total) + "%" : (t.status === "rodando" ? "4%" : "0"));
      const chips = opcoes.resumo && t.resumo ? opcoes.resumo(t) : [];
      if (t.status === "cancelada") chips.unshift(["Cancelada", t.erro || "pelo site", "atencao"]);
      else if (t.erro) chips.unshift(["Erro", t.erro, "erro"]);
      if (t.status === "pendente") chips.unshift(["Na fila", "esperando o robô", "atencao"]);
      resumo.hidden = !chips.length;
      resumo.replaceChildren(...chips.map(([k, v, c]) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }))));
      if (terminou(t) && !avisouFim) {
        avisouFim = true;
        parar();
        if (opcoes.aoTerminar) opcoes.aoTerminar(t);
      }
    }
    let lendo = null;
    function buscarLogs() {
      if (lendo) return lendo;            // uma leitura por vez (senão repete linhas)
      const id = atual && atual.id;
      if (!id) return Promise.resolve();
      lendo = (async () => {
        try {
          const { data } = await sb.from("tarefa_logs").select("id,em,linha").eq("tarefa_id", id).gt("id", ultimoLog).order("id").limit(1000);
          if (!atual || atual.id !== id) return;
          for (const l of data || []) {
            if (l.id <= ultimoLog) continue;
            ultimoLog = l.id;
            linha(l.linha, l.em, /ERRO/.test(l.linha) ? "e" : "");
          }
        } finally { lendo = null; }
      })();
      return lendo;
    }
    async function recarregar() {
      const { data } = await sb.from("tarefas").select("*").eq("id", atual.id).single();
      if (data) desenhar(data);
    }
    function parar() {
      if (canal) { sb.removeChannel(canal); canal = null; }
      if (timer) { clearInterval(timer); timer = null; }
      buscarLogs();
    }
    btCancelar.addEventListener("click", async () => {
      if (!atual || !confirm("Cancelar esta tarefa? O robô para no próximo passo (o que já foi gravado no VLP continua gravado).")) return;
      btCancelar.disabled = true;
      await cancelarTarefa(atual.id);
      btCancelar.disabled = false;
    });

    return {
      async seguir(t) {
        parar();
        avisouFim = false;
        ultimoLog = 0;
        consoleEl.replaceChildren();
        desenhar(t);
        await buscarLogs();
        if (terminou(t)) return;
        canal = sb.channel("tarefa-" + t.id)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "tarefa_logs", filter: "tarefa_id=eq." + t.id }, (p) => {
            if (p.new.id > ultimoLog) { ultimoLog = p.new.id; linha(p.new.linha, p.new.em, /ERRO/.test(p.new.linha) ? "e" : ""); }
          })
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "tarefas", filter: "id=eq." + t.id }, (p) => desenhar(p.new))
          .subscribe();
        // segurança: se o "ao vivo" falhar (rede/proxy), confere a cada 5 s
        timer = setInterval(() => { buscarLogs(); recarregar(); }, 5000);
      },
      esconder() { parar(); caixa.hidden = true; },
      get tarefa() { return atual; },
    };
  }

  // ------------------------------------------------------------------ tabelas
  /** colunas: [{chave, titulo, num?, fmt?(linha)}]; classeLinha(linha) -> "ok" | "atencao" | ... */
  function tabela(container, colunas, linhas, classeLinha, extraLinha) {
    if (!linhas.length) { container.replaceChildren(el("div", { class: "vazio", text: "Nada para mostrar." })); return; }
    const corpo = el("tbody");
    for (const l of linhas) {
      const tr = el("tr", { class: classeLinha ? classeLinha(l) || "" : "" });
      for (const c of colunas) {
        const v = c.fmt ? c.fmt(l, tr) : l[c.chave];
        tr.append(el("td", { class: c.num ? "num" : (c.nw ? "nw" : "") }, v instanceof Node ? v : (v === null || v === undefined ? "" : String(v))));
      }
      if (extraLinha) extraLinha(tr, l);
      corpo.append(tr);
    }
    container.replaceChildren(el("table", {},
      el("thead", {}, el("tr", {}, ...colunas.map((c) => el("th", { scope: "col", text: c.titulo })))), corpo));
  }
  async function linhasDe(tabelaNome, tarefaId, ordem) {
    const { data, error } = await sb.from(tabelaNome).select("*").eq("tarefa_id", tarefaId).order(ordem || "id").limit(5000);
    if (error) avisar(error.message, "erro");
    return data || [];
  }

  // ------------------------------------------------------------------ arquivos e configurações
  async function baixar(caminho) {
    const { data, error } = await sb.storage.from("arquivos").createSignedUrl(caminho, 120, { download: true });
    if (error) return avisar("Não consegui baixar: " + error.message, "erro");
    const a = el("a", { href: data.signedUrl, rel: "noopener" });
    document.body.append(a); a.click(); a.remove();
  }
  // ícones em SVG (traço, herdam a cor do texto); sempre decorativos ao lado de um texto
  const ICONES = {
    baixar: "M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14",
    play: "M8 5.5v13l10.5-6.5z",
  };
  function icone(nome) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", nome === "play" ? "icone cheio" : "icone");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", ICONES[nome]);
    svg.append(p);
    return svg;
  }
  function botoesArquivos(arquivos) {
    return (arquivos || []).map((a) => el("button", { class: "bt pequeno linha", type: "button", onclick: () => baixar(a.caminho) }, icone("baixar"), a.nome));
  }
  async function lerConfig(chave) {
    const { data } = await sb.from("configuracoes").select("valor,atualizado_em,atualizado_por").eq("chave", chave).maybeSingle();
    return data || { valor: {} };
  }
  async function salvarConfig(chave, valor) {
    const { data, error } = await comBotaoOcupado(() => sb.from("configuracoes").update({ valor }).eq("chave", chave).select());
    if (error || !data || !data.length) {
      avisar("Não consegui salvar" + (error ? ": " + error.message : " (rode o 01_estrutura.sql e ligue o robô uma vez)."), "erro");
      return false;
    }
    avisar("Salvo.", "ok");
    return true;
  }

  // ------------------------------------------------------------------ abas
  function abas(container, nomes, aoTrocar) {
    const botoes = nomes.map(([id, txt]) => el("button", { type: "button", role: "tab", id: "aba-" + id, "aria-controls": "painel-" + id, dataset: { aba: id }, text: txt }));
    container.replaceChildren(...botoes);
    container.setAttribute("role", "tablist");
    document.querySelectorAll("[data-painel]").forEach((p) => {
      p.id = p.id || "painel-" + p.dataset.painel;
      p.setAttribute("role", "tabpanel");
      p.setAttribute("aria-labelledby", "aba-" + p.dataset.painel);
    });
    function ativar(id) {
      botoes.forEach((b) => {
        const sim = b.dataset.aba === id;
        b.classList.toggle("ativa", sim);
        b.setAttribute("aria-selected", sim);
        b.tabIndex = sim ? 0 : -1;     // Tab entra na aba ativa; as setas andam entre as abas
      });
      document.querySelectorAll("[data-painel]").forEach((p) => { p.hidden = p.dataset.painel !== id; });
      try { sessionStorage.setItem("aba:" + location.pathname, id); } catch (e) { /* sem armazenamento */ }
      if (aoTrocar) aoTrocar(id);
    }
    botoes.forEach((b, i) => {
      b.addEventListener("click", () => ativar(b.dataset.aba));
      b.addEventListener("keydown", (e) => {
        const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: botoes.length - 1 }[e.key];
        if (alvo === undefined) return;
        e.preventDefault();
        const b2 = botoes[(alvo + botoes.length) % botoes.length];
        ativar(b2.dataset.aba);
        b2.focus();
      });
    });
    let inicial = nomes[0][0];
    try { inicial = sessionStorage.getItem("aba:" + location.pathname) || inicial; } catch (e) { /* idem */ }
    if (!nomes.some(([id]) => id === inicial)) inicial = nomes[0][0];
    ativar(inicial);
    return { ativar };
  }

  async function iniciarPagina(ativo) {
    if (!sb) { location.replace("index.html"); return null; }
    const s = await exigirLogin();
    const { data: membro } = await sb.rpc("eh_membro");
    if (!membro) {
      document.body.replaceChildren(el("div", { class: "pagina" }, el("div", { class: "aviso erro", text: "Seu login ainda não foi liberado para o SMS Web. Peça para incluir o seu e-mail na tabela \"membros\" do Supabase." })));
      return null;
    }
    montarTopo(ativo, s);
    return s;
  }

  window.SMS = {
    sb, configurado, el, $, avisar, dataHora, hora, isoLocal, haQuanto, sessao, exigirLogin, sair, iniciarPagina,
    vigiarRobo, vigiarSistema, ligarSistema, estadoSistema, criarTarefa, cancelarTarefa, ultimaTarefa, listarTarefas, nomeAcao, nomeStatus, seloStatus, terminou, resumoCurto,
    QuadroTarefa, tabela, linhasDe, baixar, botoesArquivos, lerConfig, salvarConfig, abas, icone, comBotaoOcupado,
  };
})();
