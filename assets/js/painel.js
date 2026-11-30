/* SMS Web – login e Painel (index.html): Iniciar / Parar, o que roda sozinho e configurações */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const CURSOS = ["NR-12", "NR-20/26", "NR-11/17"];

  const telaLogin = $("#tela-login");
  const telaPainel = $("#tela-painel");
  const querNovaSenha = /type=(recovery|invite)/.test(location.hash);

  let confs = {};          // chave -> valor
  let agenda = {};         // robo_status.info.agenda
  let chaveRobo = null;    // robo_status.info.chave = { id, jwk } (chave PÚBLICA do robô)
  let sistemaLigado = false;
  const ACESSOS = [["vlp", "VLP"], ["kemis", "Kemis"], ["asurre", "Asurre"], ["microsoft", "Conta Microsoft"], ["gmail", "Gmail"]];

  // ================================================================== login
  function mostrarLogin(novaSenha) {
    telaPainel.hidden = true;
    telaLogin.hidden = false;
    $("#form-login").hidden = !!novaSenha;
    $("#form-nova-senha").hidden = !novaSenha;
  }

  async function iniciar() {
    if (!sb) {
      telaLogin.hidden = false;
      $("#form-login").hidden = true;
      $("#sem-config").hidden = false;
      return;
    }
    sb.auth.onAuthStateChange((evento) => {
      if (evento === "PASSWORD_RECOVERY") mostrarLogin(true);
    });
    const s = await SMS.sessao();
    if (s && querNovaSenha) return mostrarLogin(true);
    if (!s) return mostrarLogin(false);
    abrirPainel();
  }

  $("#form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const bt = $("#bt-entrar");
    bt.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: $("#login-email").value.trim(), password: $("#login-senha").value });
    bt.disabled = false;
    if (error) return avisar(/invalid/i.test(error.message) ? "E-mail ou senha incorretos." : error.message, "erro");
    $("#login-senha").value = "";
    abrirPainel();
  });

  $("#bt-esqueci").addEventListener("click", async () => {
    const email = $("#login-email").value.trim();
    if (!email) return avisar("Digite o seu e-mail primeiro.", "erro");
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    avisar(error ? error.message : "Se o e-mail estiver cadastrado, chega um link para criar uma senha nova.", error ? "erro" : "ok");
  });

  $("#form-nova-senha").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("#nova-senha").value, b = $("#nova-senha2").value;
    if (a !== b) return avisar("As senhas não são iguais.", "erro");
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return avisar(error.message, "erro");
    history.replaceState(null, "", location.pathname);
    avisar("Senha salva.", "ok");
    abrirPainel();
  });

  // ================================================================== painel
  async function abrirPainel() {
    telaLogin.hidden = true;
    const s = await SMS.iniciarPagina("painel");
    if (!s) return;
    telaPainel.hidden = false;

    SMS.vigiarRobo((info) => {
      $("#robo-grande").className = "robo-grande " + info.estado;
      $("#robo-texto").textContent = info.texto;
      $("#robo-detalhe").textContent = info.detalhe + (info.r ? ` (versão ${info.r.versao || "?"}, sinal ${SMS.haQuanto(info.r.visto_em)})` : "");
      agenda = (info.r && info.r.info && info.r.info.agenda) || {};
      chaveRobo = (info.r && info.r.info && info.r.info.chave) || null;
      desenharRotina();
      desenharAcessos();
    });
    SMS.vigiarSistema(mostrarSistema);
    $("#bt-iniciar").addEventListener("click", ligar);
    $("#bt-parar").addEventListener("click", parar);
    $("#bt-salvar-config").addEventListener("click", salvarConfig);
    $("#bt-salvar-acessos").addEventListener("click", salvarAcessos);
    $("#form-kemis-codigo").addEventListener("submit", enviarCodigoKemis);

    await carregarConfig();
    await carregarTarefas();
    sb.channel("painel-tarefas").on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, () => carregarTarefas()).subscribe();
    setInterval(carregarTarefas, 30000);
    setInterval(desenharRotina, 30000);
  }

  // ------------------------------------------------------------------ Iniciar / Parar
  function mostrarSistema(e) {
    sistemaLigado = e.estado === "ligado";
    $("#controle").className = "cartao controle placa " + e.estado;
    $("#auto-texto").textContent = e.texto;
    $("#auto-detalhe").textContent = e.estado === "erro" ? "" : e.detalhe;
    $("#bt-iniciar").hidden = sistemaLigado;
    $("#bt-iniciar").lastChild.textContent = e.estado === "erro" ? " Iniciar de novo" : " Iniciar";
    $("#bt-parar").hidden = !sistemaLigado;
    const caixa = $("#auto-erro");
    caixa.hidden = e.estado !== "erro";
    if (e.estado === "erro") {
      caixa.replaceChildren(
        el("span", {}, el("b", { text: "Parado por erro" }), e.v.parado_em ? ` em ${SMS.dataHora(e.v.parado_em)}` : "", ": "),
        el("span", { text: e.v.parado_por_erro }),
        el("a", { href: "acompanhamento.html" + (e.v.tarefa_erro ? "#tarefa=" + encodeURIComponent(e.v.tarefa_erro) : ""), text: "Ver no Acompanhamento" }));
      carregarKemisCodigo();
    }
    desenharRotina();
  }

  function problemasConfig() {
    const p = [];
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {};
    if (b.ligado !== false && !((confs.reef_email || {}).para || "").trim()) p.push("preencha o destinatário do e-mail da REEF");
    if (a.ligado !== false && !(a.kemis !== false || a.asurre !== false || a.sharepoint !== false)) p.push("marque ao menos uma origem da Automação");
    if (b.ligado === false && k.ligado === false && a.ligado === false) p.push("inclua pelo menos uma parte no automático");
    return p;
  }

  /** Acessos que o automático precisa e ainda não estão salvos (ou foram salvos para outra chave do robô). */
  function acessosFaltando() {
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {};
    const autoLig = a.ligado !== false;
    const precisa = {
      vlp: true,
      kemis: k.ligado !== false || (autoLig && a.kemis !== false),
      asurre: autoLig && a.asurre !== false,
      gmail: b.ligado !== false,
    };
    return ACESSOS.filter(([sec]) => precisa[sec] && estadoAcesso(sec).classe !== "ok").map(([, nome]) => nome);
  }

  async function ligar() {
    const p = problemasConfig();
    if (p.length) {
      $("#config").open = true;
      return avisar("Antes de iniciar: " + p.join("; ") + ".", "erro");
    }
    const falta = acessosFaltando();
    if (falta.length) {
      $("#acessos").open = true;
      return avisar(`Antes de iniciar, preencha em Acessos do robô: ${falta.join(", ")}.`, "erro");
    }
    const bt = $("#bt-iniciar");
    bt.disabled = true;
    await SMS.ligarSistema(true);
    bt.disabled = false;
  }

  async function parar() {
    if (!(await SMS.confirmar({
      titulo: "Parar o automático?",
      texto: "A tarefa que estiver rodando é interrompida no próximo passo e as da fila são canceladas.",
      confirmar: "Parar", cancelar: "Deixar ligado", perigo: true, icone: "parar",
    }))) return;
    const bt = $("#bt-parar");
    bt.disabled = true;
    await SMS.ligarSistema(false);
    bt.disabled = false;
  }

  // ------------------------------------------------------------------ o que roda sozinho
  const pad = (n) => String(n).padStart(2, "0");
  function horaDe(d) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  // próximas execuções como horário (null = automático desligado); "agora" quando já passou da hora
  function proximaIntervaloData(chave, minutos) {
    if (!sistemaLigado) return null;
    const ult = agenda[chave];
    const agora = new Date();
    if (!ult) return agora;
    const prox = new Date(new Date(ult).getTime() + Math.max(minutos || 30, 10) * 60000);
    return prox <= agora ? agora : prox;
  }
  function proximaBuscaData(hora) {
    if (!sistemaLigado) return null;
    const [h, m] = String(hora || "07:00").split(":").map(Number);
    const alvo = new Date(); alvo.setHours(h || 0, m || 0, 0, 0);
    if (agenda.reef_busca_dia === SMS.isoLocal(new Date())) { alvo.setDate(alvo.getDate() + 1); return alvo; }
    return alvo <= new Date() ? new Date() : alvo;
  }
  function textoProxima(d) {
    if (!d) return "—";
    const agora = new Date();
    if (d - agora < 60000) return "em instantes";
    return SMS.isoLocal(d) === SMS.isoLocal(agora) ? `às ${horaDe(d)}` : `amanhã às ${horaDe(d)}`;
  }
  function proximaIntervalo(chave, minutos) { return textoProxima(proximaIntervaloData(chave, minutos)); }
  function proximaBusca(hora) { return textoProxima(proximaBuscaData(hora)); }

  // ------------------------------------------------------------------ linha do dia (24 h, em quartos de 4 h)
  let deHoje = [];         // tarefas criadas hoje
  const NOME_SIT = { concluida: "concluída", erro: "erro", cancelada: "cancelada", rodando: "rodando", pendente: "na fila" };
  function fracaoDoDia(d) { return (d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60) / 1440; }
  function desenharDia() {
    const caixa = $("#linha-dia");
    if (!caixa) return;
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {};
    const agora = new Date();
    const raias = [
      { rotulo: "REEF", inc: b.ligado !== false, prox: proximaBuscaData(b.hora), de: (t) => t.sistema === "reef" && t.acao !== "kemis" },
      { rotulo: "Kemis", inc: k.ligado !== false, prox: proximaIntervaloData("reef_kemis", k.minutos), de: (t) => t.sistema === "reef" && t.acao === "kemis" },
      { rotulo: "Automação", inc: a.ligado !== false, prox: proximaIntervaloData("automacao", a.minutos), de: (t) => t.sistema === "automacao" },
    ];
    caixa.style.setProperty("--agora", fracaoDoDia(agora).toFixed(4));
    const escala = el("div", { class: "dia-escala", "aria-hidden": "true" },
      el("span"),
      el("div", { class: "dia-horas" },
        ...[0, 4, 8, 12, 16, 20, 24].map((h) => el("span", { class: "dia-hora", style: `--x:${h / 24}`, text: pad(h % 24 === 0 && h ? 24 : h) })),
        el("span", { class: "dia-agora", text: "agora " + horaDe(agora) })),
      el("span", { class: "dia-prox dia-cab", text: "Próxima" }));
    const linhas = raias.map((r) => {
      const tarefas = deHoje.filter(r.de);
      const conta = {};
      tarefas.forEach((t) => { conta[t.status] = (conta[t.status] || 0) + 1; });
      const trilha = el("div", { class: "trilha", "aria-hidden": "true" },
        ...tarefas.map((t) => {
          const m = el("span", { class: "marca-dia " + t.status, style: `--x:${fracaoDoDia(new Date(t.criado_em)).toFixed(4)}` });
          SMS.dica(m, `${SMS.nomeAcao(t)}${t.automatica ? " (automático)" : ""}: ${NOME_SIT[t.status] || t.status} às ${horaDe(new Date(t.criado_em))}`, { semFoco: true });
          return m;
        }));
      const prox = r.inc ? r.prox : null;
      if (prox && SMS.isoLocal(prox) === SMS.isoLocal(agora)) {
        const m = el("span", { class: "marca-dia futura", style: `--x:${fracaoDoDia(prox).toFixed(4)}` });
        SMS.dica(m, `Próxima ${r.rotulo}: ${textoProxima(prox)}`, { semFoco: true });
        trilha.append(m);
      }
      const resumo = tarefas.length
        ? `${tarefas.length} hoje (${Object.entries(conta).map(([s, n]) => `${n} ${NOME_SIT[s] || s}`).join(", ")})`
        : "nada hoje";
      const quando = !r.inc ? "fora do automático" : (prox ? textoProxima(prox) : "desligado");
      return el("div", { class: "dia-raia" + (r.inc ? "" : " fora") },
        el("span", { class: "dia-rotulo", text: r.rotulo }),
        trilha,
        el("span", { class: "dia-prox", text: quando }),
        el("span", { class: "so-leitor", text: `${r.rotulo}: ${resumo}; próxima: ${quando}.` }));
    });
    const legenda = el("div", { class: "legenda dia-legenda", "aria-hidden": "true" },
      ...[["concluida", "concluída"], ["erro", "erro"], ["cancelada", "cancelada"], ["rodando", "rodando"], ["futura", "próxima"]]
        .map(([c, t]) => el("span", { class: "dia-leg " + c, text: t })));
    caixa.replaceChildren(escala, ...linhas, legenda);   // o título "Hoje" fica no cartão (index.html)
  }

  let ultimas = {};
  function desenharRotina() {
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {}, e = confs.reef_email || {};
    const origens = [a.kemis !== false && "Kemis", a.asurre !== false && "Asurre", a.sharepoint !== false && "SharePoint"].filter(Boolean).join(", ");
    const itens = [
      { inc: b.ligado !== false, titulo: "REEF – busca diária, e-mail e lançamento", ult: ultimas["reef/buscar"],
        texto: `Todo dia às ${b.hora || "07:00"}: busca no VLP (${(b.cursos || CURSOS).join(", ")}), envia o formulário para ${e.para || "(destinatário não preenchido)"} e lança "Em andamento" no VLP.`,
        prox: proximaBusca(b.hora) },
      { inc: k.ligado !== false, titulo: "Certificados Kemis → VLP", ult: ultimas["reef/kemis"],
        texto: `A cada ${k.minutos || 30} min: aprovados dos últimos ${k.dias || 60} dias viram Apto no VLP com o certificado.`,
        prox: proximaIntervalo("reef_kemis", k.minutos) },
      { inc: a.ligado !== false, titulo: "Automação de Treinamentos", ult: ultimas["automacao/executar"],
        texto: `A cada ${a.minutos || 30} min: ${origens || "nenhuma origem"} → VLP (cursos dos últimos ${a.dias || 30} dias).`,
        prox: proximaIntervalo("automacao", a.minutos) },
    ];
    $("#rotina").replaceChildren(...itens.map((i) => el("li", { class: i.inc ? "" : "fora" },
      el("div", { class: "rotina-texto" }, el("b", { text: i.titulo }), el("span", { class: "dica", text: i.inc ? i.texto : "Fora do automático (Configurações)." })),
      el("div", { class: "rotina-quando" },
        el("span", { class: "dica" }, "Última: ", i.ult ? `${SMS.dataHora(i.ult.criado_em)} ` : "—", i.ult ? SMS.seloStatus(i.ult.status) : ""),
        el("span", { class: "dica" }, "Próxima: ", el("b", { text: i.inc ? i.prox : "—" }))))));
    desenharDia();
  }

  // ------------------------------------------------------------------ configurações
  function marcasCursos(marcados) {
    $("#c-busca-cursos").replaceChildren(...CURSOS.map((c) => el("label", { class: "marca-opcao" },
      el("input", { type: "checkbox", value: c, checked: (marcados || CURSOS).includes(c) }), c)));
  }
  async function carregarConfig() {
    const { data } = await sb.from("configuracoes").select("chave,valor,atualizado_em,atualizado_por");
    confs = {};
    let ult = null;
    for (const c of data || []) {
      confs[c.chave] = c.valor || {};
      if (c.chave !== "sistema" && c.atualizado_por && (!ult || c.atualizado_em > ult.atualizado_em)) ult = c;
    }
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {}, e = confs.reef_email || {};
    $("#c-busca-inc").checked = b.ligado !== false;
    $("#c-busca-hora").value = b.hora || "07:00";
    $("#c-busca-kemis").checked = b.conferir_kemis !== false;
    marcasCursos(b.cursos);
    $("#c-para").value = e.para || "";
    $("#c-cc").value = e.cc || "";
    $("#c-assunto").value = e.assunto || "SOLICITAÇÃO DE ACESSO";
    $("#c-mensagem").value = e.mensagem || "";
    $("#c-msgapp").checked = e.msg_app !== false;
    const gm = (confs.acessos || {}).gmail || {};
    $("#c-remetente").textContent = gm.usuario ? `Enviado pelo Gmail ${gm.usuario} (Acessos do robô).` : "O Gmail que envia fica em Acessos do robô.";
    for (const [sec] of ACESSOS) {
      $(`#a-${sec}-usuario`).value = ((confs.acessos || {})[sec] || {}).usuario || "";
      $(`#a-${sec}-senha`).value = "";
    }
    desenharAcessos();
    mostrarKemisCodigo(confs.kemis_codigo || {});
    $("#c-kemis-inc").checked = k.ligado !== false;
    $("#c-kemis-min").value = k.minutos || 30;
    $("#c-kemis-dias").value = k.dias || 60;
    $("#c-auto-inc").checked = a.ligado !== false;
    $("#c-auto-min").value = a.minutos || 30;
    $("#c-auto-dias").value = a.dias || 30;
    $("#c-auto-kemis").checked = a.kemis !== false;
    $("#c-auto-asurre").checked = a.asurre !== false;
    $("#c-auto-sp").checked = a.sharepoint !== false;
    $("#c-info").textContent = ult ? `Última alteração: ${ult.atualizado_por} em ${SMS.dataHora(ult.atualizado_em)}.` : "";
    if (problemasConfig().length) $("#config").open = true;
    desenharRotina();
  }

  const entre = (v, min, max, pad_) => Math.min(Math.max(parseInt(v, 10) || pad_, min), max);
  async function salvarConfig() {
    const cursos = [...document.querySelectorAll("#c-busca-cursos input:checked")].map((i) => i.value);
    const busca = { ...(confs.reef_auto_busca || {}), ligado: $("#c-busca-inc").checked, hora: $("#c-busca-hora").value || "07:00",
      cursos, conferir_kemis: $("#c-busca-kemis").checked };
    const email = { ...(confs.reef_email || {}), para: $("#c-para").value.trim(), cc: $("#c-cc").value.trim(),
      assunto: $("#c-assunto").value, mensagem: $("#c-mensagem").value, msg_app: $("#c-msgapp").checked };
    const kemis = { ...(confs.reef_auto_kemis || {}), ligado: $("#c-kemis-inc").checked,
      minutos: entre($("#c-kemis-min").value, 10, 720, 30), dias: entre($("#c-kemis-dias").value, 1, 365, 60) };
    const auto = { ...(confs.automacao_auto || {}), ligado: $("#c-auto-inc").checked,
      minutos: entre($("#c-auto-min").value, 10, 720, 30), dias: entre($("#c-auto-dias").value, 1, 365, 30),
      kemis: $("#c-auto-kemis").checked, asurre: $("#c-auto-asurre").checked, sharepoint: $("#c-auto-sp").checked };
    if (busca.ligado && !cursos.length) return avisar("Marque pelo menos um treinamento na busca diária.", "erro");
    if (busca.ligado && !email.para) return avisar("Preencha o destinatário do e-mail da REEF.", "erro");
    if (auto.ligado && !(auto.kemis || auto.asurre || auto.sharepoint)) return avisar("Marque pelo menos uma origem da Automação.", "erro");
    const bt = $("#bt-salvar-config");
    bt.disabled = true;
    let ok = true;
    for (const [chave, valor] of [["reef_auto_busca", busca], ["reef_email", email], ["reef_auto_kemis", kemis], ["automacao_auto", auto]]) {
      const { data, error } = await sb.from("configuracoes").update({ valor }).eq("chave", chave).select();
      if (error || !data || !data.length) {
        ok = false;
        avisar(`Não consegui salvar "${chave}"` + (error ? ": " + error.message : " (ligue o robô uma vez para criar a configuração)."), "erro");
      }
    }
    bt.disabled = false;
    if (ok) avisar("Configurações salvas. Valem a partir da próxima rodada.", "ok");
    carregarConfig();
  }

  // ------------------------------------------------------------------ acessos do robô (senhas criptografadas no navegador)
  function estadoAcesso(sec) {
    const a = (confs.acessos || {})[sec] || {};
    if (!a.usuario || !a.senha) {
      return sec === "microsoft"
        ? { classe: "", rotulo: "Não salva (opcional)", texto: "Só precisa se o SharePoint pedir login de novo." }
        : { classe: "erro", rotulo: "Falta", texto: "" };
    }
    if (chaveRobo && a.chave !== chaveRobo.id) {
      return { classe: "atencao", rotulo: "Digite a senha de novo", texto: "Foi salva para outra chave do robô (robô reinstalado ou outro usuário do Windows)." };
    }
    return { classe: "ok", rotulo: "Salva", texto: a.em ? `em ${SMS.dataHora(a.em)}${a.por ? " por " + a.por : ""}` : "" };
  }

  function desenharAcessos() {
    const ruins = [];
    for (const [sec, nome] of ACESSOS) {
      const e = estadoAcesso(sec);
      if (e.classe === "erro" || e.classe === "atencao") ruins.push(nome);
      $(`#a-${sec}-estado`).replaceChildren(el("span", { class: ("chip " + e.classe).trim() }, el("b", { text: e.rotulo })), e.texto ? el("span", { text: e.texto }) : "");
    }
    $("#a-resumo").textContent = ruins.length ? `falta: ${ruins.join(", ")}` : "todos salvos";
    const aviso = $("#a-sem-chave");
    const semCripto = !(window.crypto && crypto.subtle);
    aviso.hidden = !!chaveRobo && !semCripto;
    aviso.textContent = semCripto
      ? "Este navegador não deixa criptografar aqui (abra o site pelo endereço https)."
      : "O robô ainda não mandou a chave dele. Ligue o INICIAR_ROBO.bat no servidor e espere aparecer \"Robô ligado\" para salvar senhas.";
    $("#bt-salvar-acessos").disabled = !chaveRobo || semCripto;
    if (!abriuAcessos && confs.acessos && acessosFaltando().length && !sistemaLigado) {
      abriuAcessos = true;                       // abre sozinho uma vez; depois fica como a pessoa deixar
      $("#acessos").open = true;
    }
  }
  let abriuAcessos = false;

  let chaveImportada = null, idImportada = null;
  async function cifrar(texto) {
    if (idImportada !== chaveRobo.id) {
      chaveImportada = await crypto.subtle.importKey("jwk", chaveRobo.jwk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
      idImportada = chaveRobo.id;
    }
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, chaveImportada, new TextEncoder().encode(texto)));
    let bin = "";
    for (const b of c) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  async function salvarAcessos() {
    if (!chaveRobo) return avisar("O robô ainda não mandou a chave dele. Ligue o robô no servidor.", "erro");
    const bt = $("#bt-salvar-acessos");
    bt.disabled = true;
    try {
      const { data, error } = await sb.from("configuracoes").select("valor").eq("chave", "acessos").maybeSingle();
      if (error || !data) return avisar("Não achei os acessos no Supabase" + (error ? ": " + error.message : " (ligue o robô uma vez para criar)."), "erro");
      const s = await SMS.sessao();
      const quem = s && s.user ? s.user.email : "";
      const novo = { ...(data.valor || {}) };
      let mudou = 0;
      for (const [sec, nome] of ACESSOS) {
        const usuario = $(`#a-${sec}-usuario`).value.trim();
        const senha = $(`#a-${sec}-senha`).value;
        const antes = novo[sec] || {};
        if (senha) {
          if (!usuario) return avisar(`Preencha o usuário do ${nome}.`, "erro");
          if (new TextEncoder().encode(senha).length > 180) return avisar(`A senha do ${nome} é grande demais.`, "erro");
          novo[sec] = { usuario, senha: await cifrar(senha), chave: chaveRobo.id, em: new Date().toISOString(), por: quem };
          mudou++;
        } else if (!usuario && antes.usuario) {
          delete novo[sec];                       // apagou o usuário: tira o acesso
          mudou++;
        } else if (usuario && usuario !== (antes.usuario || "")) {
          if (antes.senha) { novo[sec] = { ...antes, usuario, em: new Date().toISOString(), por: quem }; mudou++; }
          else return avisar(`Digite também a senha do ${nome}.`, "erro");
        }
      }
      if (!mudou) return avisar("Nada mudou. Para trocar uma senha, digite a nova.", "");
      const r = await sb.from("configuracoes").update({ valor: novo }).eq("chave", "acessos").select();
      if (r.error || !r.data || !r.data.length) return avisar("Não consegui salvar os acessos" + (r.error ? ": " + r.error.message : "."), "erro");
      avisar("Acessos salvos. O robô usa a partir da próxima tarefa.", "ok");
      await carregarConfig();
    } catch (e) {
      avisar("Não consegui criptografar a senha: " + e.message, "erro");
    } finally {
      bt.disabled = !chaveRobo;
    }
  }

  // ------------------------------------------------------------------ código do Kemis (verificação em duas etapas)
  let kemisEsperando = null;
  function mostrarKemisCodigo(v) {
    $("#kemis-codigo").hidden = !v.pendente || !!v.codigo;
  }
  async function carregarKemisCodigo() {
    const { data } = await sb.from("configuracoes").select("valor").eq("chave", "kemis_codigo").maybeSingle();
    confs.kemis_codigo = (data && data.valor) || {};
    mostrarKemisCodigo(confs.kemis_codigo);
    return confs.kemis_codigo;
  }
  async function enviarCodigoKemis(ev) {
    ev.preventDefault();
    const codigo = $("#kemis-codigo-valor").value.trim();
    if (!codigo) return;
    const atual = await carregarKemisCodigo();
    if (!atual.pendente) return avisar("O Kemis não está esperando código agora.", "");
    const s = await SMS.sessao();
    const valor = { ...atual, codigo, enviado_em: new Date().toISOString(), enviado_por: s && s.user ? s.user.email : "" };
    const { data, error } = await sb.from("configuracoes").update({ valor }).eq("chave", "kemis_codigo").select();
    if (error || !data || !data.length) return avisar("Não consegui enviar o código" + (error ? ": " + error.message : "."), "erro");
    $("#kemis-codigo-valor").value = "";
    $("#kemis-codigo").hidden = true;
    avisar("Código enviado ao robô. Aguarde a confirmação...", "");
    clearInterval(kemisEsperando);
    const inicio = Date.now();
    kemisEsperando = setInterval(async () => {
      const v = await carregarKemisCodigo();
      if (v.pendente && Date.now() - inicio < 90000) return;
      clearInterval(kemisEsperando);
      if (v.pendente) avisar("O robô ainda não respondeu. Confira se ele está ligado.", "erro");
      else if (v.ok) avisar("Código aceito: o robô entrou no Kemis. Agora clique em Iniciar.", "ok");
      else avisar(v.resultado || "O Kemis recusou o código.", "erro");
    }, 3000);
  }

  // ------------------------------------------------------------------ últimas tarefas
  async function carregarTarefas() {
    const lista = await SMS.listarTarefas(null, null, 10);
    SMS.tabela($("#tab-tarefas"), [
      { chave: "criado_em", titulo: "Quando", nw: true, fmt: (t) => SMS.dataHora(t.criado_em) },
      { chave: "acao", titulo: "Tarefa", fmt: (t) => SMS.nomeAcao(t) + (t.automatica ? " (automático)" : "") },
      { chave: "status", titulo: "Situação", fmt: (t) => SMS.seloStatus(t.status) },
      { chave: "resumo", titulo: "Resultado", fmt: (t) => SMS.resumoCurto(t) },
    ], lista, (t) => (t.status === "erro" ? "erro" : ""));
    for (const [sistema, alvo] of [["reef", "#ult-reef"], ["automacao", "#ult-automacao"]]) {
      const t = lista.find((x) => x.sistema === sistema);
      $(alvo).replaceChildren(t ? el("span", {}, `Última: ${SMS.nomeAcao(t)} em ${SMS.dataHora(t.criado_em)} `, SMS.seloStatus(t.status)) : "Nenhuma tarefa ainda.");
    }
    // última execução automática de cada rotina
    const { data } = await sb.from("tarefas").select("sistema,acao,status,criado_em").eq("automatica", true)
      .in("acao", ["buscar", "kemis", "executar"]).order("criado_em", { ascending: false }).limit(30);
    ultimas = {};
    for (const t of data || []) { const k = `${t.sistema}/${t.acao}`; if (!ultimas[k]) ultimas[k] = t; }
    // tudo o que o robô fez hoje, para a linha do dia
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
    const r = await sb.from("tarefas").select("sistema,acao,status,criado_em,automatica").gte("criado_em", inicio.toISOString())
      .order("criado_em", { ascending: true }).limit(500);
    deHoje = r.data || [];
    desenharRotina();
  }

  iniciar();
})();
