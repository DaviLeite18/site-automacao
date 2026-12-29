/* Portal do SMS – login (igual ao Logística de Pessoal) e Painel (index.html): Iniciar / Parar, o que roda sozinho e configurações */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const CURSOS = ["NR-12", "NR-20/26", "NR-11/17"];

  const telaLogin = $("#login");
  const telaPainel = $("#tela-painel");

  let confs = {};          // chave -> valor
  let agenda = {};         // robo_status.info.agenda
  let chaveRobo = null;    // robo_status.info.chave = { id, jwk } (chave PÚBLICA do robô)
  let sistemaLigado = false;
  const ACESSOS = [["vlp", "VLP"], ["kemis", "Kemis"], ["asurre", "Asurre"], ["drake", "Drake"], ["microsoft", "Conta Microsoft"], ["gmail", "Gmail"], ["gestao", "Portal de Gestão"]];

  // ================================================================== login
  // mensagens que outras páginas mandam pelo endereço (index.html#desativado, #sessao)
  const MSG = {
    desativado: "Seu acesso está desativado. Fale com um administrador do portal.",
    sessao: "Sua sessão foi encerrada. Entre novamente.",
  };
  const sairLocal = async () => { try { await sb.auth.signOut({ scope: "local" }); } catch (e) { /* já estava fora */ } };
  function mostrarLogin(msg) {
    telaPainel.hidden = true;
    telaLogin.hidden = false;
    const erro = $("#lErr");
    erro.textContent = msg || "";
    erro.hidden = !msg;
    $("#lBtn").disabled = false;
    $("#lBtn").textContent = "Entrar";
  }
  // logado: confere o acesso, pede a senha nova no 1º acesso e abre a primeira tela permitida
  async function seguir() {
    try { await SMS.carregarPerfil(); } catch (e) { return mostrarLogin("Não consegui conferir o seu acesso: " + e.message); }
    const eu = SMS.eu();
    if (!eu) { await sairLocal(); return mostrarLogin("Seu e-mail não tem acesso ao Portal do SMS. Peça a um administrador do portal para criar o seu acesso."); }
    if (!eu.ativo) { await sairLocal(); return mostrarLogin(MSG.desativado); }
    if (eu.troca_senha) {
      // a janela de senha abre por cima do login (igual ao Logística); só some depois de salvar
      if (!(await SMS.janelaSenha(true))) return;
      try { await SMS.carregarPerfil(); } catch (e) { return mostrarLogin("Não consegui conferir o seu acesso: " + e.message); }
    }
    if (SMS.podeAbrir("painel")) return abrirPainel();
    const outra = SMS.primeiraPagina();
    if (outra) return location.replace(outra);
    await sairLocal();
    mostrarLogin("Seu usuário ainda não tem permissão para nenhuma tela. Peça a um administrador do portal para liberar.");
  }

  async function iniciar() {
    if (!sb) {
      mostrarLogin("O site ainda não foi ligado ao Supabase: preencha assets/js/config.js (veja o LEIA-ME).");
      $("#lBtn").disabled = true;
      return;
    }
    const aviso = MSG[location.hash.replace(/^#/, "")] || "";
    if (aviso) history.replaceState(null, "", location.pathname);
    const s = await SMS.sessao();
    if (!s) return mostrarLogin(aviso);
    if (!(await SMS.sessaoValida())) { await sairLocal(); return mostrarLogin(MSG.sessao); }
    seguir();
  }

  $("#fLogin").addEventListener("submit", async (e) => {
    e.preventDefault();
    const bt = $("#lBtn");
    const email = $("#lUser").value.trim().toLowerCase(), senha = $("#lPass").value;
    bt.disabled = true;
    bt.textContent = "Entrando…";
    $("#lErr").hidden = true;
    const { error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) {
      return mostrarLogin(/invalid/i.test(error.message) ? "E-mail ou senha incorretos."
        : /rate|many|too/i.test(error.message) ? "Muitas tentativas. Espere alguns minutos e tente de novo."
        : "Não foi possível entrar: " + error.message);
    }
    $("#lPass").value = "";
    seguir();
  });

  // ================================================================== painel
  async function abrirPainel() {
    telaLogin.hidden = true;
    const s = await SMS.iniciarPagina("painel");
    if (!s) return;
    telaPainel.hidden = false;

    SMS.vigiarRobo((info) => {
      $("#robo-grande").className = "robo-grande " + info.estado;
      SMS.decodificar($("#robo-texto"), info.texto);
      $("#robo-detalhe").textContent = info.detalhe;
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
    carregarErros();
    sb.channel("painel-tarefas").on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, () => { carregarTarefas(); agendarErros(); }).subscribe();
    setInterval(carregarTarefas, 30000);
    setInterval(carregarErros, 300000);
    setInterval(desenharRotina, 30000);
  }

  // ------------------------------------------------------------------ Iniciar / Parar
  function mostrarSistema(e) {
    sistemaLigado = e.estado === "ligado";
    $("#controle").className = "cartao controle placa " + e.estado;
    SMS.decodificar($("#auto-texto"), e.texto);
    $("#auto-detalhe").textContent = e.estado === "erro" ? "" : e.detalhe;
    $("#bt-iniciar").hidden = sistemaLigado;
    $("#bt-iniciar").lastChild.textContent = e.estado === "erro" ? " Iniciar de novo" : " Iniciar";
    $("#bt-parar").hidden = !sistemaLigado;
    // com o automático ligado a opção mostra o modo atual; para trocar: Parar e Iniciar de novo
    const so = $("#so-conferir");
    if (sistemaLigado) so.checked = !!e.v.so_conferir;
    so.disabled = sistemaLigado;
    so.closest("label").title = sistemaLigado ? "Para trocar, clique em Parar e depois em Iniciar." : "";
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
    if (b.ligado === false && k.ligado === false && a.ligado === false && (confs.reef_auto_prazo || {}).ligado === false
        && (confs.ativos_auto || {}).ligado === false && (confs.pendencias_auto || {}).ligado === false) p.push("inclua pelo menos uma parte no automático");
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
      gmail: b.ligado !== false && (confs.reef_email || {}).envio === "gmail",   // no Automático/Outlook o Gmail é opcional
      gestao: (confs.pendencias_auto || {}).ligado !== false,   // pendências: as listas vêm do portal de Gestão
    };
    return ACESSOS.filter(([sec]) => precisa[sec] && estadoAcesso(sec).classe !== "ok").map(([, nome]) => nome);
  }

  async function ligar() {
    const soConferir = $("#so-conferir").checked;
    const p = problemasConfig().filter((x) => !(soConferir && /destinatário/.test(x)));
    if (p.length) {
      $("#config").open = true;
      return avisar("Antes de iniciar: " + p.join("; ") + ".", "erro");
    }
    const falta = acessosFaltando().filter((n) => !(soConferir && n === "Gmail"));   // só conferir não envia e-mail
    if (falta.length) {
      $("#acessos").open = true;
      return avisar(`Antes de iniciar, preencha em Acessos do robô: ${falta.join(", ")}.`, "erro");
    }
    const bt = $("#bt-iniciar");
    bt.disabled = true;
    await SMS.ligarSistema(true, { so_conferir: soConferir });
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
  function proximaBuscaData(hora, chaveDia) {
    if (!sistemaLigado) return null;
    const [h, m] = String(hora || "07:00").split(":").map(Number);
    const alvo = new Date(); alvo.setHours(h || 0, m || 0, 0, 0);
    if (agenda[chaveDia || "reef_busca_dia"] === SMS.isoLocal(new Date())) { alvo.setDate(alvo.getDate() + 1); return alvo; }
    return alvo <= new Date() ? new Date() : alvo;
  }
  function textoProxima(d) {
    if (!d) return "—";
    const agora = new Date();
    if (d - agora < 60000) return "em instantes";
    return SMS.isoLocal(d) === SMS.isoLocal(agora) ? `às ${horaDe(d)}` : `amanhã às ${horaDe(d)}`;
  }
  function proximaIntervalo(chave, minutos) { return textoProxima(proximaIntervaloData(chave, minutos)); }
  // semanal (Ativos sem CBSP/T-HUET): mesma conta do robô – semana ISO "AAAA-Sxx", dia 1 = segunda ... 7 = domingo
  const DIAS_SEMANA = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
  function semanaIso(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dia = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dia);
    const ini = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return `${t.getUTCFullYear()}-S${pad(Math.ceil(((t - ini) / 86400000 + 1) / 7))}`;
  }
  function proximaSemanalData(dia, hora) {
    if (!sistemaLigado) return null;
    const [h, m] = String(hora || "06:00").split(":").map(Number);
    const agora = new Date();
    const alvo = new Date(agora); alvo.setHours(h || 0, m || 0, 0, 0);
    alvo.setDate(alvo.getDate() - ((agora.getDay() || 7) - (dia || 1)));        // o dia marcado DESTA semana
    const feita = agenda.ativos_semana === semanaIso(agora) || (agenda.ativos_semana === undefined && alvo <= agora);
    if (feita) alvo.setDate(alvo.getDate() + 7);
    return alvo <= agora ? agora : alvo;
  }
  function proximaSemanal(dia, hora) {
    const d = proximaSemanalData(dia, hora);
    if (!d) return "—";
    const hoje = SMS.isoLocal(new Date()), amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
    if (d - new Date() < 60000) return "em instantes";
    if (SMS.isoLocal(d) === hoje || SMS.isoLocal(d) === SMS.isoLocal(amanha)) return textoProxima(d);
    return `${DIAS_SEMANA[d.getDay() || 7]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${horaDe(d)}`;
  }
  function proximaBusca(hora, chaveDia) { return textoProxima(proximaBuscaData(hora, chaveDia)); }

  // (a linha do dia agora fica no Acompanhamento: SMS.linhaDoDia em comum.js)

  let ultimas = {};
  function desenharRotina() {
    const b = confs.reef_auto_busca || {}, k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {}, e = confs.reef_email || {};
    const pz = confs.reef_auto_prazo || {}, at = confs.ativos_auto || {}, pe = confs.pendencias_auto || {};
    const origens = [a.kemis !== false && "Kemis", a.asurre !== false && "Asurre", a.sharepoint !== false && "SharePoint"].filter(Boolean).join(", ");
    const itens = [
      { inc: b.ligado !== false, titulo: "REEF", ult: ultimas["reef/buscar"],
        texto: `Todo dia às ${b.hora || "07:00"}`, detalhe: e.para ? "Busca, e-mail e lançamento no VLP" : "Falta o destinatário do e-mail",
        prox: proximaBusca(b.hora) },
      { inc: k.ligado !== false, titulo: "Normativas", ult: ultimas["reef/kemis"],
        texto: `A cada ${k.minutos || 30} min`, detalhe: "Kemis → VLP", prox: proximaIntervalo("reef_kemis", k.minutos) },
      { inc: a.ligado !== false, titulo: "Externos", ult: ultimas["automacao/executar"],
        texto: `A cada ${a.minutos || 30} min`, detalhe: origens ? `${origens} → VLP` : "Nenhuma origem marcada",
        prox: proximaIntervalo("automacao", a.minutos) },
      { inc: pz.ligado !== false, titulo: "Mensagem no VLP", ult: ultimas["reef/cobrar"],
        texto: `Todo dia às ${pz.hora || "09:00"}`, detalhe: "Prazo REEF + e-mail para a coordenação", prox: proximaBusca(pz.hora || "09:00", "reef_prazo_dia") },
      { inc: at.ligado !== false, titulo: "Ativos sem CBSP/T-HUET", ult: ultimas["automacao/ativos"],
        texto: `Toda ${DIAS_SEMANA[at.dia || 1]} às ${at.hora || "06:00"}`, detalhe: "Certificado na pasta ATIVOS do SharePoint",
        dicaDetalhe: "Quem está ativo no VLP sem CBSP ou T-HUET: o robô procura o certificado na pasta ATIVOS do SharePoint.",
        prox: proximaSemanal(at.dia || 1, at.hora || "06:00"), rodar: rodarAtivos },
      { inc: pe.ligado !== false, titulo: "Pendências do portal de Gestão", ult: ultimaPendencias(),
        texto: `Dias úteis às ${pe.hora || "07:30"}`,
        detalhe: [pe.vencidos !== false && "vencidos", pe.a_vencer !== false && "a vencer – CBSP/T-HUET e outros",
          pe.declaracoes !== false && "declarações", pe.sem_emissor !== false && "sem emissor", pe.sem_restricao !== false && "sem restrição", pe.pasta_certificados !== false && "pasta 50. CERTIFICADOS", pe.faltando === true && "faltando no cadastro"]
          .filter(Boolean).join(", ") || "nenhuma rotina marcada",
        dicaDetalhe: "Listas do portal de Gestão, gravação no VLP. Vencidos (a lista do cartão do portal): certificado válido no OneDrive (ATIVOS), Drake, Asurre ou Kemis. A vencer (CBSP/T-HUET e os outros treinamentos do portal, como PEAT): fornecedores; sem nada vai na planilha de controle, no Acompanhamento (uma aba por curso, com a situação de embarque do VLP). Declarações CBSP/CPSO vencendo: definitivo no OneDrive ou fornecedores → restrição + documento (PDF) no cadastro. Sem emissor: OCR + lista de emissores do VLP. Sem restrição: liga o documento à restrição do curso (cria se não existir). Faltando no cadastro: curso da matriz sem documento no VLP (PEAT, Fatores Humanos...) → certificado no OneDrive, Drake ou fornecedores → restrição + documento (PDF) no cadastro.",
        prox: proximaDiaUtil(pe.hora || "07:30"), rodar: rodarPendencias },
      { inc: false, titulo: "PEAT CONTINUADO vencido/vencendo → 30/05/2027", ult: ultimas["automacao/peat_validade"],
        texto: "Só quando pedir", detalhe: "Validade do documento no cadastro do VLP",
        dicaDetalhe: "Só os PEAT CONTINUADO que o portal de Gestão mostra como vencidos ou vencendo: o robô muda a validade do documento no cadastro do VLP para 30/05/2027. Não mexe em PEAT BÁSICO, MODEC, nos que estão em dia nem em quem já foi renovado no VLP.",
        prox: "—", rodar: rodarPeatValidade },
      { inc: true, titulo: "Aviso do PEAT CONTINUADO pelo app do VLP", ult: ultimas["automacao/aviso_peat"],
        texto: `Dias úteis às ${pe.hora || "07:30"}, a partir de 01/03/2027`, detalhe: "Vencidos e quem vence em até 30 dias; repete a cada 3 dias",
        dicaDetalhe: "Lista do portal de Gestão. Só PEAT CONTINUADO. O colaborador recebe a mensagem no app do VLP pedindo para fazer o curso e enviar o certificado ao SMS. Afastado por INSS/atestado e desligado não recebem. Não manda e-mail.",
        prox: SMS.isoLocal(new Date()) < "2027-03-01" ? `01/03/2027 às ${pe.hora || "07:30"}` : `próximo dia útil às ${pe.hora || "07:30"}`,
        rodar: rodarAvisoPeat },
    ];
    // "Próxima": diz o motivo quando não há horário (em vez de só um traço)
    const proxima = (i) => !i.inc ? el("b", { class: "parado", text: "fora do automático" })
      : !sistemaLigado ? el("b", { class: "parado", text: "automático desligado" })
      : el("b", { text: i.prox });
    $("#rotina").replaceChildren(...itens.map((i) => el("li", { class: i.inc ? "" : "fora" },
      el("div", { class: "rotina-texto" }, el("b", { text: i.titulo }),
        el("span", { class: "dica quando-roda", text: i.texto }),
        el("span", { class: "dica detalhe", text: i.detalhe, title: i.dicaDetalhe || i.detalhe })),
      el("div", { class: "rotina-quando" },
        el("span", { class: "dica" }, "Última: ", i.ult ? `${SMS.dataHora(i.ult.criado_em)} ` : "ainda não rodou", i.ult ? SMS.seloStatus(i.ult.status) : ""),
        el("span", { class: "dica" }, "Próxima: ", proxima(i))),
      i.rodar ? el("button", { class: "bt pequeno linha", type: "button", "data-pode": "painel.controlar", onclick: i.rodar }, SMS.icone("play"), "Rodar agora") : null)));
  }

  // "Rodar agora" dos ativos (fora do horário). O modo segue o automático: "só conferir" se ele estiver assim
  // (ou desligado com a opção marcada); senão grava no VLP.
  async function rodarAtivos() {
    const teste = sistemaLigado ? !!((await SMS.lerConfig("sistema")).valor || {}).so_conferir : $("#so-conferir").checked;
    if (!(await SMS.confirmar({
      titulo: "Rodar agora: Ativos sem CBSP/T-HUET?",
      texto: "Confere todos os ativos do VLP sem nenhum CBSP ou T-HUET e procura o certificado na pasta ATIVOS do SharePoint. Leva cerca de 1 hora.",
      detalhes: [["Modo", teste ? "teste (só confere, não grava)" : "GRAVA no VLP (cria/atualiza as solicitações)"]],
      confirmar: "Rodar agora",
    }))) return;
    try {
      await SMS.criarTarefa("automacao", "ativos", { conferir: teste });
      avisar("Pedido enviado. Acompanhe no Acompanhamento.", "ok");
      carregarTarefas();
    } catch (e) { /* criarTarefa já avisou */ }
  }

  // PEAT CONTINUADO vencido no portal -> validade 30/05/2027 no VLP (só sob pedido). O modo segue o "só conferir".
  async function rodarPeatValidade() {
    const teste = sistemaLigado ? !!((await SMS.lerConfig("sistema")).valor || {}).so_conferir : $("#so-conferir").checked;
    if (!(await SMS.confirmar({
      titulo: "Mudar a validade dos PEAT CONTINUADO vencidos e vencendo?",
      texto: "Só os PEAT CONTINUADO que o portal de Gestão mostra como vencidos ou vencendo. O robô muda a validade do documento no cadastro do VLP para 30/05/2027. PEAT BÁSICO, MODEC, os que estão em dia e quem já foi renovado no VLP ficam como estão.",
      detalhes: [["Nova validade", "30/05/2027"],
        ["Modo", teste ? "teste (só confere: mostra a lista, não grava)" : "GRAVA no VLP"]],
      nota: "O resultado, com cada colaborador e documento, sai no Acompanhamento (planilha e CSV).",
      confirmar: teste ? "Conferir agora" : "Gravar no VLP", perigo: !teste,
    }))) return;
    try {
      await SMS.criarTarefa("automacao", "peat_validade", { conferir: teste, validade: "2027-05-30" });
      avisar("Pedido enviado. Acompanhe no Acompanhamento.", "ok");
      carregarTarefas();
    } catch (e) { /* criarTarefa já avisou */ }
  }

  // Aviso do PEAT CONTINUADO pelo app do VLP (robô: pendencias.aviso_peat)
  async function rodarAvisoPeat() {
    const teste = sistemaLigado ? !!((await SMS.lerConfig("sistema")).valor || {}).so_conferir : $("#so-conferir").checked;
    if (!(await SMS.confirmar({
      titulo: "Avisar agora quem está com o PEAT CONTINUADO vencido?",
      texto: "Quem está com o PEAT CONTINUADO vencido ou vencendo em até 30 dias no portal de Gestão recebe uma mensagem no app do VLP, pedindo para fazer o curso e enviar o certificado ao SMS. Quem já foi avisado há menos de 3 dias não recebe de novo.",
      detalhes: [["Modo", teste ? "teste (só confere: mostra a lista, não manda)" : "MANDA a mensagem aos colaboradores"]],
      nota: "A lista de quem recebeu sai no Acompanhamento.",
      confirmar: teste ? "Conferir agora" : "Mandar mensagem", perigo: !teste,
    }))) return;
    try {
      await SMS.criarTarefa("automacao", "aviso_peat", { conferir: teste });
      avisar("Pedido enviado. Acompanhe no Acompanhamento.", "ok");
      carregarTarefas();
    } catch (e) { /* criarTarefa já avisou */ }
  }

  // ---- Pendências do portal de Gestão (robô: pendencias.py) – 1 vez por dia útil
  const ACOES_PENDENCIAS = ["vencidos", "a_vencer", "declaracoes", "sem_emissor", "sem_restricao", "pasta_certificados", "faltando"];
  // "faltando" é grande: só entra se estiver marcada (as outras entram se não estiverem desmarcadas)
  const pendLigada = (pe, a) => (a === "faltando" ? pe[a] === true : pe[a] !== false);
  function ultimaPendencias() {
    return ACOES_PENDENCIAS.map((a) => ultimas[`automacao/${a}`]).filter(Boolean)
      .sort((x, y) => (x.criado_em < y.criado_em ? 1 : -1))[0];
  }
  function proximaDiaUtil(hora) {
    if (!sistemaLigado) return "—";
    const [h, m] = String(hora || "07:30").split(":").map(Number);
    const agora = new Date();
    const alvo = new Date(agora); alvo.setHours(h || 0, m || 0, 0, 0);
    const util = (d) => (d.getDay() || 7) <= 5;
    const feitaHoje = agenda.pendencias_dia === SMS.isoLocal(agora) || (agenda.pendencias_dia === undefined && alvo <= agora);
    if (!util(alvo) || feitaHoje) {
      do { alvo.setDate(alvo.getDate() + 1); } while (!util(alvo));
    } else if (alvo <= agora) return "em instantes";
    const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
    if (SMS.isoLocal(alvo) === SMS.isoLocal(agora) || SMS.isoLocal(alvo) === SMS.isoLocal(amanha)) return textoProxima(alvo);
    return `${DIAS_SEMANA[alvo.getDay() || 7]} ${pad(alvo.getDate())}/${pad(alvo.getMonth() + 1)} às ${horaDe(alvo)}`;
  }
  async function rodarPendencias() {
    const pe = confs.pendencias_auto || {};
    const teste = sistemaLigado ? !!((await SMS.lerConfig("sistema")).valor || {}).so_conferir : $("#so-conferir").checked;
    const acoes = ACOES_PENDENCIAS.filter((a) => pendLigada(pe, a));
    if (!acoes.length) return avisar("Marque pelo menos uma rotina em Configurações > Pendências do portal de Gestão.", "erro");
    if (!(await SMS.confirmar({
      titulo: "Rodar agora: Pendências do portal de Gestão?",
      texto: "As listas vêm do portal de Gestão e o robô grava no VLP. Vencidos (a lista do cartão do portal): certificado válido no OneDrive (ATIVOS), Drake, Asurre ou Kemis. CBSP/T-HUET a vencer em 30/90 dias: confere os fornecedores e põe na planilha quem não tem nada. Declarações CBSP/CPSO vencendo: procura o definitivo no OneDrive e nos fornecedores; no cadastro do colaborador cria a restrição (se ainda não houver) e o documento com o PDF. Sem emissor: lê o certificado (OCR) e compara com a lista do VLP.",
      detalhes: [["Rotinas", acoes.map((a) => SMS.nomeAcao({ sistema: "automacao", acao: a })).join("; ")],
        ["Modo", teste ? "teste (só confere: não grava)" : "GRAVA no VLP"]],
      confirmar: "Rodar agora",
    }))) return;
    try {
      for (const a of acoes) {
        const extra = a === "sem_emissor" && pe.limite_emissor ? { limite: pe.limite_emissor }
          : a === "faltando" && pe.limite_faltando ? { limite: pe.limite_faltando } : {};
        await SMS.criarTarefa("automacao", a, { conferir: teste, ...extra });
      }
      avisar("Pedido enviado. Acompanhe no Acompanhamento.", "ok");
      carregarTarefas();
    } catch (e) { /* criarTarefa já avisou */ }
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
    $("#c-envio").value = ["auto", "outlook", "gmail"].includes(e.envio) ? e.envio : "auto";
    $("#c-remetente").textContent = e.envio === "outlook"
      ? `Sai pelo Outlook do servidor${gm.usuario ? ", pela conta " + gm.usuario + " se ela estiver no Outlook" : ""}.`
      : (gm.usuario ? `Remetente: ${gm.usuario} (Acessos do robô).` : "O Gmail que envia fica em Acessos do robô.");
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
    const pz = confs.reef_auto_prazo || {};
    $("#c-prazo-inc").checked = pz.ligado !== false;
    $("#c-prazo-hora").value = pz.hora || "09:00";
    $("#c-prazo-titulo").value = pz.titulo || "Treinamento NR - prazo REEF";
    $("#c-prazo-texto").value = pz.texto || "";
    $("#c-prazo-email").value = pz.email_coordenacao ?? "coordenacao.sms@fratellicosulich.com.br";
    const at = confs.ativos_auto || {};
    $("#c-ativos-inc").checked = at.ligado !== false;
    $("#c-ativos-dia").value = String(at.dia || 1);
    $("#c-ativos-hora").value = at.hora || "06:00";
    const pe = confs.pendencias_auto || {};
    $("#c-pend-inc").checked = pe.ligado !== false;
    $("#c-pend-hora").value = pe.hora || "07:30";
    $("#c-pend-limite").value = pe.limite_emissor || 150;
    $("#c-pend-vencidos").checked = pe.vencidos !== false;
    $("#c-pend-avencer").checked = pe.a_vencer !== false;
    $("#c-pend-decl").checked = pe.declaracoes !== false;
    $("#c-pend-restricao").checked = pe.sem_restricao !== false;
    $("#c-pend-pasta").checked = pe.pasta_certificados !== false;
    $("#c-pend-faltando").checked = pe.faltando === true;
    $("#c-pend-limite-faltando").value = pe.limite_faltando ?? 300;
    $("#c-pend-limite-circ").value = pe.limite_circulares || 100;
    $("#c-pend-validades").value = pe.validades_cursos || "";
    $("#c-pend-emissor").checked = pe.sem_emissor !== false;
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
      assunto: $("#c-assunto").value, mensagem: $("#c-mensagem").value, msg_app: $("#c-msgapp").checked, envio: $("#c-envio").value };
    const kemis = { ...(confs.reef_auto_kemis || {}), ligado: $("#c-kemis-inc").checked,
      minutos: entre($("#c-kemis-min").value, 10, 720, 30), dias: entre($("#c-kemis-dias").value, 1, 365, 60) };
    const auto = { ...(confs.automacao_auto || {}), ligado: $("#c-auto-inc").checked,
      minutos: entre($("#c-auto-min").value, 10, 720, 30), dias: entre($("#c-auto-dias").value, 1, 365, 30),
      kemis: $("#c-auto-kemis").checked, asurre: $("#c-auto-asurre").checked, sharepoint: $("#c-auto-sp").checked };
    if (busca.ligado && !cursos.length) return avisar("Marque pelo menos um treinamento na busca diária.", "erro");
    if (busca.ligado && !email.para) return avisar("Preencha o destinatário do e-mail da REEF.", "erro");
    if (auto.ligado && !(auto.kemis || auto.asurre || auto.sharepoint)) return avisar("Marque pelo menos uma origem da Automação.", "erro");
    const prazo = { ...(confs.reef_auto_prazo || {}), ligado: $("#c-prazo-inc").checked, hora: $("#c-prazo-hora").value || "09:00",
      titulo: $("#c-prazo-titulo").value.trim(), texto: $("#c-prazo-texto").value.trim(),
      email_coordenacao: $("#c-prazo-email").value.trim() };
    if (prazo.ligado && (!prazo.titulo || !prazo.texto)) return avisar("Preencha o título e o texto da mensagem de cobrança.", "erro");
    const ativos = { ...(confs.ativos_auto || {}), ligado: $("#c-ativos-inc").checked,
      dia: entre($("#c-ativos-dia").value, 1, 7, 1), hora: $("#c-ativos-hora").value || "06:00" };
    const pend = { ...(confs.pendencias_auto || {}), ligado: $("#c-pend-inc").checked, hora: $("#c-pend-hora").value || "07:30",
      limite_emissor: entre($("#c-pend-limite").value, 10, 1000, 150),
      vencidos: $("#c-pend-vencidos").checked, a_vencer: $("#c-pend-avencer").checked,
      declaracoes: $("#c-pend-decl").checked, sem_emissor: $("#c-pend-emissor").checked, sem_restricao: $("#c-pend-restricao").checked, pasta_certificados: $("#c-pend-pasta").checked,
      faltando: $("#c-pend-faltando").checked, limite_faltando: entre($("#c-pend-limite-faltando").value, 0, 2000, 300),
      limite_circulares: entre($("#c-pend-limite-circ").value, 10, 1000, 100), validades_cursos: $("#c-pend-validades").value.trim() };
    delete pend.email; delete pend.cc;      // o e-mail do A vencer acabou (SMS, 29/12/2026)
    const bt = $("#bt-salvar-config");
    bt.disabled = true;
    let ok = true;
    for (const [chave, valor] of [["reef_auto_busca", busca], ["reef_email", email], ["reef_auto_kemis", kemis], ["automacao_auto", auto],
      ["reef_auto_prazo", prazo], ["ativos_auto", ativos], ["pendencias_auto", pend]]) {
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

  // ------------------------------------------------------------------ Erros para corrigir (só administradores)
  let errosTimer = 0;
  const agendarErros = () => { clearTimeout(errosTimer); errosTimer = setTimeout(carregarErros, 3000); };
  async function carregarErros() {
    const caixa = $("#erros");
    if (!caixa) return;
    if (!SMS.ehAdmin()) { caixa.hidden = true; return; }
    const { data, error } = await sb.rpc("erros_para_corrigir");
    if (error) { caixa.hidden = true; return; }
    const lista = Array.isArray(data) ? data : [];
    SMS.selarErros(lista.length);
    caixa.hidden = false;
    $("#erros-qtd").hidden = !lista.length;
    $("#erros-qtd").textContent = lista.length ? String(lista.length) : "";
    if (!lista.length) {
      $("#tab-erros").replaceChildren(el("div", { class: "vazio", text: "Nenhum erro para corrigir nos últimos 15 dias." }));
      $("#erros-info").textContent = `Conferido em ${SMS.dataHora(new Date().toISOString())}.`;
      return;
    }
    SMS.tabela($("#tab-erros"), [
      { chave: "nome", titulo: "Colaborador", fmt: (l) => el("span", {}, l.nome || "—",
        l.voltou ? el("span", { class: "chip erro voltou", text: "voltou", title: "Foi marcado como corrigido, mas o robô errou de novo depois" }) : "") },
      { chave: "tipo", titulo: "Tipo", nw: true },
      { chave: "onde", titulo: "Onde", nw: true },
      { chave: "curso", titulo: "Curso", nw: true },
      { chave: "motivo", titulo: "O que aconteceu" },
      { chave: "unidade", titulo: "Unidade" },
      { chave: "ultima", titulo: "Última vez", nw: true, fmt: (l) => SMS.dataHora(l.ultima) },
      { chave: "vezes", titulo: "Vezes", num: true },
      { chave: "x", titulo: "", nw: true, fmt: (l) => el("span", { class: "erros-acoes" },
        el("a", { class: "link", href: "acompanhamento.html#tarefa=" + encodeURIComponent(l.tarefa_id), text: "Ver tarefa" }),
        el("button", { class: "bt pequeno linha", type: "button", onclick: () => marcarCorrigido(l) }, SMS.icone("salvar"), "Corrigido")) },
    ], lista, (l) => (l.tipo === "Erro" ? "erro" : "atencao"));
    $("#erros-info").textContent = `Conferido em ${SMS.dataHora(new Date().toISOString())}. "Vezes" conta quantas rodadas deram o mesmo problema.`;
  }
  async function marcarCorrigido(l) {
    const { error } = await sb.rpc("marcar_erro_corrigido", { p_chave: l.chave });
    if (error) return SMS.avisar("Não consegui marcar: " + error.message, "erro");
    SMS.avisar(`${l.nome || "Item"}: marcado como corrigido.`, "ok");
    carregarErros();
  }

  // ------------------------------------------------------------------ últimas tarefas (para os cartões das telas manuais e o "O que roda sozinho")
  async function carregarTarefas() {
    // última execução automática de cada rotina
    const [{ data }, { data: at }] = await Promise.all([
      sb.from("tarefas").select("sistema,acao,status,criado_em").eq("automatica", true)
        .in("acao", ["buscar", "kemis", "executar", "cobrar"]).order("criado_em", { ascending: false }).limit(30),
      // ativos e pendências do portal: a última, automática ou pedida pelo "Rodar agora"
      sb.from("tarefas").select("sistema,acao,status,criado_em").eq("sistema", "automacao")
        .in("acao", ["ativos", ...ACOES_PENDENCIAS]).order("criado_em", { ascending: false }).limit(20),
    ]);
    ultimas = {};
    for (const t of [...(data || []), ...(at || [])]) { const k = `${t.sistema}/${t.acao}`; if (!ultimas[k]) ultimas[k] = t; }
    desenharRotina();
  }

  // (o quadro "Não leram a mensagem do app" fica no Acompanhamento)

  iniciar();
})();
