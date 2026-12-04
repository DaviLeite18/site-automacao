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
    "reef/buscar": "REEF",
    "reef/regerar": "Ajuste do formulário",
    "reef/enviar": "E-mail para a REEF + lançamento",
    "reef/lancar": "Lançamento no VLP",
    "reef/kemis": "Normativas",
    "reef/cobrar": "Mensagem no VLP",
    "automacao/ler_arquivos": "Leitura de certificados (OCR)",
    "automacao/anexar": "Certificados/declarações → VLP",
    "automacao/executar": "Externos",
    "automacao/ativos": "Ativos sem CBSP/T-HUET",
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

  // ------------------------------------------------------------------ confirmação (padrão AlertDialog)
  /**
   * Janela de confirmação no lugar do confirm() do navegador. Devolve uma Promise<boolean>.
   * opcoes: { titulo, texto, detalhes: [[rótulo, valor], ...], nota, confirmar, cancelar = "Voltar",
   *           perigo (botão vermelho), icone (nome do ícone do botão de confirmar) }
   * O foco começa no botão de voltar (o seguro); Esc ou clicar fora também volta. Ao fechar, o foco
   * retorna para quem abriu (assim criarTarefa ainda acha o botão que disparou a ação).
   */
  let contaDialogo = 0;
  function confirmar(o) {
    const id = "dlg-" + (++contaDialogo);
    const origem = document.activeElement;
    const btVoltar = el("button", { class: "bt linha", type: "button", value: "nao", text: o.cancelar || "Voltar" });
    const btOk = el("button", { class: "bt " + (o.perigo ? "perigo" : "primario"), type: "button", value: "sim" },
      o.icone ? icone(o.icone) : null, o.confirmar || "Confirmar");
    const dlg = el("dialog", { class: "dialogo", role: "alertdialog", "aria-modal": "true", "aria-labelledby": id + "-t", "aria-describedby": id + "-d" },
      el("h2", { id: id + "-t", text: o.titulo }),
      el("div", { id: id + "-d", class: "dialogo-corpo" },
        o.texto ? el("p", { text: o.texto }) : null,
        o.detalhes && o.detalhes.length ? el("dl", { class: "dialogo-detalhes" },
          ...o.detalhes.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })])) : null,
        o.nota ? el("p", { class: "dica", text: o.nota }) : null),
      el("div", { class: "dialogo-botoes" }, btVoltar, btOk));
    document.body.append(dlg);
    return new Promise((resolver) => {
      let feito = false;
      // resolve na hora (o evento "close" do navegador só chega no próximo quadro de tela)
      const terminar = (sim) => {
        if (feito) return;
        feito = true;
        if (dlg.open) dlg.close();
        dlg.remove();
        if (origem && origem.isConnected && origem.focus) origem.focus();
        resolver(sim);
      };
      btVoltar.addEventListener("click", () => terminar(false));
      btOk.addEventListener("click", () => terminar(true));
      dlg.addEventListener("click", (e) => {                                             // clique no véu (fora da caixa)
        if (e.target !== dlg) return;
        const r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) terminar(false);
      });
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); terminar(false); });   // Esc
      dlg.addEventListener("close", () => terminar(false));                             // qualquer outro fechamento
      dlg.showModal();
      btVoltar.focus();
    });
  }

  // ------------------------------------------------------------------ dica (padrão Tooltip)
  /**
   * Dica que aparece ao passar o mouse ou ao focar pelo teclado (no lugar do title=, que não funciona
   * com teclado nem no toque). Esc fecha. O texto também vai para o leitor de tela (aria-describedby).
   */
  let balao = null, alvoDica = null, timerDica = null;
  function dica(alvo, texto, opcoes) {
    if (opcoes && opcoes.semFoco) {
      // só com o mouse: para marcas pequenas e numerosas (a informação já está em texto em outro lugar)
      if (!alvo._dicaMouse) {
        alvo._dicaMouse = true;
        alvo.addEventListener("pointerenter", () => mostrarDica(alvo));
        alvo.addEventListener("pointerleave", () => esconderDica(120));
      }
      alvo.dataset.dica = texto;
      return;
    }
    let desc = alvo._descDica;
    if (!desc) {
      desc = el("span", { class: "so-leitor", id: "desc-" + (++contaDialogo) });
      alvo.after(desc);
      alvo._descDica = desc;
      alvo.setAttribute("aria-describedby", desc.id);
      alvo.removeAttribute("title");
      if (!alvo.matches("a[href], button, input, select, textarea, [tabindex]")) alvo.tabIndex = 0;
      alvo.addEventListener("pointerenter", () => mostrarDica(alvo));
      alvo.addEventListener("pointerleave", () => esconderDica(120));
      alvo.addEventListener("focus", () => { if (alvo.matches(":focus-visible") || !alvo.matches("a, button")) mostrarDica(alvo); });
      alvo.addEventListener("blur", () => esconderDica(0));
    }
    desc.textContent = texto;
    alvo.dataset.dica = texto;
    if (alvoDica === alvo && balao && !balao.hidden) balao.textContent = texto;
  }
  function mostrarDica(alvo) {
    clearTimeout(timerDica);
    if (!alvo.dataset.dica) return;
    if (!balao) {
      balao = el("div", { class: "dica-flutuante", "aria-hidden": "true", hidden: true });
      balao.addEventListener("pointerenter", () => clearTimeout(timerDica));   // dá para levar o mouse até a dica
      balao.addEventListener("pointerleave", () => esconderDica(120));
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") esconderDica(0); });
      window.addEventListener("scroll", () => esconderDica(0), { passive: true });
      document.body.append(balao);
    }
    alvoDica = alvo;
    balao.textContent = alvo.dataset.dica;
    balao.hidden = false;
    const r = alvo.getBoundingClientRect(), b = balao.getBoundingClientRect();
    const margem = 8;
    let x = r.left + r.width / 2 - b.width / 2;
    x = Math.max(margem, Math.min(x, innerWidth - b.width - margem));
    let y = r.bottom + margem;
    if (y + b.height > innerHeight - margem) y = r.top - b.height - margem;
    balao.style.left = x + "px";
    balao.style.top = y + "px";
  }
  function esconderDica(atraso) {
    clearTimeout(timerDica);
    timerDica = setTimeout(() => { if (balao) balao.hidden = true; alvoDica = null; }, atraso);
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
  /** Ainda está com a senha padrão do cadastro? (07_senha_padrao.sql; sem o SQL rodado = não) */
  async function precisoTrocarSenha() {
    const { data, error } = await sb.rpc("preciso_trocar_senha");
    return !error && data === true;
  }

  // ------------------------------------------------------------------ perfis: ADM / TST / Treinamentos
  //   admin        = tudo
  //   tst          = Acompanhamento + telas manuais (pede as tarefas delas); não liga/para nem muda configurações
  //   treinamentos = só o Acompanhamento, só olhando
  // Classes: "so-admin" some para quem não é ADM; "so-editor" some só para Treinamentos (CSS). O banco também recusa.
  let perfil = "admin";
  const PERFIS = { admin: "ADM", tst: "TST", treinamentos: "Treinamentos" };
  const PAGINAS = {
    admin: null,                                                         // todas
    tst: ["acompanhamento", "reef", "automacao", "certificados"],
    treinamentos: ["acompanhamento"],
  };
  const soLeitura = () => perfil === "treinamentos";
  const ehAdmin = () => perfil === "admin";
  const nomePerfil = () => PERFIS[perfil] || perfil;
  async function carregarPerfil() {
    const { data, error } = await sb.rpc("meu_perfil");
    // sem o 06_perfis.sql rodado: todos admin, como antes; "leitura" (versão antiga) = Treinamentos
    perfil = error || !data ? "admin" : data === "leitura" ? "treinamentos" : PERFIS[data] ? data : "treinamentos";
    document.documentElement.dataset.perfil = perfil;
    return perfil;
  }
  const podeAbrir = (pagina) => !PAGINAS[perfil] || PAGINAS[perfil].includes(pagina);
  function bloqueadoLeitura() {
    if (!soLeitura()) return false;
    avisar("Seu acesso (Treinamentos) é só para acompanhar. Peça para um ADM ou TST fazer isso.", "erro");
    return true;
  }
  function bloqueadoNaoAdmin() {
    if (ehAdmin()) return false;
    avisar(`Seu acesso (${nomePerfil()}) não muda o automático nem as configurações. Peça para um ADM.`, "erro");
    return true;
  }

  // ------------------------------------------------------------------ topo + robô
  function montarTopo(ativo, s) {
    const pill = el("span", { class: "robo" }, el("i"), el("span", { text: "Robô…" }));
    const pillAuto = el("a", { class: "robo", href: "index.html" }, el("i"), el("span", { text: "Automático…" }));
    const manuais = [["reef", "reef.html", "REEF (manual)"], ["automacao", "automacao.html", "Automação (manual)"],
      ["certificados", "certificados.html", "Certificados (OCR)"]]
      .map(([id, href, txt]) => el("a", { href, class: "avancado" + (id === ativo ? " ativo" : ""), "aria-current": id === ativo ? "page" : null, "data-rotulo": txt },
        icone(id), el("span", { class: "nav-txt", text: txt })));
    const btSair = el("button", { class: "bt pequeno linha", type: "button", onclick: sair }, icone("sair"), el("span", { class: "rotulo", text: "Sair" }));
    // "Telas manuais": grupo que abre e fecha; lembra a escolha e abre sozinho numa tela manual
    let abrirManuais = manuais.some((a) => a.classList.contains("ativo"));
    if (!abrirManuais) { try { abrirManuais = localStorage.getItem("menu:manuais") === "1"; } catch (e) { /* sem armazenamento */ } }
    const subManuais = el("div", { class: "nav-sub so-editor", id: "nav-manuais", hidden: !abrirManuais }, ...manuais);
    const btManuais = el("button", { class: "nav-grupo so-editor", type: "button", "aria-expanded": String(abrirManuais), "aria-controls": "nav-manuais" },
      el("span", { text: "Telas manuais" }), icone("chevron"));
    btManuais.addEventListener("click", () => {
      const abrir = subManuais.hidden;
      subManuais.hidden = !abrir;
      btManuais.setAttribute("aria-expanded", String(abrir));
      try { localStorage.setItem("menu:manuais", abrir ? "1" : "0"); } catch (e) { /* idem */ }
    });
    // menu lateral recolhível: recolhe sozinho em telas médias (até 1200px); acima disso, lembra a escolha
    const raiz = document.documentElement;
    const media = matchMedia("(max-width: 1200px)");
    let prefRecolhido = false;
    try { prefRecolhido = localStorage.getItem("menu:recolhido") === "1"; } catch (e) { /* sem armazenamento */ }
    const btRecolher = el("button", { class: "bt-recolher", type: "button", "aria-controls": "menu-lateral" },
      icone("menu"), el("span", { class: "so-leitor", text: "Recolher o menu" }));
    function aplicarMenu() {
      const recolhido = media.matches || prefRecolhido;
      raiz.classList.toggle("menu-recolhido", recolhido);
      btRecolher.setAttribute("aria-expanded", String(!recolhido));
      btRecolher.lastChild.textContent = recolhido ? "Abrir o menu" : "Recolher o menu";
    }
    btRecolher.addEventListener("click", () => {
      if (media.matches) { raiz.classList.toggle("menu-recolhido"); btRecolher.setAttribute("aria-expanded", String(!raiz.classList.contains("menu-recolhido"))); return; }
      prefRecolhido = !prefRecolhido;
      try { localStorage.setItem("menu:recolhido", prefRecolhido ? "1" : "0"); } catch (e) { /* idem */ }
      aplicarMenu();
    });
    media.addEventListener("change", aplicarMenu);
    aplicarMenu();
    const topo = el("header", { class: "topo", id: "menu-lateral" },
      el("div", { class: "topo-dentro" },
        btRecolher,
        el("a", { class: "marca", href: ehAdmin() ? "index.html" : "acompanhamento.html" },
          el("span", { class: "marca-placa" }, el("img", { src: "assets/img/fratelli-horizontal.png", alt: "Fratelli Cosulich", width: "300", height: "55" })),
          el("b", { text: "SMS Treinamentos" })),
        el("nav", { class: "nav", "aria-label": "Sistemas" },
          ...[["painel", "index.html", "Painel"], ["acompanhamento", "acompanhamento.html", "Acompanhamento"]]
            .map(([id, href, txt]) => el("a", { href, class: (id === ativo ? "ativo" : "") + (id === "painel" ? " so-admin" : ""), "aria-current": id === ativo ? "page" : null, "data-rotulo": txt },
              icone(id), el("span", { class: "nav-txt", text: txt }))),
          btManuais,
          subManuais),
        el("div", { class: "topo-dir" },
          ehAdmin() ? pillAuto : null,
          pill,
          el("span", { class: "usuario", text: s && s.user ? s.user.email : "" }),
          !ehAdmin() ? el("span", { class: "tag perfil-tag", text: nomePerfil() }) : null,
          btSair)));
    manuais.forEach((a) => dica(a, "Tela manual (avançado). No dia a dia, use o Painel."));
    dica(btSair, s && s.user ? "Sair da conta " + s.user.email : "Sair");
    dica(pill, "Robô no servidor");
    dica(pillAuto, "Automático: Iniciar e Parar ficam no Painel");
    // "Pular para o conteúdo": primeiro item do Tab, leva direto ao <main> sem passar pelo menu
    const conteudo = document.querySelector("main.pagina");
    if (conteudo) { if (!conteudo.id) conteudo.id = "conteudo"; conteudo.setAttribute("tabindex", "-1"); }
    document.body.prepend(topo);
    if (conteudo) document.body.prepend(el("a", { class: "pular", href: "#" + conteudo.id, text: "Pular para o conteúdo" }));
    vigiarRobo((info) => {
      pill.className = "robo " + info.estado;
      pill.lastChild.textContent = info.texto;
      dica(pill, info.detalhe);
    });
    vigiarSistema((e) => {
      pillAuto.className = "robo " + ({ ligado: "ligado", erro: "desligado", desligado: "" })[e.estado];
      pillAuto.lastChild.textContent = e.texto;
      dica(pillAuto, e.detalhe + " Iniciar e Parar ficam no Painel.");
    });
  }

  // ------------------------------------------------------------------ automático (Iniciar / Parar)
  const ouvintesSistema = [];
  let sistemaAtual = null;
  function estadoSistema(v) {
    v = v || {};
    const quem = (e) => String(e || "").split("@")[0];   // só o nome, sem o domínio do e-mail
    if (v.ligado) return { estado: "ligado", texto: v.so_conferir ? "Automático ligado – só conferindo" : "Automático ligado", v,
      detalhe: `Ligado${v.ligado_por ? " por " + quem(v.ligado_por) : ""}${v.ligado_em ? " em " + dataHora(v.ligado_em) : ""}.`
        + (v.so_conferir ? " Nada é gravado nem enviado." : "") };
    if (v.parado_por_erro) return { estado: "erro", texto: "Parado por erro", v,
      detalhe: `Parado ${v.parado_em ? "em " + dataHora(v.parado_em) : ""}: ${v.parado_por_erro}` };
    return { estado: "desligado", texto: "Automático desligado", v,
      detalhe: v.desligado_por ? `Desligado por ${quem(v.desligado_por)}${v.desligado_em ? " em " + dataHora(v.desligado_em) : ""}.` : "Clique em Iniciar no Painel." };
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
  async function ligarSistema(ligar, opcoes) {
    if (bloqueadoNaoAdmin()) return false;
    const s = await sessao();
    const quem = s && s.user ? s.user.email : "";
    const valor = ligar
      ? { ligado: true, ligado_por: quem, ligado_em: new Date().toISOString(), parado_por_erro: null, so_conferir: !!(opcoes && opcoes.so_conferir) }
      : { ligado: false, desligado_por: quem, desligado_em: new Date().toISOString(), parado_por_erro: null };
    const { data, error } = await sb.from("configuracoes").update({ valor }).eq("chave", "sistema").select();
    if (error || !data || !data.length) {
      avisar("Não consegui " + (ligar ? "ligar" : "parar") + (error ? ": " + error.message : " (rode o 03_modo_automatico.sql no Supabase)."), "erro");
      return false;
    }
    sistemaAtual = valor;
    ouvintesSistema.forEach((f) => f(estadoSistema(sistemaAtual)));
    avisar(ligar ? (valor.so_conferir ? "Automático ligado em SÓ CONFERIR: nada será gravado no VLP." : "Automático ligado. O robô começa em instantes.")
      : "Automático parado.", ligar ? "ok" : "");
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
  // tarefas que o TST pode pedir (as das telas manuais) – mesma lista do 06_perfis.sql
  const TAREFAS_TST = ["reef/buscar", "reef/regerar", "reef/enviar", "reef/lancar", "reef/kemis",
    "automacao/executar", "automacao/ler_arquivos", "automacao/anexar"];
  async function criarTarefa(sistema, acao, parametros) {
    if (bloqueadoLeitura()) throw new Error("perfil Treinamentos");
    if (perfil === "tst" && !TAREFAS_TST.includes(`${sistema}/${acao}`) && bloqueadoNaoAdmin()) throw new Error("perfil TST");
    return comBotaoOcupado(async () => {
      const { data, error } = await sb.from("tarefas").insert({ sistema, acao, parametros: parametros || {} }).select().single();
      if (error) { avisar("Não consegui pedir a tarefa: " + error.message, "erro"); throw error; }
      avisar("Pedido enviado ao robô.", "ok");
      return data;
    });
  }
  async function cancelarTarefa(id) {
    if (bloqueadoLeitura()) return;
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
    if (k === "automacao/executar" || k === "automacao/anexar" || k === "automacao/ativos") return `${r.gravados ?? 0} gravado(s), ${r.pendentes ?? 0} pendente(s), ${r.erros ?? 0} erro(s)`;
    if (k === "automacao/ler_arquivos") return `${r.total ?? 0} PDF(s) lido(s)` + (r.conferir_leitura ? `, ${r.conferir_leitura} para conferir` : "") + " – confira em Certificados (OCR)";
    if (k === "reef/cobrar") return `${r.datas_acertadas ?? 0} data(s) acertada(s), ${r.cobrados ?? 0} cobrado(s); ${r.lidas ?? 0} leram, ${r.nao_lidas ?? 0} não leram`;
    return "";
  }
  function nomeStatus(status) { return NOMES_STATUS[status] || status; }
  function seloStatus(status) { return el("span", { class: "status " + status, text: NOMES_STATUS[status] || status }); }
  const terminou = (t) => t && ["concluida", "erro", "cancelada"].includes(t.status);

  // ------------------------------------------------------------------ andamento em linguagem simples
  // Cada linha do registro do robô vira um passo para quem não é técnico:
  //   etapa (o que está fazendo agora) · conclui (fecha a etapa atual) · contador (atualiza "3 de 12" na etapa)
  //   ok · atencao · erro · info · resumo · fim · fim-erro   — null = linha técnica, não aparece.
  const SISTEMAS = { "SharePoint (Lighthouse)": "SharePoint da Lighthouse", "SHAREPOINT LIGHTHOUSE": "SharePoint da Lighthouse",
    KEMIS: "Kemis", ASURRE: "Asurre", LIGHTHOUSE: "Lighthouse", VLP: "VLP" };
  // nomes em maiúsculas dos cabeçalhos ("SHAREPOINT FRATELLI") viram "SharePoint da Fratelli"
  const nomeSis = (s) => SISTEMAS[s] || (/^[A-ZÇÃÕÉ ]+$/.test(s)
    ? s.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase()).replace(/^Sharepoint (\S+)$/, "SharePoint da $1") : s);
  const pl = (n, um, varios) => `${n} ${Number(n) === 1 ? um : varios}`;
  const lista = (s) => s.replace(/, ([^,]+)$/, " e $1");
  const modo = (s) => (/SÓ CONFERIR/i.test(s) ? " (só conferindo, nada é gravado)" : /GRAVA/i.test(s) ? " e gravando no VLP" : "");
  const R = (tipo, texto) => ({ tipo, texto });
  const REGRAS = [
    // linhas técnicas
    [/^(Leitura de PDF|Microsoft: conta escolhida|\(ATENÇÃO|\.\.\. esperando sair|Dados d[ao] |Fornecedores do VLP atualizados|Mensagem do app: \d+ colaborador)/, () => null],
    // cabeçalhos
    [/^=====\s*(?:Automático|Site):\s*(.+?),\s*cursos de (\S+) a (\S+)\s*[–-]\s*(.+?)\s*=====$/, (m) => R("info", `Procurando cursos de ${m[2]} a ${m[3]} em ${lista(m[1])}${modo(m[4])}.`)],
    [/^=====\s*Anexar (\d+) arquivo\(s\) ao VLP\s*[–-]\s*(.+?)\s*=====$/, (m) => R("info", `Anexando ${pl(m[1], "arquivo", "arquivos")} ao VLP${modo(m[2]).replace(" e gravando no VLP", "")}.`)],
    [/^=====\s*(.+?)\s*=====$/, (m) => R("info", m[1].replace(/\s*[–-]\s*(SÓ CONFERIR.*|GRAVA.*)$/i, (x, y) => modo(y)))],
    [/^===\s*(.+?)\s*===$/, (m) => {
      const t = m[1].replace(/\s*\(.*?\)/g, "").replace(/\s*[–-]\s*curso de .*$/, "").replace(/\s*->\s*/g, " → ");
      const k = /^([A-ZÇÃÕÉ ]+):\s*(.+)$/.exec(t);
      return R("etapa", k ? `${nomeSis(k[1].trim())}: ${k[2]}` : t);
    }],
    [/^Começando:/, () => R("info", "O robô pegou a tarefa.")],
    // entrar nos sistemas
    [/^Entrando no (.+?)\.{3}$/, (m) => R("etapa", `Entrando no ${nomeSis(m[1])}`)],
    [/^(VLP|Kemis|Asurre|SharePoint) ok\.?$/, (m) => R("conclui", `Entrou no ${nomeSis(m[1])}`)],
    [/^Aguardando login no (\S+)|Faça o login ou digite o código/, () => R("login", "Precisa de alguém: faça o login na janela que o robô abriu no computador dele.")],
    // contadores
    [/^Kemis:? página (\d+)\/(\d+)/, (m) => R("contador", `página ${m[1]} de ${m[2]}`)],
    [/^\((\d+)\/(\d+)\)/, (m) => R("contador", `${m[1]} de ${m[2]}`)],
    // Kemis → Apto
    [/^Kemis: aprovados de (\S+) a (\S+?)\.*$/, (m) => R("etapa", `Procurando certificados aprovados no Kemis (${m[1]} a ${m[2]})`)],
    [/^(\d+) aprovado\(s\) – conferindo (\d+) no VLP(?: \((\d+) já estavam Apto hoje\))?/, (m) => R("etapa", `Conferindo ${pl(m[2], "certificado", "certificados")} no VLP`)],
    [/^(\d+) certificado\(s\) novo\(s\) – passando para Apto/, (m) => R("etapa", `Passando ${pl(m[1], "colaborador", "colaboradores")} para Apto no VLP`)],
    [/^(.+?) – (NR-[\w/-]+) \([\d/]+\): Atualizada para Apto.*?válido até ([\d/]+)/, (m) => R("ok", `${m[1]} — ${m[2]} agora está Apto (válido até ${m[3]})`)],
    [/^Kemis: (\d+) aprovado\(s\), (\d+) atualizado\(s\) para Apto, (\d+) sem certificado/, (m) => R("resumo", `${pl(m[2], "passou", "passaram")} para Apto · ${m[3]} ainda sem certificado · ${pl(m[1], "aprovado", "aprovados")} no Kemis`)],
    [/^Resultado: (?:\d+ linha\(s\), )?(\d+) gravado\(s\) no VLP, (\d+) pendente\(s\), (\d+) erro\(s\)/, (m) => R("resumo", `${pl(m[1], "gravado", "gravados")} no VLP · ${m[2]} para conferir · ${pl(m[3], "erro", "erros")}`)],
    // automação
    [/^(.+?) \((.+?)\): colaborador desligado em ([\d/]+)/, (m) => R("atencao", `${m[1]} (${m[2]}) foi desligado em ${m[3]}; nada foi criado.`)],
    [/^Nome '(.+?)' não existe no VLP/, (m) => R("atencao", `${m[1]} não foi achado no VLP; confira o nome.`)],
    [/^Cache de datas/, () => null],
    [/^(.+?) \((.+?)\): (\d+\/\d+) (.+?) -> (.+?)(?: \((.+)\))?$/, (m) => R("ok", `${m[1]} — ${m[2]}: passou de ${m[4]} para ${m[5]}${m[6] ? ` (${m[6]})` : ""}`)],
    [/^(.+?) \((.+?)\): criada (\S+)/, (m) => R("ok", `${m[1]} — solicitação ${m[3]} criada (${m[2]})`)],
    [/^(.+?) – (NR-[\w/-]+): criada (\S+)/, (m) => R("ok", `${m[1]} — solicitação ${m[3]} criada (${m[2]})`)],
    [/^(.+?) – (NR-[\w/-]+): Já fez o curso/, (m) => R("info", `${m[1]} já tinha feito o ${m[2]}.`)],
    [/^Conferindo (\d+) arquivo\(s\) do fornecedor/, (m) => R("etapa", `Conferindo ${pl(m[1], "documento", "documentos")} dos fornecedores`)],
    [/^Fornecedor x VLP: (\d+)/, (m) => R("info", m[1] === "0" ? "Todo documento dos fornecedores já tem solicitação no VLP."
      : `${pl(m[1], "pessoa tem", "pessoas têm")} documento do fornecedor e ainda sem solicitação no VLP.`)],
    [/^(.+?) pendentes no VLP(?: \((.+?)\))?: (\d+)$/, (m) => R("info", `${m[3]} de ${m[1]} pendentes no VLP${m[2] ? ` (${nomeSis(m[2])})` : ""}.`)],
    [/^(.+?) pendentes no VLP: (\d+)\s*\|\s*(.+?) aprovados no Asurre: (\d+)/, (m) => R("info", `${m[2]} de ${m[1]} pendentes no VLP · ${m[4]} de ${m[3]} aprovados no Asurre.`)],
    [/^VLP: (\d+) solicitação\(ões\) de (.+?) Em andamento/, (m) => R("info", `${pl(m[1], "solicitação", "solicitações")} de ${m[2]} em aberto no VLP.`)],
    [/^(\d+) registros lidos do Asurre/, (m) => R("info", `${pl(m[1], "registro lido", "registros lidos")} no Asurre.`)],
    [/^(\d+) PDFs encontrados no SharePoint/, (m) => R("info", `${pl(m[1], "arquivo achado", "arquivos achados")} no SharePoint.`)],
    [/^(\d+) aprovados de (.+?) no período/, (m) => R("info", `${pl(m[1], "aprovado", "aprovados")} de ${m[2]} no período.`)],
    [/^(\d+) inscrito\(s\) com data/, (m) => R("info", `${pl(m[1], "inscrito", "inscritos")} com data marcada.`)],
    [/^Lendo (\d+) PDF/, (m) => R("etapa", `Lendo ${pl(m[1], "arquivo", "arquivos")}`)],
    [/^\d+ (.+?\.pdf): (.+)$/i, (m) => R("info", m[2])],
    [/^Leitura pronta: (\d+)/, (m) => R("ok", `${pl(m[1], "arquivo lido", "arquivos lidos")}. Confira na tela e clique em Enviar para o VLP.`)],
    // REEF
    [/^Baixando relatório "(.+?)"/, (m) => R("etapa", `Baixando o relatório "${m[1]}" do VLP`)],
    [/^Kemis: conferindo (\d+) colaborador/, (m) => R("etapa", `Conferindo ${pl(m[1], "colaborador", "colaboradores")} no Kemis`)],
    [/^(.+?): Kemis: (.+)$/, (m) => R("info", `${m[1]}: ${m[2]}`)],
    [/^Preenchendo o formulário/, () => R("etapa", "Preenchendo o formulário da REEF")],
    [/^Gerando relatório/, () => R("etapa", "Montando o relatório")],
    [/^Pronto: (\d+) no formulário, (\d+) retirados/, (m) => R("resumo", `${m[1]} no formulário · ${pl(m[2], "retirado", "retirados")}`)],
    [/^Enviando o formulário por e-mail/, () => R("etapa", "Enviando o formulário por e-mail para a REEF")],
    [/^Enviando pelo Outlook/, () => R("info", "Usando o Outlook deste computador.")],
    [/^Gmail bloqueado/, () => R("info", "O Gmail está bloqueado na rede; vai pelo Outlook.")],
    [/^E-mail enviado/, () => R("ok", "E-mail enviado para a REEF")],
    [/^Criando as solicitações/, () => R("etapa", "Criando as solicitações no VLP")],
    [/^Mensagem do app criada: "(.+?)"\. Adicionando (\d+)/, (m) => R("etapa", `Preparando a mensagem "${m[1]}" no app para ${pl(m[2], "pessoa", "pessoas")}`)],
    [/^Mensagem do app ENVIADA/, () => R("ok", "Mensagem enviada no app")],
    [/^Mensagem (?:do app )?enviada para (\d+)/, (m) => R("ok", `${pl(m[1], "pessoa recebeu", "pessoas receberam")} a mensagem`)],
    [/^Mensagem "(.+?)" de (\S+): (\d+) de (\d+) leram/, (m) => R("info", `"${m[1]}" (${m[2]}): ${m[3]} de ${m[4]} leram.`)],
    [/^Prazo REEF: solicitações Em andamento/, () => R("etapa", "Procurando solicitações da REEF em andamento")],
    [/^(\d+) solicitação\(ões\) REEF Em andamento/, (m) => R("info", `${pl(m[1], "solicitação", "solicitações")} da REEF em andamento.`)],
    [/^Cobrando (\d+) colaborador\(es\) pelo app/, (m) => R("etapa", `Cobrando ${pl(m[1], "pessoa", "pessoas")} pelo app`)],
    [/^Prazo REEF: (.+)$/, (m) => R("resumo", m[1].replace(/\(s\)|\(ões\)/g, ""))],
    // fim, erros e avisos
    [/^Concluída\.?$/, () => R("fim", "Pronto, tarefa terminada.")],
    [/^Terminou com erro/, () => R("fim-erro", "A tarefa parou por causa de um erro.")],
    [/^ERRO:?\s*(.+)$/, (m) => R("erro", m[1])],
    [/^AVISO:?\s*(.+)$/, (m) => R("atencao", m[1])],
  ];
  function traduzirLog(bruta) {
    const t = String(bruta || "").split("\n").map((s) => s.trim()).find(Boolean);
    if (!t) return null;
    for (const [re, fazer] of REGRAS) {
      const m = re.exec(t);
      if (m) return fazer(m);
    }
    return R(/ERRO/.test(t) ? "erro" : "info", t);
  }

  /**
   * Quadro de uma tarefa: situação, barra de progresso, botão Cancelar e o andamento ao vivo.
   * opcoes.resumo(tarefa) -> lista de [texto, valor, classe] para os "chips" do resumo.
   * opcoes.aoTerminar(tarefa) é chamado quando ela termina.
   * opcoes.semLog: não mostra o andamento do robô linha a linha (só situação, barra e resumo).
   */
  function QuadroTarefa(container, opcoes) {
    opcoes = opcoes || {};
    const semLog = !!opcoes.semLog;
    const titulo = el("span", { class: "titulo" });
    const selo = el("span");
    const quando = el("span", { class: "quando" });
    const btCancelar = el("button", { class: "bt pequeno linha so-editor", type: "button", hidden: true }, icone("fechar"), "Cancelar");
    const barra = el("div");
    const resumo = el("div", { class: "resumo", hidden: true });
    const consoleEl = el("div", { class: "console", role: "log", "aria-live": "off", tabindex: "0" });
    // andamento para leigos: "o que está fazendo agora" + lista de passos; o registro técnico fica guardado num "ver mais"
    const agoraTxt = el("span", { class: "passo-agora-txt" }), agoraConta = el("span", { class: "conta" });
    const agoraEl = el("p", { class: "passo-agora", "aria-live": "polite", hidden: true }, agoraTxt, agoraConta);
    const passosEl = el("ol", { class: "passos", tabindex: "0", "aria-label": "O que o robô fez" });
    const andamento = el("div", { class: "andamento" }, agoraEl, passosEl,
      el("details", { class: "tecnico" }, el("summary", { text: "Ver registro técnico" }), consoleEl));
    const caixa = el("section", { class: "tarefa", hidden: true },
      el("div", { class: "tarefa-cab" }, titulo, selo, quando, btCancelar),
      el("div", { class: "barra" }, barra), resumo, ...(semLog ? [] : [andamento]));
    container.append(caixa);

    let atual = null, canal = null, timer = null, ultimoLog = 0, avisouFim = false;
    let etapa = null, ultimoTexto = "", esperandoLogin = false;

    function linha(texto, em, classe) {
      const perto = consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 40;
      consoleEl.append(el("span", { class: "h", text: hora(em) + "  " }), el("span", { class: classe || "", text: texto + "\n" }));
      if (perto) consoleEl.scrollTop = consoleEl.scrollHeight;
      passo(texto, em);
    }
    function item(classe, texto, em) {
      const perto = passosEl.scrollHeight - passosEl.scrollTop - passosEl.clientHeight < 40;
      const li = el("li", { class: "passo " + classe },
        el("span", { class: "passo-txt", text: texto }), el("span", { class: "conta" }), el("time", { class: "passo-hora", text: hora(em) }));
      passosEl.append(li);
      if (perto) passosEl.scrollTop = passosEl.scrollHeight;
      return li;
    }
    function fecharEtapa(estado) {
      if (!etapa) return;
      etapa.classList.replace("p-atual", estado);
      etapa.querySelector(".conta").textContent = "";
      etapa = null;
    }
    function mostrarAgora() {
      const rodando = atual && !terminou(atual);
      agoraEl.hidden = !rodando;
      if (!rodando) return;
      agoraEl.classList.toggle("p-atencao", esperandoLogin);
      agoraTxt.textContent = esperandoLogin ? "Esperando alguém fazer o login na janela do robô"
        : etapa ? etapa.querySelector(".passo-txt").textContent
        : atual.status === "pendente" ? "Na fila, esperando o robô" : "Começando…";
      agoraConta.textContent = !esperandoLogin && etapa ? etapa.querySelector(".conta").textContent : "";
    }
    function passo(bruta, em) {
      const p = traduzirLog(bruta);
      if (!p) return;
      if (p.tipo === "contador") {
        if (etapa) etapa.querySelector(".conta").textContent = p.texto;
        return mostrarAgora();
      }
      if (p.texto === ultimoTexto) return;            // o robô às vezes repete o mesmo aviso
      ultimoTexto = p.texto;
      if (p.tipo === "login") { esperandoLogin = true; item("p-atencao", p.texto, em); return mostrarAgora(); }
      if (p.tipo === "conclui" || p.tipo === "etapa") esperandoLogin = false;
      if (p.tipo === "conclui") {
        if (etapa) { etapa.querySelector(".passo-txt").textContent = p.texto; fecharEtapa("p-ok"); }
        else item("p-ok", p.texto, em);
      } else if (p.tipo === "etapa") {
        fecharEtapa("p-ok");
        const acabou = terminou(atual);
        const li = item("p-etapa " + (acabou ? "p-ok" : "p-atual"), p.texto, em);
        if (!acabou) etapa = li;
      } else {
        if (p.tipo === "fim") fecharEtapa("p-ok");
        if (p.tipo === "fim-erro") fecharEtapa("p-erro");
        item("p-" + p.tipo, p.texto, em);
      }
      mostrarAgora();
    }
    function desenhar(t) {
      atual = t;
      caixa.hidden = false;
      titulo.textContent = nomeAcao(t) + (t.automatica ? " (automático)" : "");
      selo.replaceChildren(seloStatus(t.status));
      quando.textContent = `pedido ${dataHora(t.criado_em)} por ${t.criado_por_email || "—"}` + (t.terminado_em ? `, terminou ${dataHora(t.terminado_em)}` : "");
      btCancelar.hidden = terminou(t) || t.cancelar;
      const p = t.progresso;
      barra.style.width = terminou(t) ? "100%" : (p && p.total ? Math.round((100 * p.atual) / p.total) + "%" : (t.status === "rodando" ? "4%" : "0"));
      const chips = opcoes.resumo && t.resumo ? opcoes.resumo(t) : [];
      if (t.status === "cancelada") chips.unshift(["Cancelada", t.erro || "pelo site", "atencao"]);
      else if (t.erro) chips.unshift(["Erro", t.erro, "erro"]);
      if (t.status === "pendente") chips.unshift(["Na fila", "esperando o robô", "atencao"]);
      resumo.hidden = !chips.length;
      resumo.replaceChildren(...chips.map(([k, v, c]) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }))));
      if (terminou(t)) fecharEtapa(t.status === "erro" ? "p-erro" : "p-ok");
      mostrarAgora();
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
      if (!id || semLog) return Promise.resolve();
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
      if (!atual || !(await confirmar({
        titulo: "Cancelar esta tarefa?",
        texto: "O robô para no próximo passo. O que já foi gravado no VLP continua gravado.",
        confirmar: "Cancelar tarefa", cancelar: "Continuar rodando", perigo: true, icone: "fechar",
      }))) return;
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
        passosEl.replaceChildren();
        etapa = null; ultimoTexto = ""; esperandoLogin = false;
        desenhar(t);
        await buscarLogs();
        if (terminou(t)) return;
        canal = sb.channel("tarefa-" + t.id);
        if (!semLog) canal = canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "tarefa_logs", filter: "tarefa_id=eq." + t.id }, (p) => {
          if (p.new.id > ultimoLog) { ultimoLog = p.new.id; linha(p.new.linha, p.new.em, /ERRO/.test(p.new.linha) ? "e" : ""); }
        });
        canal = canal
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
        tr.append(el("td", { class: [c.num ? "num" : (c.nw ? "nw" : ""), c.classe || ""].join(" ").trim() }, v instanceof Node ? v : (v === null || v === undefined ? "" : String(v))));
      }
      if (extraLinha) extraLinha(tr, l);
      corpo.append(tr);
    }
    container.replaceChildren(el("table", {},
      el("thead", {}, el("tr", {}, ...colunas.map((c) => el("th", { scope: "col", text: c.titulo })))), corpo));
  }
  // regra do SMS: colaborador desligado não aparece (linhas antigas gravadas antes da regra também somem).
  // Exceção: arquivos enviados à mão (origem "Arquivo") – quem enviou precisa ver o retorno.
  function ehDesligado(l) {
    if (!l) return false;
    if (l.origem !== "Arquivo" && /^(Desligado|Colaborador desligado)/.test(l.acao || "")) return true;
    if (/^Desligado/.test(l.motivo || "")) return true;                 // busca da REEF
    if (/^DESLIGADO/.test(l.sit_colab || "")) return true;              // Normativas (Kemis)
    if (/^Desligado/.test(l.situacao || "")) return true;
    return false;
  }
  // tira as linhas de desligados E todas as outras linhas da mesma pessoa (ex.: um "Conferir" de quem é desligado)
  function semDesligados(linhas) {
    const chave = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
    const fora = new Set(linhas.filter(ehDesligado).map((l) => chave(l.nome)).filter(Boolean));
    return linhas.filter((l) => !ehDesligado(l) && !(l.origem !== "Arquivo" && fora.has(chave(l.nome))));
  }
  async function linhasDe(tabelaNome, tarefaId, ordem) {
    const { data, error } = await sb.from(tabelaNome).select("*").eq("tarefa_id", tarefaId).order(ordem || "id").limit(5000);
    if (error) avisar(error.message, "erro");
    return semDesligados(data || []);
  }

  // ------------------------------------------------------------------ arquivos e configurações
  async function baixar(caminho) {
    const { data, error } = await sb.storage.from("arquivos").createSignedUrl(caminho, 120, { download: true });
    if (error) return avisar("Não consegui baixar: " + error.message, "erro");
    const a = el("a", { href: data.signedUrl, rel: "noopener" });
    document.body.append(a); a.click(); a.remove();
  }
  // ícone do conjunto (desenhos em tokens.css, seção 4); sempre decorativo, ao lado de um texto
  function icone(nome) {
    return el("span", { class: "icone i-" + nome, "aria-hidden": "true" });
  }
  function botoesArquivos(arquivos) {
    return (arquivos || []).map((a) => el("button", { class: "bt pequeno linha", type: "button", onclick: () => baixar(a.caminho) }, icone("baixar"), a.nome));
  }
  async function lerConfig(chave) {
    const { data } = await sb.from("configuracoes").select("valor,atualizado_em,atualizado_por").eq("chave", chave).maybeSingle();
    return data || { valor: {} };
  }
  async function salvarConfig(chave, valor) {
    if (bloqueadoNaoAdmin()) return false;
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

  // ------------------------------------------------------------------ linha do dia (horário de trabalho; cresce se precisar)
  /**
   * Desenha em `caixa` as tarefas de hoje, uma raia por rotina (REEF, Kemis, Automação), com a próxima execução.
   * Busca sozinha as configurações, o estado do automático e a agenda do robô. Devolve { atualizar() }.
   */
  function linhaDoDia(caixa) {
    const NOME_SIT = { concluida: "concluída", erro: "erro", cancelada: "cancelada", rodando: "rodando", pendente: "na fila" };
    let confs = {}, agenda = {}, ligado = false, deHoje = [];
    const horaDe = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const fracao = (d) => (d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60) / 1440;
    function proxIntervalo(chave, minutos) {
      if (!ligado) return null;
      const ult = agenda[chave], agora = new Date();
      if (!ult) return agora;
      const prox = new Date(new Date(ult).getTime() + Math.max(minutos || 30, 10) * 60000);
      return prox <= agora ? agora : prox;
    }
    function proxBusca(hora) {
      if (!ligado) return null;
      const [h, m] = String(hora || "07:00").split(":").map(Number);
      const alvo = new Date(); alvo.setHours(h || 0, m || 0, 0, 0);
      if (agenda.reef_busca_dia === isoLocal(new Date())) { alvo.setDate(alvo.getDate() + 1); return alvo; }
      return alvo <= new Date() ? new Date() : alvo;
    }
    // semanal (Ativos sem CBSP/T-HUET): dia 1 = segunda ... 7 = domingo; "ativos_semana" = semana ISO já feita
    function semanaIso(d) {
      const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
      const ini = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
      return `${t.getUTCFullYear()}-S${pad(Math.ceil(((t - ini) / 86400000 + 1) / 7))}`;
    }
    function proxSemanal(dia, hora) {
      if (!ligado) return null;
      const [h, m] = String(hora || "06:00").split(":").map(Number);
      const agora = new Date();
      const alvo = new Date(agora); alvo.setHours(h || 0, m || 0, 0, 0);
      alvo.setDate(alvo.getDate() - ((agora.getDay() || 7) - (dia || 1)));
      if (agenda.ativos_semana === semanaIso(agora) || (agenda.ativos_semana === undefined && alvo <= agora)) alvo.setDate(alvo.getDate() + 7);
      return alvo <= agora ? agora : alvo;
    }
    function textoProx(d) {
      if (!d) return "—";
      const agora = new Date();
      const min = Math.round((d - agora) / 60000);
      if (min < 1) return "em instantes";
      if (min < 60) return `em ${min} min`;
      if (isoLocal(d) === isoLocal(agora)) return `às ${horaDe(d)}`;
      const amanha = new Date(agora); amanha.setDate(amanha.getDate() + 1);
      if (isoLocal(d) === isoLocal(amanha)) return `amanhã às ${horaDe(d)}`;
      return `${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${horaDe(d)}`;
    }
    const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    // o que a marca significa: erro da tarefa, tarefa com colaborador que deu erro, ou tudo certo
    const tipo = (t) => (t.status === "erro" ? "erro" : t.status === "concluida" && ((t.resumo || {}).erros || 0) > 0 ? "atencao"
      : t.status === "concluida" ? "ok" : t.status);
    // junta em grupos as tarefas do mesmo tipo que ficaram perto uma da outra (até `folga` minutos)
    // (com `todas`, uma tarefa de outro tipo no meio também quebra o grupo)
    function agrupar(lista, folga, tipoGrupo, todas) {
      const grupos = [];
      let aberto = false;
      for (const t of todas || lista) {
        if (todas && tipo(t) !== tipoGrupo) { aberto = false; continue; }
        const d = new Date(t.criado_em), g = grupos[grupos.length - 1];
        if (aberto && g && (d - g.fim) / 60000 <= folga) { g.fim = d; g.itens.push(t); } else grupos.push({ ini: d, fim: d, itens: [t] });
        aberto = true;
      }
      return grupos;
    }
    function desenhar() {
      const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {}, at = confs.ativos_auto || {};
      const agora = new Date();
      const raias = [
        { rotulo: "REEF", inc: b.ligado !== false, prox: proxBusca(b.hora), min: 90, de: (t) => t.sistema === "reef" && t.acao !== "kemis" },
        { rotulo: "Normativas", inc: k.ligado !== false, prox: proxIntervalo("reef_kemis", k.minutos), min: k.minutos || 30, de: (t) => t.sistema === "reef" && t.acao === "kemis" },
        { rotulo: "Externos", inc: a.ligado !== false, prox: proxIntervalo("automacao", a.minutos), min: a.minutos || 30, de: (t) => t.sistema === "automacao" && t.acao !== "ativos" },
        { rotulo: "Ativos", inc: at.ligado !== false, prox: proxSemanal(at.dia || 1, at.hora || "06:00"), min: 90, de: (t) => t.sistema === "automacao" && t.acao === "ativos" },
      ];
      // janela do dia: o horário de trabalho (06h–18h), aumentando se houver tarefa ou próxima execução fora dele
      const horasHoje = deHoje.map((t) => new Date(t.criado_em).getHours())
        .concat(raias.map((r) => r.inc && r.prox && isoLocal(r.prox) === isoLocal(agora) ? r.prox.getHours() + 1 : 6), [agora.getHours() + 1]);
      let h0 = Math.min(6, ...horasHoje), h1 = Math.min(24, Math.max(18, ...horasHoje.map((h) => h + 1)));
      if ((h1 - h0) % 2) h0 = Math.max(0, h0 - 1);
      const passo = h1 - h0 > 14 ? 3 : 2;
      const pos = (d) => Math.min(1, Math.max(0, (fracao(d) * 24 - h0) / (h1 - h0)));
      caixa.style.setProperty("--agora", pos(agora).toFixed(4));
      const horas = [];
      for (let h = h0; h <= h1; h += passo) horas.push(h);
      if (horas[horas.length - 1] !== h1) horas.push(h1);
      const escala = el("div", { class: "dia-escala", "aria-hidden": "true" },
        el("span"),
        el("div", { class: "dia-horas" },
          ...horas.map((h) => el("span", { class: "dia-hora", style: `--x:${(h - h0) / (h1 - h0)}`, text: pad(h) + "h" })),
          el("span", { class: "dia-agora", text: "agora " + horaDe(agora) })),
        el("span", { class: "dia-prox dia-cab", text: "Hoje / próxima" }));

      const linhas = raias.map((r) => {
        const tarefas = deHoje.filter(r.de);
        const conta = { ok: 0, erro: 0, atencao: 0 };
        tarefas.forEach((t) => { const c = tipo(t); conta[c] = (conta[c] || 0) + 1; });
        const trilha = el("div", { class: "trilha" });
        // execuções sem problema: uma faixa verde para cada sequência
        for (const g of agrupar(null, Math.max(75, r.min * 1.6), "ok", tarefas)) {
          const x = pos(g.ini), w = Math.max(pos(g.fim) - x, 0);
          const n = g.itens.length;
          const faixa = el("span", { class: "dia-faixa" + (n === 1 ? " sozinha" : ""), style: `--x:${x.toFixed(4)};--w:${w.toFixed(4)}`, "aria-hidden": "true" },
            n > 1 && w > 0.1 ? el("span", { text: (w > 0.22 && r.min < 90 ? `a cada ${r.min} min · ` : "") + `${n} ok` }) : null);
          dica(faixa, n === 1 ? `Concluída às ${horaDe(g.ini)}` : `${n} concluídas sem problema, de ${horaDe(g.ini)} a ${horaDe(g.fim)}`, { semFoco: true });
          trilha.append(faixa);
        }
        // erros e pendências: marca com o número; clique abre a tarefa no Acompanhamento
        for (const c of ["atencao", "erro"]) {
          for (const g of agrupar(tarefas.filter((t) => tipo(t) === c), 20)) {
            const n = g.itens.length, ult = g.itens[n - 1];
            const txt = c === "erro"
              ? `${plural(n, "tarefa terminou com erro", "tarefas terminaram com erro")} às ${horaDe(g.ini)}${n > 1 ? "–" + horaDe(g.fim) : ""}`
              : `${plural(n, "tarefa concluiu", "tarefas concluíram")} com colaborador com erro às ${horaDe(g.ini)}${n > 1 ? "–" + horaDe(g.fim) : ""}`;
            const m = el("a", { class: "dia-alerta " + c, href: "acompanhamento.html#tarefa=" + encodeURIComponent(ult.id), style: `--x:${pos(g.ini).toFixed(4)}`,
              "aria-label": `${r.rotulo}: ${txt}. Abrir a tarefa.` }, c === "erro" && n === 1 ? el("span", { class: "dia-x", "aria-hidden": "true" }) : String(n));
            dica(m, txt + " – clique para ver", { semFoco: true });
            trilha.append(m);
          }
        }
        // rodando agora / na fila / canceladas
        for (const t of tarefas.filter((t) => ["rodando", "pendente", "cancelada"].includes(t.status))) {
          const m = el("span", { class: "marca-dia " + t.status, style: `--x:${pos(new Date(t.criado_em)).toFixed(4)}`, "aria-hidden": "true" });
          dica(m, `${nomeAcao(t)}: ${NOME_SIT[t.status] || t.status} às ${horaDe(new Date(t.criado_em))}`, { semFoco: true });
          trilha.append(m);
        }
        const prox = r.inc ? r.prox : null;
        if (prox && isoLocal(prox) === isoLocal(agora)) {
          const m = el("span", { class: "marca-dia futura", style: `--x:${pos(prox).toFixed(4)}`, "aria-hidden": "true" });
          dica(m, `Próxima ${r.rotulo}: ${textoProx(prox)}`, { semFoco: true });
          trilha.append(m);
        }
        const partes = [];
        if (conta.ok) partes.push(el("span", { class: "ok", text: `${conta.ok} ok` }));
        if (conta.atencao) partes.push(el("span", { class: "atencao", text: plural(conta.atencao, "parcial", "parciais") }));
        if (conta.erro) partes.push(el("span", { class: "erro", text: plural(conta.erro, "erro", "erros") }));
        if (!tarefas.length) partes.push(el("span", { text: "nada hoje" }));
        else if (!partes.length) partes.push(el("span", { text: plural(tarefas.length, "tarefa", "tarefas") }));
        const quando = !r.inc ? "fora do automático" : (prox ? textoProx(prox) : "desligado");
        const resumoTxt = partes.map((p) => p.textContent).join(", ");
        return el("div", { class: "dia-raia" + (r.inc ? "" : " fora") },
          el("span", { class: "dia-rotulo", text: r.rotulo }),
          trilha,
          el("span", { class: "dia-prox", "aria-hidden": "true" },
            el("span", { class: "dia-conta" }, ...partes.flatMap((p, i) => (i ? [" · ", p] : [p]))),
            el("span", { class: "dia-quando", text: quando })),
          el("span", { class: "so-leitor", text: `${r.rotulo}: hoje ${resumoTxt}; próxima: ${quando}.` }));
      });
      const legenda = el("div", { class: "legenda dia-legenda", "aria-hidden": "true" },
        el("span", { class: "dia-leg faixa", text: "rodou sem problema" }),
        el("span", { class: "dia-leg erro", text: "erro (clique abre a tarefa)" }),
        el("span", { class: "dia-leg atencao", text: "parcial: concluiu, mas algum colaborador deu erro" }),
        el("span", { class: "dia-leg rodando", text: "rodando" }),
        el("span", { class: "dia-leg futura", text: "próxima" }),
        el("span", { class: "dia-leg passado", text: "já passou" }));
      caixa.replaceChildren(escala, ...linhas, legenda);
    }
    async function atualizar() {
      const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
      const [c, t] = await Promise.all([
        sb.from("configuracoes").select("chave,valor").in("chave", ["reef_auto_busca", "reef_auto_kemis", "automacao_auto", "ativos_auto"]),
        sb.from("tarefas").select("id,sistema,acao,status,criado_em,automatica,resumo").gte("criado_em", inicio.toISOString())
          .order("criado_em", { ascending: true }).limit(500),
      ]);
      confs = {};
      for (const x of c.data || []) confs[x.chave] = x.valor || {};
      deHoje = t.data || [];
      desenhar();
    }
    vigiarRobo((info) => { agenda = (info.r && info.r.info && info.r.info.agenda) || {}; desenhar(); });
    vigiarSistema((e) => { ligado = e.estado === "ligado"; desenhar(); });
    atualizar();
    setInterval(desenhar, 30000);   // a agulha anda
    return { atualizar };
  }

  /** Aviso de "login não liberado": mostra QUEM está logado (o navegador guarda o último login)
   *  e dá o botão para sair e entrar com outra conta. Se a checagem falhou, mostra o erro. */
  function semAcesso(s, erro, classe) {
    const email = (s && s.user && s.user.email) || "(sem e-mail)";
    const texto = erro
      ? `Não consegui conferir o seu acesso (${erro.message || erro}). Tente sair e entrar de novo.`
      : `O login ${email} ainda não foi liberado para o SMS Web. Peça para incluir esse e-mail na tabela "membros" do Supabase, ou saia e entre com outra conta.`;
    const btn = el("button", { type: "button", class: "btn", text: "Sair e entrar com outra conta" });
    btn.addEventListener("click", sair);
    return el("div", { class: classe }, el("p", { text: texto }), btn);
  }

  async function iniciarPagina(ativo) {
    if (!sb) { location.replace("index.html"); return null; }
    const s = await exigirLogin();
    if (await precisoTrocarSenha()) { location.replace("index.html#trocar-senha"); return null; }
    const { data: membro, error } = await sb.rpc("eh_membro");
    if (!membro) {
      document.body.replaceChildren(el("div", { class: "pagina" }, semAcesso(s, error, "aviso erro")));
      return null;
    }
    await carregarPerfil();
    // cada perfil só abre as telas dele; o resto manda para o Acompanhamento
    if (!podeAbrir(ativo)) { location.replace("acompanhamento.html"); return null; }
    montarTopo(ativo, s);
    return s;
  }

  // ------------------------------------------------------------------ carrossel
  /**
   * Transforma um .carrossel-trilho (cartões lado a lado) em carrossel: rola de lado com setas e pontos.
   * Cada ponto leva o nome do <legend> do cartão. Se tudo couber na tela, setas e pontos somem.
   */
  function carrossel(trilho) {
    if (trilho.dataset.carrossel) return;
    trilho.dataset.carrossel = "1";
    const cartoes = [...trilho.children];
    const ant = el("button", { type: "button", class: "carrossel-seta ant", "aria-label": "Anterior" });
    const prox = el("button", { type: "button", class: "carrossel-seta prox", "aria-label": "Próximo" });
    const janela = el("div", { class: "carrossel-janela" });
    const caixa = el("div", { class: "carrossel" }, janela);
    trilho.replaceWith(caixa);
    janela.append(ant, trilho, prox);
    const pontos = cartoes.map((c, i) => {
      const nome = ((c.querySelector("legend") || {}).textContent || `Item ${i + 1}`).trim();
      return el("button", { type: "button", title: nome, "aria-label": nome, onclick: () => ir(i) });
    });
    caixa.append(el("div", { class: "carrossel-pontos", role: "group", "aria-label": "Ir para" }, pontos));
    const passo = () => (cartoes.length > 1 ? cartoes[1].offsetLeft - cartoes[0].offsetLeft : trilho.clientWidth) || 1;
    const ir = (i) => trilho.scrollTo({ left: cartoes[i].offsetLeft - cartoes[0].offsetLeft, behavior: "smooth" });
    function atualizar() {
      const p = passo();
      const max = trilho.scrollWidth - trilho.clientWidth;
      const primeiro = Math.round(trilho.scrollLeft / p);
      const cabem = Math.max(1, Math.floor((trilho.clientWidth + 8) / p));
      ant.disabled = trilho.scrollLeft <= 2;
      prox.disabled = trilho.scrollLeft >= max - 2;
      caixa.classList.toggle("cabe-tudo", max <= 2);
      pontos.forEach((b, k) => {
        const visivel = k >= primeiro && k < primeiro + cabem || (prox.disabled && k >= cartoes.length - cabem);
        b.classList.toggle("ativo", visivel);
        b.setAttribute("aria-current", visivel ? "true" : "false");
      });
    }
    ant.addEventListener("click", () => trilho.scrollBy({ left: -passo(), behavior: "smooth" }));
    prox.addEventListener("click", () => trilho.scrollBy({ left: passo(), behavior: "smooth" }));
    let quadro = 0;
    trilho.addEventListener("scroll", () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(atualizar); }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(atualizar).observe(trilho);
    atualizar();
  }
  document.querySelectorAll(".carrossel-trilho").forEach(carrossel);

  window.SMS = {
    sb, configurado, el, $, avisar, dataHora, hora, isoLocal, haQuanto, sessao, exigirLogin, sair, precisoTrocarSenha, semAcesso, iniciarPagina, carregarPerfil, soLeitura,
    ehAdmin, nomePerfil, podeAbrir, ehDesligado, semDesligados,
    vigiarRobo, vigiarSistema, ligarSistema, estadoSistema, criarTarefa, cancelarTarefa, ultimaTarefa, listarTarefas, nomeAcao, nomeStatus, seloStatus, terminou, resumoCurto,
    QuadroTarefa, linhaDoDia, tabela, linhasDe, baixar, botoesArquivos, lerConfig, salvarConfig, abas, icone, comBotaoOcupado, confirmar, dica, carrossel,
  };
})();
