/* SMS Web – Observação: a sala do robô ao vivo.
 *
 * O robô trabalha em três filas ao mesmo tempo (robo_sms.py: REEF/Kemis, Automação e Pendências do portal).
 * Cada fila vira uma bancada da sala. A bancada mostra, ao vivo:
 *   - a tarefa que está nela agora (tarefas.status = 'rodando'),
 *   - o passo em linguagem simples (a última linha de tarefa_logs, traduzida pelo comum.js),
 *   - quanto já andou (tarefas.progresso) e como terminou a última (concluída, com pendência ou com erro).
 * A mesa de entrada mostra a fila de espera (tarefas.status = 'pendente').
 * Nada aqui pede nem cancela tarefa: a tela é só para olhar.
 */
(function () {
  "use strict";
  const { sb, el, $ } = SMS;
  const SVG = "http://www.w3.org/2000/svg";

  // as mesmas filas do robô (robo_sms.py → Robo.FILAS e fila_da_tarefa)
  const ACOES_PENDENCIAS = new Set(["vencidos", "a_vencer", "declaracoes", "sem_emissor", "sem_restricao", "faltando"]);
  const filaDaTarefa = (t) => (t.sistema === "reef" ? "reef" : ACOES_PENDENCIAS.has(t.acao) ? "pendencias" : "automacao");

  const BANCADAS = [
    { fila: "reef", nome: "REEF / Kemis", faz: "Busca no VLP, formulário e e-mail da REEF, normativas do Kemis e o prazo de 3 dias das solicitações." },
    { fila: "automacao", nome: "Automação", faz: "Kemis, Asurre e SharePoint para o VLP (CBSP, CPSO, CA-EBS, T-HUET) e os certificados lidos por OCR." },
    { fila: "pendencias", nome: "Pendências do portal", faz: "Vencidos, a vencer 30/90 dias, declarações, documentos sem emissor e sem restrição." },
  ];
  const NOME_FILA = Object.fromEntries(BANCADAS.map((b) => [b.fila, b.nome]));

  // nome curto da tarefa, para caber na placa da bancada (o nome inteiro fica no Acompanhamento)
  const CURTO = {
    "reef/buscar": "Busca da REEF no VLP",
    "reef/regerar": "Ajuste do formulário",
    "reef/enviar": "E-mail da REEF e lançamento",
    "reef/lancar": "Lançamento no VLP",
    "reef/kemis": "Normativas do Kemis",
    "reef/cobrar": "Prazo e mensagem no app",
    "automacao/ler_arquivos": "Leitura de PDFs (OCR)",
    "automacao/anexar": "Certificados para o VLP",
    "automacao/procurar_sp": "Busca no SharePoint",
    "automacao/executar": "Externos para o VLP",
    "automacao/ativos": "Ativos sem CBSP/T-HUET",
    "automacao/vencidos": "Vencidos do portal",
    "automacao/a_vencer": "A vencer 30/90 dias",
    "automacao/declaracoes": "Declarações para definitivo",
    "automacao/sem_restricao": "Documentos sem restrição",
    "automacao/faltando": "Faltando no cadastro",
    "automacao/sem_emissor": "Documentos sem emissor",
  };
  const curto = (t) => CURTO[`${t.sistema}/${t.acao}`] || SMS.nomeAcao(t);

  // ---------------------------------------------------------------- o boneco, em pixel
  // Um caractere por quadradinho; "." é vazio. C cabelo, S pele, N sombra da pele, E olho, T camisa, W gola.
  const CORPO = [
    "....CCCCCC....",
    "..CCCCCCCCCC..",
    "..CCCCCCCCCC..",
    "..CSSSSSSSSC..",
    "..CSSSSSSSSC..",
    "..CSSSSSSSSC..",
    "...SSSNNSSS...",
    "....SSSSSS....",
    ".....NNNN.....",
    "..TTTTTTTTTT..",
    ".TTTTWWWWTTTT.",
    ".TTTTTWWTTTTT.",
    ".TTTTTTTTTTTT.",
    ".TTTTTTTTTTTT.",
  ];
  const OLHOS = [[3, 4, 2, 1], [9, 4, 2, 1]];          // x, y, largura, altura
  const MAOS = { e: [1, 14, 3, 1], d: [10, 14, 3, 1] };

  function quad(x, y, w, h, classe) {
    const r = document.createElementNS(SVG, "rect");
    r.setAttribute("x", x); r.setAttribute("y", y);
    r.setAttribute("width", w); r.setAttribute("height", h);
    r.setAttribute("class", classe);
    return r;
  }
  function grupo(classe, ...filhos) {
    const g = document.createElementNS(SVG, "g");
    g.setAttribute("class", classe);
    g.append(...filhos);
    return g;
  }
  /** Desenha o mapa de caracteres juntando os quadrados vizinhos iguais (menos elementos na tela). */
  function desenhar(mapa) {
    const partes = [];
    mapa.forEach((linha, y) => {
      let x = 0;
      while (x < linha.length) {
        const c = linha[x];
        if (c === ".") { x++; continue; }
        let n = 1;
        while (linha[x + n] === c) n++;
        partes.push(quad(x, y, n, 1, "p-" + c));
        x += n;
      }
    });
    return partes;
  }
  function boneco() {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", "obs-boneco");
    svg.setAttribute("viewBox", "0 0 14 15");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.append(
      grupo("obs-corpo", ...desenhar(CORPO), grupo("obs-olhos", ...OLHOS.map((o) => quad(o[0], o[1], o[2], o[3], "p-E")))),
      grupo("obs-mao obs-mao-e", quad(...MAOS.e, "p-S")),
      grupo("obs-mao obs-mao-d", quad(...MAOS.d, "p-S")),
    );
    return svg;
  }

  // ---------------------------------------------------------------- montar a sala
  const est = {};              // fila -> peças da bancada na tela
  let entrada = null;          // a mesa de entrada (fila de espera)
  let quadroDetalhe = null, abertaAgora = null, seguindo = null;

  function montarBancada(b) {
    const balaoTxt = el("span", { text: "…" });
    const barra = el("i");
    const selo = el("span", { class: "status pendente", text: "…" });
    const sub = el("span", { class: "obs-sub" });
    const placa = el("button", { class: "obs-placa", type: "button", "aria-pressed": "false" },
      el("span", { class: "obs-nome", text: b.nome }), selo, sub, el("span", { class: "obs-barra" }, barra));
    placa.addEventListener("click", () => abrirDetalhe(b.fila));
    const tela = el("div", { class: "obs-tela" }, el("i"), el("i"), el("i"));
    const caixa = el("div", { class: "obs-estacao desligada", dataset: { fila: b.fila, cor: b.fila } },
      el("div", { class: "obs-balao" }, balaoTxt),
      el("div", { class: "obs-posto" },
        el("div", { class: "obs-monitor" }, el("div", { class: "obs-caixa" }, tela), el("div", { class: "obs-pe" })),
        boneco(),
        el("div", { class: "obs-teclado" }),
        el("div", { class: "obs-mesa" })),
      placa);
    SMS.dica(placa, b.faz);
    return { b, caixa, balaoTxt, barra, selo, sub, placa, tarefa: null, passo: "", contador: "" };
  }

  function montarEntrada() {
    const caixas = el("div", { class: "obs-caixas" });
    const vazia = el("p", { class: "obs-vazia", text: "Sem fila" });
    const sub = el("span", { class: "obs-sub", text: "Nada esperando" });
    const caixa = el("div", { class: "obs-estacao obs-entrada parada", dataset: { cor: "entrada" } },
      el("div", { class: "obs-balao" }, el("span", { text: "Tarefas que chegaram e esperam a vez da fila delas." })),
      el("div", { class: "obs-posto" }, vazia, caixas, el("div", { class: "obs-mesa" })),
      el("div", { class: "obs-placa obs-placa-fixa" }, el("span", { class: "obs-nome", text: "Mesa de entrada" }), sub));
    return { caixa, caixas, vazia, sub };
  }

  // ---------------------------------------------------------------- estado que vem do banco
  let roboLigado = false, roboInfo = null;
  const porId = new Map();     // id da tarefa -> tarefa
  let pendentes = [], hoje = [];

  async function carregar() {
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
    const [fila, doDia] = await Promise.all([
      sb.from("tarefas").select("*").in("status", ["pendente", "rodando"]).order("criado_em").limit(60),
      sb.from("tarefas").select("*").gte("criado_em", inicio.toISOString()).order("criado_em", { ascending: false }).limit(250),
    ]);
    porId.clear();
    for (const t of [...(doDia.data || []), ...(fila.data || [])]) porId.set(t.id, t);
    const todas = [...porId.values()];
    pendentes = todas.filter((t) => t.status === "pendente").sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    hoje = todas.filter((t) => t.criado_em >= inicio.toISOString());
    pintar();
  }

  /** A tarefa que está em cada fila agora: o robô diz em robo_status.info.filas; sem isso, vale o status. */
  function tarefaDaFila(f) {
    const id = roboInfo && roboInfo.filas ? roboInfo.filas[f] : null;
    if (id && porId.has(id)) return porId.get(id);
    return [...porId.values()].find((t) => t.status === "rodando" && filaDaTarefa(t) === f) || null;
  }
  /** A última que já terminou naquela fila hoje (para a bancada mostrar como foi). */
  function ultimaDaFila(f) {
    return hoje.filter((t) => filaDaTarefa(t) === f && SMS.terminou(t))
      .sort((a, b) => String(b.terminado_em || b.criado_em).localeCompare(String(a.terminado_em || a.criado_em)))[0] || null;
  }

  function pintar() {
    $("#obs-sala").classList.toggle("apagada", !roboLigado);
    let trabalhando = 0;
    for (const b of BANCADAS) {
      const e = est[b.fila];
      const t = tarefaDaFila(b.fila);
      const ult = ultimaDaFila(b.fila);
      e.tarefa = t;
      if (t) trabalhando++;

      let situacao = !roboLigado ? "desligada" : t ? "rodando" : "parada";
      const erros = ult ? (ult.resumo || {}).erros || 0 : 0;
      const comErro = !t && ult && (ult.status === "erro" || erros > 0);
      e.caixa.className = "obs-estacao " + situacao + (comErro ? " com-erro" : "");

      // selo e linha de baixo
      if (t) {
        e.selo.className = "status " + t.status;
        e.selo.textContent = SMS.nomeStatus(t.status);
        e.sub.textContent = curto(t) + (t.automatica ? " (automático)" : "");
        const p = t.progresso;
        e.barra.style.width = p && p.total ? Math.round((100 * p.atual) / p.total) + "%" : "6%";
      } else if (!roboLigado) {
        e.selo.className = "status erro";
        e.selo.textContent = "Robô desligado";
        e.sub.textContent = roboInfo ? "Visto " + SMS.haQuanto(roboInfo.visto_em) : "Nunca se conectou";
        e.barra.style.width = "0";
      } else {
        e.selo.className = "status " + (ult ? ult.status : "pendente");
        e.selo.textContent = ult ? "Última: " + SMS.nomeStatus(ult.status) : "Livre";
        e.sub.textContent = ult ? curto(ult) + ", " + SMS.hora(ult.terminado_em || ult.criado_em) : "Esperando tarefa";
        e.barra.style.width = ult ? "100%" : "0";
      }

      // balão: o passo de agora, ou como terminou a última
      let fala;
      if (!roboLigado) fala = "Robô desligado. As tarefas ficam na fila até ele ligar.";
      else if (t && t.status === "pendente") fala = "Peguei uma tarefa, começando…";
      else if (t) fala = (e.passo || "Começando: " + curto(t) + "…") + (e.contador ? " (" + e.contador + ")" : "");
      else if (ult && ult.status === "erro") fala = "Parei com erro: " + (ult.erro || "veja o Acompanhamento") + ".";
      else if (ult && erros) fala = "Terminei, mas " + erros + (erros === 1 ? " colaborador deu" : " colaboradores deram") + " erro.";
      else if (ult) fala = "Terminei " + SMS.hora(ult.terminado_em || ult.criado_em) + ": " + (SMS.resumoCurto(ult) || "tudo certo") + ".";
      else fala = "Sem tarefa agora. Fico de olho na fila.";
      e.balaoTxt.textContent = fala;
      if (!t) { e.passo = ""; e.contador = ""; }

      // o dorminhoco só com o robô desligado
      const zzz = e.caixa.querySelector(".obs-zzz");
      if (!roboLigado && !zzz) e.caixa.querySelector(".obs-posto").append(el("div", { class: "obs-zzz", "aria-hidden": "true" }, el("i", { text: "z" }), el("i", { text: "z" }), el("i", { text: "z" })));
      if (roboLigado && zzz) zzz.remove();
    }

    // mesa de entrada
    entrada.caixas.replaceChildren(...pendentes.slice(0, 6).map(() => el("i")));
    entrada.vazia.hidden = pendentes.length > 0;
    entrada.sub.textContent = pendentes.length
      ? pendentes.length + (pendentes.length === 1 ? " tarefa esperando" : " tarefas esperando")
      : "Nada esperando";
    entrada.caixa.className = "obs-estacao obs-entrada " + (pendentes.length ? "parada" : "desligada");

    // plaquetas do alto
    const feitas = hoje.filter((t) => t.status === "concluida").length;
    const comErro = hoje.filter((t) => t.status === "erro").length;
    $("#obs-chips").replaceChildren(
      chip("Bancadas", "3 filas ao mesmo tempo"),
      chip("Trabalhando", trabalhando, trabalhando ? "ok" : ""),
      chip("Na fila", pendentes.length, pendentes.length ? "atencao" : ""),
      chip("Concluídas hoje", feitas),
      chip("Com erro hoje", comErro, comErro ? "erro" : ""),
    );
    if (abertaAgora) abrirDetalhe(abertaAgora, true);
  }
  const chip = (k, v, c) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }));

  // ---------------------------------------------------------------- detalhe de uma bancada
  function abrirDetalhe(fila, manter) {
    const b = BANCADAS.find((x) => x.fila === fila);
    const e = est[fila];
    if (abertaAgora === fila && !manter) return fecharDetalhe();
    abertaAgora = fila;
    for (const x of BANCADAS) est[x.fila].placa.setAttribute("aria-pressed", String(x.fila === fila));
    const t = e.tarefa || ultimaDaFila(fila);
    $("#obs-detalhe").hidden = false;
    $("#obs-detalhe-tit").textContent = "Bancada " + b.nome;
    $("#obs-detalhe-faz").textContent = b.faz;
    $("#obs-ir").href = t ? "acompanhamento.html#tarefa=" + encodeURIComponent(t.id) : "acompanhamento.html";
    $("#obs-detalhe-vazio").hidden = !!t;
    $("#obs-detalhe-vazio").textContent = "Nenhuma tarefa desta fila hoje.";
    $("#obs-detalhe-quadro").hidden = !t;
    if (t && seguindo !== t.id) { seguindo = t.id; quadroDetalhe.seguir(t); }
    if (!manter) $("#obs-detalhe").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function fecharDetalhe() {
    abertaAgora = null;
    seguindo = null;
    quadroDetalhe.esconder();
    $("#obs-detalhe").hidden = true;
    for (const x of BANCADAS) est[x.fila].placa.setAttribute("aria-pressed", "false");
  }

  // ---------------------------------------------------------------- atividade (o registro ao vivo)
  const MAX_FEED = 80;
  const vistos = new Set();
  function anotar(fila, texto, tipo, em, nova) {
    const caixa = $("#obs-feed");
    $("#obs-feed-vazio").hidden = true;
    const linha = el("div", { class: "obs-linha " + (tipo || "") + (nova ? " nova" : ""), dataset: { fila } },
      el("span", { class: "obs-h", text: SMS.hora(em) }),
      el("span", { class: "obs-quem", text: NOME_FILA[fila] || fila }),
      el("span", { class: "obs-txt", text: texto }));
    caixa.prepend(linha);
    while (caixa.children.length > MAX_FEED) caixa.lastElementChild.remove();
  }
  const buscando = new Set();
  /** Uma linha do registro do robô: vira o balão da bancada e entra na Atividade. */
  function logDoRobo(l, nova) {
    if (vistos.has(l.id)) return;
    const t = porId.get(l.tarefa_id);
    // a 1ª linha de uma tarefa costuma chegar antes da própria tarefa: busca e tenta de novo
    if (!t) {
      if (!buscando.has(l.tarefa_id)) {
        buscando.add(l.tarefa_id);
        sb.from("tarefas").select("*").eq("id", l.tarefa_id).maybeSingle().then(({ data }) => {
          buscando.delete(l.tarefa_id);
          if (!data) return;
          porId.set(data.id, data);
          logDoRobo(l, nova);
        });
      }
      return;
    }
    vistos.add(l.id);
    if (vistos.size > 3000) vistos.clear();
    const fila = filaDaTarefa(t);
    const e = est[fila];
    const p = SMS.traduzirLog(l.linha);
    if (!p || !p.texto) return;
    if (p.tipo === "contador") { if (e) e.contador = p.texto; }
    else if (e) { e.passo = p.texto; e.contador = ""; }
    if (e && e.tarefa && e.tarefa.id === l.tarefa_id) {
      e.balaoTxt.textContent = e.passo + (e.contador ? " (" + e.contador + ")" : "");
    }
    const tipo = p.tipo === "erro" || p.tipo === "fim-erro" ? "erro" : p.tipo === "ok" || p.tipo === "fim" ? "ok" : "";
    if (p.tipo !== "contador") anotar(fila, p.texto, tipo, l.em, nova);
  }
  /** Ao abrir a tela, pega as últimas linhas das tarefas de hoje para a Atividade já nascer com conteúdo. */
  async function logsRecentes() {
    const ids = [...porId.values()].filter((t) => t.status === "rodando" || SMS.terminou(t)).slice(0, 12).map((t) => t.id);
    if (!ids.length) return;
    const { data } = await sb.from("tarefa_logs").select("id,tarefa_id,em,linha").in("tarefa_id", ids).order("id", { ascending: false }).limit(120);
    for (const l of (data || []).slice().reverse()) logDoRobo(l, false);
  }

  // ---------------------------------------------------------------- relógio da parede
  function relogio() {
    const r = $("#obs-relogio");
    const d = new Date();
    r.style.setProperty("--m", d.getMinutes() * 6 + "deg");
    r.style.setProperty("--h", ((d.getHours() % 12) * 30 + d.getMinutes() * 0.5) + "deg");
  }

  // ---------------------------------------------------------------- início
  async function iniciar() {
    if (!(await SMS.iniciarPagina("observacao"))) return;
    const bancadas = $("#obs-bancadas");
    for (const b of BANCADAS) { est[b.fila] = montarBancada(b); bancadas.append(est[b.fila].caixa); }
    entrada = montarEntrada();
    bancadas.append(entrada.caixa);
    quadroDetalhe = SMS.QuadroTarefa($("#obs-detalhe-quadro"));
    $("#obs-fechar").addEventListener("click", fecharDetalhe);

    relogio();
    setInterval(relogio, 20000);

    SMS.vigiarRobo((info) => {
      roboLigado = info.estado !== "desligado";
      roboInfo = info.r ? { visto_em: info.r.visto_em, filas: (info.r.info || {}).filas || {} } : null;
      pintar();
    });
    SMS.vigiarSistema((s) => {
      const q = $("#obs-quadro");
      q.className = "obs-quadro " + (s.estado === "ligado" ? "ligado" : s.estado === "erro" ? "erro" : "");
      $("#obs-quadro-est").textContent = s.estado === "ligado" ? (s.v && s.v.so_conferir ? "SÓ CONFERIR" : "LIGADO")
        : s.estado === "erro" ? "PAROU" : "DESLIGADO";
      SMS.dica(q, s.detalhe);
    });

    await carregar();
    await logsRecentes();

    let espera = null;
    sb.channel("obs-tarefas").on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, (p) => {
      if (p.new && p.new.id) porId.set(p.new.id, p.new);
      clearTimeout(espera);
      espera = setTimeout(carregar, 400);
    }).subscribe();
    sb.channel("obs-logs").on("postgres_changes", { event: "INSERT", schema: "public", table: "tarefa_logs" }, (p) => {
      if (p.new) logDoRobo(p.new, true);
    }).subscribe();
    setInterval(carregar, 15000);
  }

  iniciar();
})();
