/*
 * Central do robô (central.html) – releitura do Painel. Página NOVA e independente:
 * usa só o comum.js (login, banco, tarefas) e não mexe nas telas atuais.
 * Tudo que vem do banco é mostrado com textContent (nunca como HTML).
 */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;
  const pad = (n) => String(n).padStart(2, "0");
  const hhmm = (d) => { d = d instanceof Date ? d : new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const ddmm = (d) => { d = d instanceof Date ? d : new Date(d); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const MINUSC = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);
  const nomeBonito = (s) => String(s || "").trim().split(/\s+/).map((p, i) => {
    const u = p.toUpperCase();
    if (i > 0 && MINUSC.has(u)) return u.toLowerCase();
    return u.charAt(0) + u.slice(1).toLowerCase();
  }).join(" ");
  const iniciais = (s) => { const p = String(s || "").trim().split(/\s+/).filter((x) => !MINUSC.has(x.toUpperCase())); return ((p[0] || "?")[0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase(); };
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const CURSOS_REEF = ["NR-12", "NR-20/26", "NR-11/17"];
  const DIAS_SEM_LER = 2;

  // rotinas do automático
  const ROT = {
    "automacao/executar": { curto: "Externos", conf: "automacao_auto", agenda: "automacao",
      texto: "Procura cursos concluídos no Kemis, Asurre e SharePoint e atualiza as solicitações no VLP." },
    "reef/kemis": { curto: "Normativas", conf: "reef_auto_kemis", agenda: "reef_kemis",
      texto: "Marca como Apto no VLP quem teve certificado aprovado no Kemis." },
    "reef/buscar": { curto: "REEF", conf: "reef_auto_busca", dia: "reef_busca_dia", hora: "07:00",
      texto: "Vê quem vence NR-12, NR-20/26 ou NR-11/17, monta o formulário e manda para a REEF." },
    "reef/cobrar": { curto: "Mensagem no VLP", conf: "reef_auto_prazo", dia: "reef_prazo_dia", hora: "09:00",
      texto: "Acerta o prazo das solicitações, cobra pelo app quem não mandou certificado e confere quem leu." },
    "automacao/ativos": { curto: "Ativos sem CBSP/T-HUET", conf: "ativos_auto", semana: "ativos_semana", hora: "06:00", opcional: true,
      texto: "Uma vez por semana: quem está ativo no VLP sem nenhum CBSP ou T-HUET – procura o certificado na pasta ATIVOS do SharePoint e lança no VLP." },
  };
  const DIAS_SEMANA = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];
  const CURTO = { "reef/enviar": "REEF: e-mail enviado", "reef/lancar": "Solicitações no VLP", "reef/regerar": "Ajuste do formulário",
    "automacao/ler_arquivos": "Leitura de PDFs", "automacao/anexar": "Certificados → VLP" };
  const curto = (t) => (ROT[`${t.sistema}/${t.acao}`] || {}).curto || CURTO[`${t.sistema}/${t.acao}`] || SMS.nomeAcao(t);

  // ------------------------------------------------------------------ estado
  let eu = "";
  let confs = {};
  let roboInfo = { estado: "desligado", texto: "Robô…", detalhe: "" };
  let sist = { estado: "desligado", v: {} };
  let hoje = [];            // tarefas criadas hoje (asc)
  let ultimas = {};         // "sistema/acao" -> última concluída
  let pend = [];            // pendências do Início
  let modoTesteLocal = false;
  const agenda = () => (roboInfo.r && roboInfo.r.info && roboInfo.r.info.agenda) || {};
  const chaveRobo = () => (roboInfo.r && roboInfo.r.info && roboInfo.r.info.chave) || null;
  // rotinas opcionais (semanal dos ativos) só entram no automático se ligadas de propósito
  const incluido = (k) => (k === "ativos_auto" ? (confs[k] || {}).ligado === true : (confs[k] || {}).ligado !== false);
  const ligado = () => sist.estado === "ligado";
  const modoTeste = () => (ligado() ? !!sist.v.so_conferir : modoTesteLocal);
  const vistos = () => ((confs.msg_tratados || {}).central_vistos || {});

  // ------------------------------------------------------------------ próximas execuções
  function minutosDe(k) { return Math.max(parseInt((confs[ROT[k].conf] || {}).minutos, 10) || 30, 10); }
  function proxIntervalo(k) {
    if (!ligado() || !incluido(ROT[k].conf)) return null;
    const ult = agenda()[ROT[k].agenda], agora = new Date();
    if (!ult) return agora;
    const p = new Date(new Date(ult).getTime() + minutosDe(k) * 60000);
    return p <= agora ? agora : p;
  }
  function proxDiaria(k) {
    if (!ligado() || !incluido(ROT[k].conf)) return null;
    const [h, m] = String((confs[ROT[k].conf] || {}).hora || ROT[k].hora).split(":").map(Number);
    const alvo = new Date(); alvo.setHours(h || 0, m || 0, 0, 0);
    if (agenda()[ROT[k].dia] === SMS.isoLocal(new Date())) { alvo.setDate(alvo.getDate() + 1); return alvo; }
    return alvo <= new Date() ? new Date() : alvo;
  }
  function semanaIso(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dia = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dia);
    const ano = t.getUTCFullYear();
    return `${ano}-S${pad(Math.ceil(((t - Date.UTC(ano, 0, 1)) / 86400000 + 1) / 7))}`;
  }
  function proxSemanal(k) {
    if (!ligado() || !incluido(ROT[k].conf)) return null;
    const c = confs[ROT[k].conf] || {};
    const [h, m] = String(c.hora || ROT[k].hora).split(":").map(Number);
    const dia = Math.min(Math.max(parseInt(c.dia, 10) || 1, 1), 7);
    const agora = new Date();
    const alvo = new Date(agora); alvo.setHours(h || 0, m || 0, 0, 0);
    alvo.setDate(alvo.getDate() + (dia - (agora.getDay() || 7)));        // o dia escolhido nesta semana
    if (agenda()[ROT[k].semana] === semanaIso(agora)) { alvo.setDate(alvo.getDate() + 7); return alvo; }
    return alvo <= agora ? agora : alvo;
  }
  const proxima = (k) => (ROT[k].semana ? proxSemanal(k) : ROT[k].dia ? proxDiaria(k) : proxIntervalo(k));
  function textoQuando(d) {
    if (!d) return "—";
    if (d - new Date() < 60000) return "agora";
    if (SMS.isoLocal(d) === SMS.isoLocal(new Date())) return hhmm(d);
    const amanha = new Date(); amanha.setDate(amanha.getDate() + 1);
    return SMS.isoLocal(d) === SMS.isoLocal(amanha) ? `amanhã ${hhmm(d)}` : `${ddmm(d)} ${hhmm(d)}`;
  }
  function proximaRodada() {
    const ds = ["automacao/executar", "reef/kemis"].map(proxIntervalo).filter(Boolean);
    return ds.length ? new Date(Math.min(...ds)) : null;
  }

  // ------------------------------------------------------------------ carregar
  async function carregarConfs() {
    const { data } = await sb.from("configuracoes").select("chave,valor");
    confs = {};
    for (const c of data || []) confs[c.chave] = c.valor || {};
  }
  async function carregarHoje() {
    const ini = new Date(); ini.setHours(0, 0, 0, 0);
    const { data } = await sb.from("tarefas").select("id,sistema,acao,status,automatica,criado_em,terminado_em,resumo,erro,criado_por_email,parametros,progresso")
      .gte("criado_em", ini.toISOString()).order("criado_em", { ascending: true }).limit(600);
    hoje = data || [];
  }
  async function carregarUltimas() {
    const { data } = await sb.from("tarefas").select("id,sistema,acao,status,automatica,criado_em,terminado_em,resumo,erro,parametros")
      .eq("status", "concluida").in("acao", ["executar", "kemis", "buscar", "cobrar", "ativos"]).order("criado_em", { ascending: false }).limit(80);
    ultimas = {};
    for (const t of data || []) { const k = `${t.sistema}/${t.acao}`; if (!ultimas[k]) ultimas[k] = t; }
  }

  let recarregando = null;
  async function recarregar() {
    if (recarregando) return recarregando;
    recarregando = (async () => {
      try {
        await Promise.all([carregarConfs(), carregarHoje(), carregarUltimas()]);
        await montarPendencias();
        desenhar();
      } catch (e) {
        avisar("Não consegui atualizar a Central: " + e.message, "erro");
      } finally { recarregando = null; }
    })();
    return recarregando;
  }
  let timerRec = null;
  const recarregarLogo = () => { clearTimeout(timerRec); timerRec = setTimeout(recarregar, 900); };

  // ------------------------------------------------------------------ acessos (mesma regra do Painel)
  const ACESSOS = [["vlp", "VLP", "nosso sistema — onde o robô grava"], ["kemis", "Kemis", "fornecedor · cursos e certificados"],
    ["asurre", "Asurre", "fornecedor · cursos e certificados"], ["microsoft", "SharePoint", "documentos de fornecedores (conta Microsoft)"],
    ["gmail", "Gmail", "envia o e-mail da REEF"]];
  function estadoAcesso(sec) {
    const a = (confs.acessos || {})[sec] || {};
    if (!a.usuario || !a.senha) {
      if (sec === "microsoft") return { classe: "", rotulo: "não salva (opcional)" };
      if (sec === "gmail" && (confs.reef_email || {}).envio !== "gmail") return { classe: "", rotulo: "não salva (opcional)" };
      return { classe: "erro", rotulo: "falta a senha" };
    }
    const ch = chaveRobo();
    if (ch && a.chave !== ch.id) return { classe: "atencao", rotulo: "digite a senha de novo" };
    return { classe: "ok", rotulo: "acesso ok", quando: a.em ? `salva em ${SMS.dataHora(a.em)}${a.por ? " por " + String(a.por).split("@")[0] : ""}` : "" };
  }
  function acessosPrecisos() {
    const k = confs.reef_auto_kemis || {}, a = confs.automacao_auto || {};
    const autoLig = a.ligado !== false;
    return { vlp: true, kemis: k.ligado !== false || (autoLig && a.kemis !== false), asurre: autoLig && a.asurre !== false,
      gmail: (confs.reef_auto_busca || {}).ligado !== false && (confs.reef_email || {}).envio === "gmail" };
  }

  // ------------------------------------------------------------------ vistos ("Marcar como visto" / "Está certo")
  async function marcarVisto(chave, texto) {
    const { data } = await sb.from("configuracoes").select("valor").eq("chave", "msg_tratados").maybeSingle();
    if (!data) return avisar("Ligue o robô uma vez (ou rode o 04_prazo_mensagens.sql) para poder marcar.", "erro");
    const valor = { ...(data.valor || {}) };
    valor.central_vistos = { ...(valor.central_vistos || {}), [chave]: { por: eu, em: new Date().toISOString() } };
    const { error } = await sb.from("configuracoes").update({ valor }).eq("chave", "msg_tratados");
    if (error) return avisar("Não consegui marcar: " + error.message, "erro");
    confs.msg_tratados = valor;
    avisar(texto || "Marcado.", "ok");
    await montarPendencias();
    desenhar();
  }
  async function marcarTratado(l) {
    const { data } = await sb.from("configuracoes").select("valor").eq("chave", "msg_tratados").maybeSingle();
    if (!data) return avisar("Ligue o robô uma vez para poder marcar como tratado.", "erro");
    const valor = { ...(data.valor || {}), [`${l.mensagem_id}|${l.nome}`]: { por: eu, em: new Date().toISOString() } };
    const { error } = await sb.from("configuracoes").update({ valor }).eq("chave", "msg_tratados");
    if (error) return avisar("Não consegui marcar: " + error.message, "erro");
    confs.msg_tratados = valor;
    avisar(`${nomeBonito(l.nome)}: marcado como tratado.`, "ok");
    await montarPendencias();
    desenhar();
  }

  // ------------------------------------------------------------------ pendências ("Para você resolver")
  function dataBr(txt) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(txt || "");
    return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) : null;
  }
  const ORDEM_PEND = { urgente: 0, erro: 1, atencao: 2, info: 3, aviso: 4 };
  async function montarPendencias() {
    const itens = [];
    const vis = vistos();
    if (roboInfo.estado === "desligado") {
      itens.push({ peso: "urgente", rotulo: "Robô desligado", classe: "erro", titulo: "O robô está desligado no servidor",
        texto: (roboInfo.detalhe || "") + " Para ligar, abra o INICIAR_ROBO.bat no servidor." });
    }
    if (sist.estado === "erro") {
      itens.push({ peso: "urgente", rotulo: "Parado por erro", classe: "erro", meta: sist.v.parado_em ? "parou às " + hhmm(sist.v.parado_em) : "",
        titulo: "O automático parou por causa de um erro", texto: sist.v.parado_por_erro || "",
        acoes: [{ txt: "Ligar de novo", primario: true, fn: () => ligarAutomatico(true) },
          { href: "acompanhamento.html" + (sist.v.tarefa_erro ? "#tarefa=" + encodeURIComponent(sist.v.tarefa_erro) : ""), txt: "Ver o erro" }] });
    }
    const kc = confs.kemis_codigo || {};
    if (kc.pendente && !kc.codigo) {
      itens.push({ peso: "urgente", rotulo: "Código do Kemis", classe: "atencao", titulo: "O Kemis pediu um código de verificação",
        texto: "Veja o e-mail da conta do Kemis e digite o código aqui para o robô entrar.", codigoKemis: true });
    }
    const precisa = acessosPrecisos();
    for (const [sec, nome] of ACESSOS) {
      if (!precisa[sec]) continue;
      const e = estadoAcesso(sec);
      if (e.classe === "erro" || e.classe === "atencao") {
        itens.push({ peso: "erro", rotulo: "Acesso", classe: e.classe, titulo: `Senha do ${nome}: ${e.rotulo}`,
          texto: e.classe === "atencao" ? "A senha foi salva para outra chave do robô (robô reinstalado ou outro usuário do Windows)." : "Sem essa senha o robô não consegue entrar.",
          acoes: [{ txt: "Atualizar a senha", primario: true, fn: () => dialogoAcesso(sec, nome) }] });
      }
    }
    // automação: o que a última rodada deixou para você
    for (const ua of [ultimas["automacao/executar"], ultimas["automacao/ativos"]].filter(Boolean)) {
      const regs = await SMS.linhasDe("automacao_registros", ua.id);
      for (const r of regs) {
        const a = r.acao || "";
        let tipo = null;
        if (/^Conferir/.test(a)) tipo = "conferir";
        else if (/^Desligado – não criado/.test(a)) tipo = "desligado";
        else if (/^ERRO/.test(a)) tipo = "erro";
        if (!tipo) continue;
        const chave = `auto|${norm(r.nome)}|${r.curso}|${a}`;
        if (vis[chave]) continue;
        const meta = `${r.origem || "Automação"} · rodada das ${hhmm(ua.criado_em)}`;
        const verRodada = { href: "acompanhamento.html#tarefa=" + encodeURIComponent(ua.id), txt: "Ver na rodada" };
        if (tipo === "conferir") {
          itens.push({ peso: "atencao", rotulo: "Conferir certificado", classe: "atencao", meta, nome: r.nome, curso: r.curso,
            titulo: `${nomeBonito(r.nome)} · ${r.curso}`,
            texto: r.observacao || "O robô achou o curso concluído, mas precisa que você confira antes de gravar no VLP.",
            acoes: [{ txt: "Lançar com o PDF", primario: true, fn: () => irPara("mao", "pdf") }, verRodada,
              { txt: "Marcar como visto", fn: () => marcarVisto(chave, `${nomeBonito(r.nome)}: marcado como visto.`) }] });
        } else if (tipo === "desligado") {
          itens.push({ peso: "info", rotulo: "Confirmar", classe: "info", meta, nome: r.nome, curso: r.curso, confirmar: true,
            titulo: `${nomeBonito(r.nome)} · ${r.curso}`,
            texto: `Fez o curso${r.data_curso ? " em " + r.data_curso : ""}, mas está desligado no VLP. Por isso o robô não criou a solicitação.`
              + (r.observacao ? " " + r.observacao : ""),
            acoes: [{ txt: "Está certo", primario: true, fn: () => marcarVisto(chave, `${nomeBonito(r.nome)}: confirmado.`) }, verRodada] });
        } else {
          itens.push({ peso: "erro", rotulo: "Erro", classe: "erro", meta, nome: r.nome, curso: r.curso,
            titulo: `${nomeBonito(r.nome)} · ${r.curso}`, texto: r.observacao || "O robô não conseguiu gravar no VLP.",
            acoes: [verRodada, { txt: "Marcar como visto", fn: () => marcarVisto(chave) }] });
        }
      }
    }
    // Kemis: erros na última rodada
    const uk = ultimas["reef/kemis"];
    if (uk) {
      const cs = await SMS.linhasDe("reef_certificados", uk.id);
      for (const c of cs.filter((x) => /^ERRO/i.test(x.situacao || ""))) {
        const chave = `kemis|${norm(c.nome)}|${c.curso}|${c.situacao}`;
        if (vis[chave]) continue;
        itens.push({ peso: "erro", rotulo: "Erro no Kemis", classe: "erro", meta: `Kemis · rodada das ${hhmm(uk.criado_em)}`, nome: c.nome, curso: c.curso,
          titulo: `${nomeBonito(c.nome)} · ${c.curso}`, texto: c.situacao,
          acoes: [{ href: "acompanhamento.html#tarefa=" + encodeURIComponent(uk.id), txt: "Ver na rodada" }, { txt: "Marcar como visto", fn: () => marcarVisto(chave) }] });
      }
    }
    // busca da REEF de hoje com aviso (ex.: formulário em versão simples)
    const bh = [...hoje].reverse().find((t) => t.sistema === "reef" && t.acao === "buscar" && t.status === "concluida");
    if (bh && bh.resumo && bh.resumo.aviso && !vis["busca|" + bh.id]) {
      const simples = /vers[aã]o .*simples/i.test(bh.resumo.aviso);
      const protegida = /protegida/i.test(bh.resumo.aviso);
      const form = (bh.resumo.arquivos || []).find((a) => /formul/i.test(a.nome));
      itens.push({ peso: "aviso", rotulo: "Aviso", classe: "atencao", meta: `REEF · ${hhmm(bh.criado_em)}`,
        titulo: simples ? "O formulário da REEF saiu em versão simples" : "Aviso na busca da REEF",
        texto: simples ? `${protegida ? "A planilha modelo está protegida com senha. " : ""}Os ${bh.resumo.no_formulario ?? ""} colaboradores estão no arquivo, só o modelo é diferente.`.replace("Os  ", "Os ")
          : bh.resumo.aviso,
        acoes: [{ txt: "Marcar como visto", primario: true, fn: () => marcarVisto("busca|" + bh.id) },
          form ? { txt: "Baixar formulário", fn: () => SMS.baixar(form.caminho) } : null].filter(Boolean) });
    }
    // não leram a mensagem do app (mesma regra do Painel)
    const uc = ultimas["reef/cobrar"];
    if (uc) {
      const linhas = await SMS.linhasDe("reef_mensagens", uc.id);
      const trat = confs.msg_tratados || {};
      const agora = new Date();
      const nl = linhas.filter((l) => {
        if (l.status === "Lida" || l.status === "Não está na mensagem") return false;
        const env = dataBr(l.enviada_em);
        return env && (agora - env) / 86400000 >= DIAS_SEM_LER && !trat[`${l.mensagem_id}|${l.nome}`];
      }).map((l) => ({ ...l, dias: Math.floor((agora - dataBr(l.enviada_em)) / 86400000) })).sort((a, b) => b.dias - a.dias);
      if (nl.length) {
        itens.push({ peso: "info", rotulo: "App do VLP", classe: "info", meta: `conferido às ${hhmm(uc.terminado_em || uc.criado_em)}`,
          titulo: `${plural(nl.length, "colaborador não leu", "colaboradores não leram")} a mensagem do app`,
          texto: `Receberam há ${DIAS_SEM_LER} dias ou mais e ainda não leram (ou não têm o app). Ligue ou fale com a unidade e marque como tratado.`,
          naoLeram: nl });
      }
    }
    // tarefas pedidas à mão que deram erro hoje
    for (const t of hoje.filter((x) => x.status === "erro" && !x.automatica && !vis["tarefa|" + x.id])) {
      itens.push({ peso: "erro", rotulo: "Erro", classe: "erro", meta: `${hhmm(t.criado_em)} · pedido por ${String(t.criado_por_email || "").split("@")[0]}`,
        titulo: `${SMS.nomeAcao(t)} deu erro`, texto: t.erro || "",
        acoes: [{ href: "acompanhamento.html#tarefa=" + encodeURIComponent(t.id), txt: "Ver o erro" }, { txt: "Marcar como visto", fn: () => marcarVisto("tarefa|" + t.id) }] });
    }
    pend = itens.sort((a, b) => (ORDEM_PEND[a.peso] ?? 9) - (ORDEM_PEND[b.peso] ?? 9));
  }

  // ------------------------------------------------------------------ frases do que foi feito
  function frase(t) {
    const r = t.resumo || {};
    const k = `${t.sistema}/${t.acao}`;
    let titulo = SMS.nomeAcao(t), sub = SMS.resumoCurto(t), classe = "ok";
    if (t.status === "erro") classe = "erro";
    else if (t.status === "cancelada") classe = "";
    else if (t.status === "rodando" || t.status === "pendente") classe = "info";
    if (t.status === "concluida") {
      if (k === "automacao/executar") {
        titulo = `Conferiu ${plural(r.total ?? 0, "colaborador", "colaboradores")}${r.origens ? " no " + r.origens.replace(/, ([^,]*)$/, " e $1") : ""}`;
        sub = (r.gravados ? `${plural(r.gravados, "gravação", "gravações")} no VLP` : "Nada novo para gravar no VLP")
          + (r.pendentes ? ` · ${plural(r.pendentes, "caso deixado", "casos deixados")} para você` : "") + (r.conferir ? " · só conferindo" : "");
        if (r.pendentes) classe = "atencao";
      } else if (k === "automacao/ativos") {
        titulo = "Conferiu os ativos sem CBSP / T-HUET no VLP";
        sub = (r.gravados ? `${plural(r.gravados, "certificado lançado", "certificados lançados")} no VLP` : "Nada novo para lançar no VLP")
          + (r.pendentes ? ` · ${plural(r.pendentes, "caso deixado", "casos deixados")} para você` : "") + (r.conferir ? " · só conferindo" : "");
        if (r.pendentes) classe = "atencao";
      } else if (k === "reef/kemis") {
        titulo = `Conferiu ${plural(r.aprovados ?? 0, "certificado aprovado", "certificados aprovados")} no Kemis`;
        sub = r.atualizados ? `${plural(r.atualizados, "colaborador marcado", "colaboradores marcados")} como Apto` : "Nenhum colaborador novo para marcar como Apto";
        if (r.para_atualizar && !r.gravar) sub = `${r.para_atualizar} para marcar como Apto (só conferindo)`;
      } else if (k === "reef/buscar" || k === "reef/regerar") {
        const cursos = ((t.parametros || {}).cursos || CURSOS_REEF).join(", ").replace(/, ([^,]*)$/, " e $1");
        titulo = k === "reef/buscar" ? `Buscou no VLP quem vence ${cursos}` : "Ajustou o formulário da REEF";
        sub = (r.total != null ? `${r.total} encontrados · ` : "") + `${r.no_formulario ?? 0} no formulário da REEF` + (r.aviso ? " (versão simples)" : "");
        if (r.aviso) classe = "atencao";
      } else if (k === "reef/enviar") {
        titulo = "Enviou o formulário para a REEF";
        sub = `${plural(r.criadas ?? 0, "solicitação criada", "solicitações criadas")} no VLP` + (r.msg_app ? " · " + r.msg_app : "");
      } else if (k === "reef/cobrar") {
        titulo = "Fez a cobrança da REEF no app";
        sub = r.cobrados ? `${plural(r.cobrados, "colaborador cobrado", "colaboradores cobrados")} · ${r.nao_lidas ?? 0} sem ler` : "Sem pendências";
      }
    }
    if (!t.automatica) sub += ` · pedido por ${String(t.criado_por_email || "").split("@")[0]}`;
    return { titulo, sub, classe };
  }

  // ------------------------------------------------------------------ topo
  function desenharPill() {
    const pill = $("#c-pill");
    let classe = "", txt = "";
    const prox = proximaRodada();
    if (roboInfo.estado === "desligado") { classe = "erro"; txt = "Robô desligado"; }
    else if (sist.estado === "erro") { classe = "erro"; txt = "Parado por erro"; }
    else if (!ligado()) { classe = ""; txt = "Automático desligado"; }
    else if (roboInfo.estado === "ocupado") { classe = modoTeste() ? "atencao" : "ok"; txt = "Robô trabalhando"; }
    else { classe = modoTeste() ? "atencao" : "ok"; txt = `${modoTeste() ? "Modo teste" : "Robô ligado"}${prox ? " · próxima " + textoQuando(prox) : ""}`; }
    pill.className = "c-pill " + classe;
    pill.lastChild.textContent = txt;
    pill.setAttribute("aria-label", txt);
  }

  // ------------------------------------------------------------------ Início
  function saudacao() {
    const h = new Date().getHours();
    return h < 12 ? "Bom dia." : h < 18 ? "Boa tarde." : "Boa noite.";
  }
  function slotsDeHoje() {
    const auto = hoje.filter((t) => t.automatica);
    const slots = [];
    for (const t of auto) {
      const d = new Date(t.criado_em);
      const s = slots[slots.length - 1];
      if (s && d - s.inicio < 5 * 60000) s.tarefas.push(t);
      else slots.push({ inicio: d, tarefas: [t] });
    }
    return slots;
  }
  function desenharResumoDia() {
    const agora = new Date();
    const datas = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
    $("#c-data").textContent = `${datas.charAt(0).toUpperCase() + datas.slice(1)} · ${hhmm(agora)}`;
    $("#c-saudacao").textContent = saudacao();
    const p = $("#c-resumo-dia");
    const slots = slotsDeHoje();
    const erros = hoje.filter((t) => t.automatica && t.status === "erro").length;
    const ue = ultimas["automacao/executar"], uk = ultimas["reef/kemis"];
    const gravou = hoje.reduce((s, t) => { const r = t.resumo || {}; return s + (r.gravados || 0) + (t.acao === "kemis" ? (r.atualizados || 0) : 0) + (t.acao === "enviar" ? (r.criadas || 0) : 0); }, 0);
    const partes = [];
    const ini = sist.v.ligado_em && SMS.isoLocal(new Date(sist.v.ligado_em)) === SMS.isoLocal(agora) ? new Date(sist.v.ligado_em) : (slots[0] && slots[0].inicio);
    if (slots.length) {
      partes.push(`Desde as ${hhmm(ini || slots[0].inicio)} o robô fez `, el("b", { text: `${plural(slots.length, "rodada", "rodadas")}, ${erros ? plural(erros, "com erro", "com erro") : (slots.length === 1 ? "sem erro" : "todas sem erro")}` }), ". ");
      const conf = [];
      if (ue && SMS.isoLocal(new Date(ue.criado_em)) === SMS.isoLocal(agora)) conf.push(plural((ue.resumo || {}).total ?? 0, "colaborador", "colaboradores"));
      if (uk && SMS.isoLocal(new Date(uk.criado_em)) === SMS.isoLocal(agora)) conf.push(plural((uk.resumo || {}).aprovados ?? 0, "certificado", "certificados"));
      if (conf.length) partes.push(`Conferiu ${conf.join(" e ")} nos fornecedores e `, gravou ? `gravou ${plural(gravou, "atualização", "atualizações")} no VLP. ` : "não achou nada novo para gravar no VLP. ");
    } else if (ligado()) {
      partes.push("O automático está ligado e ainda não rodou hoje. ");
    } else {
      partes.push(sist.estado === "erro" ? "O automático está parado por um erro. " : "O automático está desligado hoje. ");
    }
    const n = pend.length;
    partes.push(n ? el("span", { class: pend.some((x) => x.peso === "urgente" || x.peso === "erro") ? "c-destaque-erro" : "c-destaque",
      text: `${n === 1 ? "1 coisa precisa" : n + " coisas precisam"} de você.` }) : "Nada precisa de você agora.");
    p.replaceChildren(...partes);
  }

  function botao(a) {
    if (a.href) return el("a", { class: "c-bt" + (a.primario ? " primario" : ""), href: a.href, text: a.txt });
    const soVer = /^(Ver|Baixar)\b/.test(a.txt);   // o resto muda algo: perfil "leitura" não vê
    return el("button", { class: "c-bt" + (a.primario ? " primario" : "") + (soVer ? "" : " so-admin"), type: "button", text: a.txt, onclick: a.fn });
  }
  function cartaoPendencia(i) {
    const corpo = [
      el("div", { class: "c-pend-topo" }, el("span", { class: "c-chip " + (i.classe || ""), text: i.rotulo }), i.meta ? el("span", { class: "c-suave", text: i.meta }) : null),
      el("h3", { text: i.titulo }),
      i.texto ? el("p", { text: i.texto }) : null,
    ];
    if (i.codigoKemis) {
      const inp = el("input", { type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "12", "aria-label": "Código do Kemis" });
      corpo.push(el("form", { class: "c-acoes-linha so-admin", onsubmit: (e) => { e.preventDefault(); enviarCodigoKemis(inp.value.trim(), inp); } },
        el("span", { class: "c-campos-mini" }, inp), el("button", { class: "c-bt primario", type: "submit", text: "Enviar código" })));
    }
    if (i.naoLeram) {
      const lista = el("ul", { class: "c-pend-lista", hidden: true }, ...i.naoLeram.map((l) => el("li", {},
        el("span", {}, el("b", { text: nomeBonito(l.nome) }), el("small", { text: `${l.status} · ${l.dias} dias · ${l.curso || ""} ${l.solicitacao || ""}`.trim() })),
        el("button", { class: "c-bt pequeno so-admin", type: "button", text: "Tratado", onclick: () => marcarTratado(l) }))));
      const bt = el("button", { class: "c-bt", type: "button", "aria-expanded": "false", text: "Ver os nomes" });
      bt.addEventListener("click", () => { lista.hidden = !lista.hidden; bt.setAttribute("aria-expanded", String(!lista.hidden)); bt.textContent = lista.hidden ? "Ver os nomes" : "Esconder os nomes"; });
      corpo.push(el("div", { class: "c-acoes-linha" }, bt), lista);
    }
    if (i.acoes && i.acoes.length) corpo.push(el("div", { class: "c-acoes-linha" }, ...i.acoes.map(botao)));
    const c = el("article", { class: "c-cartao c-pend" + (i.peso === "urgente" ? " urgente" : "") }, ...corpo);
    if (i.nome) c.dataset.nome = norm(i.nome);
    return c;
  }
  function desenharPendencias() {
    $("#c-pend-conta").textContent = pend.length ? `${pend.length} em aberto` : "";
    $("#c-pendencias").replaceChildren(...(pend.length ? pend.map(cartaoPendencia)
      : [el("div", { class: "c-cartao c-vazio" }, el("b", { text: "Tudo em dia" }), "O robô não deixou nada para você resolver.")]));
  }
  function desenharFeito() {
    const lista = [];
    const repetidas = { "automacao/executar": [], "reef/kemis": [] };
    for (const t of hoje) {
      const k = `${t.sistema}/${t.acao}`;
      if (t.automatica && repetidas[k] && t.status === "concluida" && !(t.resumo || {}).gravados && !(t.resumo || {}).atualizados && !(t.resumo || {}).pendentes) { repetidas[k].push(t); continue; }
      lista.push(t);
    }
    // das rodadas repetidas e sem novidade, mostra só a última de cada (com quantas foram)
    for (const [k, ts] of Object.entries(repetidas)) if (ts.length) lista.push({ ...ts[ts.length - 1], _vezes: ts.length, _k: k });
    const linhas = lista.map((t) => ({ d: new Date(t.criado_em), t }));
    if (sist.v.ligado_em && SMS.isoLocal(new Date(sist.v.ligado_em)) === SMS.isoLocal(new Date())) {
      linhas.push({ d: new Date(sist.v.ligado_em), ev: { titulo: `Automático ligado por ${String(sist.v.ligado_por || "").split("@")[0]}`,
        sub: sist.v.so_conferir ? "Modo teste: só confere, não grava" : "Desde então roda sozinho", classe: "" } });
    }
    if (!ligado() && sist.v.desligado_em && SMS.isoLocal(new Date(sist.v.desligado_em)) === SMS.isoLocal(new Date())) {
      linhas.push({ d: new Date(sist.v.desligado_em), ev: { titulo: `Automático desligado por ${String(sist.v.desligado_por || "").split("@")[0]}`, sub: "", classe: "" } });
    }
    linhas.sort((a, b) => b.d - a.d);
    const ol = $("#c-feito");
    if (!linhas.length) { ol.replaceChildren(el("li", {}, el("span"), el("span"), el("small", { text: "Nada ainda hoje." }))); return; }
    ol.replaceChildren(...linhas.slice(0, 25).map(({ d, t, ev }) => {
      const f = ev || frase(t);
      const sub = t && t._vezes > 1 ? `${f.sub} · ${t._vezes} rodadas iguais hoje` : f.sub;
      return el("li", {}, el("time", { datetime: d.toISOString(), text: hhmm(d) }), el("span", { class: "c-ponto " + (f.classe || ""), "aria-hidden": "true" }),
        el("div", {}, el("b", { text: f.titulo }), sub ? el("small", { text: sub }) : null));
    }));
  }
  function desenharAgora() {
    const est = $("#c-agora-estado");
    const prox = proximaRodada();
    let classe = "", rot = "";
    if (roboInfo.estado === "desligado") { classe = "erro"; rot = "Desligado"; }
    else if (sist.estado === "erro") { classe = "erro"; rot = "Parado por erro"; }
    else if (!ligado()) { classe = ""; rot = "Automático desligado"; }
    else { classe = modoTeste() ? "atencao" : "ok"; rot = modoTeste() ? "Modo teste" : "Ligado"; }
    est.className = "c-agora-estado " + classe;
    est.lastChild.textContent = rot;
    const rodando = hoje.find((t) => t.status === "rodando");
    let grande = "—", sub = "", fr = 0;
    if (rodando) {
      grande = "Rodando";
      const pr = rodando.progresso;
      sub = `${curto(rodando)}${pr && pr.total ? ` · ${pr.atual}/${pr.total}` : ""}`;
      fr = pr && pr.total ? pr.atual / pr.total : 0.1;
    } else if (prox && ligado()) {
      const min = Math.max(0, Math.round((prox - new Date()) / 60000));
      grande = min < 1 ? "agora" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${pad(min % 60)}`;
      sub = min < 1 ? "a próxima rodada está começando" : `até a próxima rodada, às ${hhmm(prox)}`;
      const intervalo = Math.min(minutosDe("automacao/executar"), minutosDe("reef/kemis"));
      fr = Math.max(0, Math.min(1, 1 - min / intervalo));
    } else {
      grande = roboInfo.estado === "desligado" ? "Desligado" : "Parado";
      sub = roboInfo.estado === "desligado" ? "abra o INICIAR_ROBO.bat no servidor" : "ligue o automático em O robô";
    }
    $("#c-agora-grande").textContent = grande;
    $("#c-agora-sub").textContent = sub;
    $("#c-agora-barra").style.width = Math.round(fr * 100) + "%";
    $("#c-agora-lista").replaceChildren(...Object.entries(ROT).flatMap(([k, r]) => {
      const inc = incluido(r.conf);
      return [el("dt", { class: inc ? "" : "fora", text: r.curto }), el("dd", { class: inc ? "" : "fora", text: inc ? textoQuando(proxima(k)) : "fora" })];
    }));
  }
  function desenharSistemas() {
    const ue = ultimas["automacao/executar"];
    const linhas = ACESSOS.filter(([s]) => s !== "gmail").map(([sec, nome, desc]) => {
      const e = estadoAcesso(sec);
      return el("li", {}, el("div", {}, el("b", { text: nome }), el("small", { text: desc })), el("span", { class: "c-estado " + e.classe, text: e.rotulo }));
    });
    const em = confs.reef_email || {};
    const okReef = !!(em.para || "").trim();
    linhas.push(el("li", {}, el("div", {}, el("b", { text: "REEF" }), el("small", { text: "agendamento de NR-12, 20/26 e 11/17" })),
      el("span", { class: "c-estado " + (okReef ? "ok" : "erro"), text: okReef ? "e-mail ok" : "falta o e-mail" })));
    $("#c-sistemas").replaceChildren(...linhas);
    void ue;
  }
  function desenharInicio() {
    desenharResumoDia();
    desenharPendencias();
    desenharFeito();
    desenharAgora();
    desenharSistemas();
  }

  // ------------------------------------------------------------------ Kemis: código
  async function enviarCodigoKemis(codigo, inp) {
    if (!codigo) return;
    const { data } = await sb.from("configuracoes").select("valor").eq("chave", "kemis_codigo").maybeSingle();
    const atual = (data && data.valor) || {};
    if (!atual.pendente) return avisar("O Kemis não está esperando código agora.", "");
    const valor = { ...atual, codigo, enviado_em: new Date().toISOString(), enviado_por: eu };
    const r = await sb.from("configuracoes").update({ valor }).eq("chave", "kemis_codigo").select();
    if (r.error || !r.data || !r.data.length) return avisar("Não consegui enviar o código" + (r.error ? ": " + r.error.message : "."), "erro");
    if (inp) inp.value = "";
    avisar("Código enviado ao robô. Aguarde a confirmação…", "");
    const inicio = Date.now();
    const timer = setInterval(async () => {
      const { data: d } = await sb.from("configuracoes").select("valor").eq("chave", "kemis_codigo").maybeSingle();
      const v = (d && d.valor) || {};
      if (v.pendente && Date.now() - inicio < 90000) return;
      clearInterval(timer);
      if (v.pendente) avisar("O robô ainda não respondeu. Confira se ele está ligado.", "erro");
      else if (v.ok) avisar("Código aceito: o robô entrou no Kemis.", "ok");
      else avisar(v.resultado || "O Kemis recusou o código.", "erro");
      recarregar();
    }, 3000);
  }

  // ------------------------------------------------------------------ acessos: diálogo "Alterar"
  let chaveImp = null, idImp = null;
  async function cifrar(texto) {
    const ch = chaveRobo();
    if (idImp !== ch.id) {
      chaveImp = await crypto.subtle.importKey("jwk", ch.jwk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
      idImp = ch.id;
    }
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, chaveImp, new TextEncoder().encode(texto)));
    let bin = "";
    for (const b of c) bin += String.fromCharCode(b);
    return btoa(bin);
  }
  function dialogoAcesso(sec, nome) {
    if (!chaveRobo()) return avisar("O robô ainda não mandou a chave dele. Ligue o robô no servidor e tente de novo.", "erro");
    if (!(window.crypto && crypto.subtle)) return avisar("Este navegador não deixa criptografar aqui (abra o site pelo endereço https).", "erro");
    const atual = (confs.acessos || {})[sec] || {};
    const usuario = el("input", { type: sec === "vlp" || sec === "asurre" ? "text" : "email", value: atual.usuario || "", autocomplete: "off", spellcheck: "false", required: true });
    const senha = el("input", { type: "password", autocomplete: "new-password", required: true });
    const btSalvar = el("button", { class: "bt primario", type: "submit", text: "Salvar" });
    const btVoltar = el("button", { class: "bt", type: "button", text: "Voltar" });
    const dlg = el("dialog", { class: "c-dialogo", "aria-labelledby": "dlg-acesso-t" },
      el("h2", { id: "dlg-acesso-t", text: `Acesso do ${nome}` }),
      el("p", { class: "c-suave", text: "A senha é criptografada aqui no navegador e só o robô consegue ler." }),
      el("form", { method: "dialog" },
        el("label", { class: "c-campo" }, el("span", { text: sec === "gmail" ? "E-mail" : "Usuário" }), usuario),
        el("label", { class: "c-campo" }, el("span", { text: sec === "gmail" ? "Senha de app (16 letras)" : "Senha" }), senha),
        el("div", { class: "dialogo-botoes" }, btVoltar, btSalvar)));
    document.body.append(dlg);
    const fechar = () => { dlg.close(); dlg.remove(); };
    btVoltar.addEventListener("click", fechar);
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); fechar(); });
    dlg.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (new TextEncoder().encode(senha.value).length > 180) return avisar("Senha grande demais.", "erro");
      btSalvar.disabled = true;
      try {
        const { data, error } = await sb.from("configuracoes").select("valor").eq("chave", "acessos").maybeSingle();
        if (error || !data) throw new Error(error ? error.message : "acessos não encontrados (ligue o robô uma vez)");
        const novo = { ...(data.valor || {}), [sec]: { usuario: usuario.value.trim(), senha: await cifrar(senha.value), chave: chaveRobo().id, em: new Date().toISOString(), por: eu } };
        const r = await sb.from("configuracoes").update({ valor: novo }).eq("chave", "acessos").select();
        if (r.error || !r.data || !r.data.length) throw new Error(r.error ? r.error.message : "sem permissão");
        avisar(`Acesso do ${nome} salvo. O robô usa a partir da próxima tarefa.`, "ok");
        fechar();
        recarregar();
      } catch (err) {
        avisar("Não consegui salvar: " + err.message, "erro");
        btSalvar.disabled = false;
      }
    });
    dlg.showModal();
    (atual.usuario ? senha : usuario).focus();
  }

  // ------------------------------------------------------------------ O robô
  async function ligarAutomatico(ligar, soConferir) {
    if (!ligar) {
      if (!(await SMS.confirmar({ titulo: "Desligar o automático?", texto: "A tarefa que estiver rodando para no próximo passo e as da fila são canceladas.",
        confirmar: "Desligar", cancelar: "Deixar ligado", perigo: true }))) return;
      await SMS.ligarSistema(false);
      return recarregar();
    }
    const falta = Object.entries(acessosPrecisos()).filter(([s, p]) => p && estadoAcesso(s).classe !== "ok").map(([s]) => (ACESSOS.find((a) => a[0] === s) || [])[1]);
    const so = soConferir === undefined ? modoTeste() : soConferir;
    if (falta.filter((n) => !(so && n === "Gmail")).length) return avisar(`Antes de ligar, salve em Acessos do robô: ${falta.join(", ")}.`, "erro");
    if (!so && incluido("reef_auto_busca") && !((confs.reef_email || {}).para || "").trim()) return avisar("Antes de ligar, preencha o destinatário do e-mail da REEF (Painel atual > Configurações).", "erro");
    await SMS.ligarSistema(true, { so_conferir: so });
    recarregar();
  }
  function desenharChaves() {
    const servidor = roboInfo.estado === "desligado";
    $("#c-servidor-txt").textContent = servidor ? "Desligado. Abra o INICIAR_ROBO.bat no servidor." : roboInfo.estado === "ocupado" ? "Executando uma tarefa agora." : "Pronto para rodar. Se desligar, abra o INICIAR_ROBO.bat no servidor.";
    const chip = $("#c-servidor-chip");
    chip.className = "c-chip " + (servidor ? "erro" : "ok");
    chip.textContent = servidor ? "Desligado" : roboInfo.estado === "ocupado" ? "Trabalhando" : "Ligado";
    const bt = $("#c-auto-bt");
    bt.setAttribute("aria-checked", String(ligado()));
    const intervalo = minutosDe("automacao/executar");
    $("#c-auto-txt").textContent = ligado()
      ? `Ligado${sist.v.ligado_em ? " desde " + (SMS.isoLocal(new Date(sist.v.ligado_em)) === SMS.isoLocal(new Date()) ? hhmm(sist.v.ligado_em) : SMS.dataHora(sist.v.ligado_em)) : ""} · roda sozinho de ${intervalo} em ${intervalo} min`
      : sist.estado === "erro" ? "Parado por erro · ligue de novo depois de corrigir" : "Desligado · nada roda sozinho";
    const bt2 = $("#c-teste-bt");
    bt2.setAttribute("aria-checked", String(modoTeste()));
    $("#c-teste-txt").textContent = modoTeste() ? (ligado() ? "Ligado · o robô só confere, não grava nem envia" : "Vai valer quando você ligar o automático")
      : "Desligado · o robô grava e envia normalmente";
    const err = $("#c-robo-erro");
    err.hidden = sist.estado !== "erro";
    if (sist.estado === "erro") err.textContent = `Parado por erro${sist.v.parado_em ? " às " + hhmm(sist.v.parado_em) : ""}: ${sist.v.parado_por_erro || ""}`;
  }
  function chipTarefa(t) {
    const r = t.resumo || {};
    const k = `${t.sistema}/${t.acao}`;
    let txt = curto(t), classe = "ok";
    if (t.status === "erro") { txt += " · erro"; classe = "erro"; }
    else if (t.status === "cancelada") { txt += " · cancelada"; classe = ""; }
    else if (t.status === "rodando") { txt += " · rodando"; classe = "info"; }
    else if (t.status === "pendente") { txt += " · na fila"; classe = "info"; }
    else {
      txt += " ✓";
      if (k === "automacao/executar" && r.pendentes) { txt += ` · ${r.pendentes} para conferir`; classe = "atencao"; }
      if (k === "automacao/executar" && r.gravados) txt += ` · ${plural(r.gravados, "gravação", "gravações")}`;
      if (k === "reef/kemis" && r.atualizados) txt += ` · ${r.atualizados} → Apto`;
      if (k === "reef/buscar" && r.aviso) { txt += " · formulário em versão simples"; classe = "atencao"; }
      if (k === "reef/enviar" && r.criadas) txt += ` · ${plural(r.criadas, "solicitação", "solicitações")}`;
    }
    if (!t.automatica) txt += " (à mão)";
    const c = el("span", { class: "c-chip " + classe, text: txt });
    if (t.status === "erro" && t.erro) SMS.dica(c, t.erro, { semFoco: true });
    return c;
  }
  const PESO = { erro: 3, atencao: 2, ok: 1, info: 1, "": 0 };
  let mostrarTodaAgenda = false;
  function desenharAgenda() {
    const agora = new Date();
    const grupos = [];
    for (const t of hoje) {
      const d = new Date(t.criado_em);
      const g = grupos[grupos.length - 1];
      if (g && d - g.d < 5 * 60000 && !g.ev) g.ts.push(t); else grupos.push({ d, ts: [t] });
    }
    if (sist.v.ligado_em && SMS.isoLocal(new Date(sist.v.ligado_em)) === SMS.isoLocal(agora)) {
      grupos.push({ d: new Date(sist.v.ligado_em), ev: `Automático ligado por ${String(sist.v.ligado_por || "").split("@")[0]}${sist.v.so_conferir ? " (modo teste)" : ""}` });
    }
    if (sist.v.parado_em && SMS.isoLocal(new Date(sist.v.parado_em)) === SMS.isoLocal(agora)) grupos.push({ d: new Date(sist.v.parado_em), ev: "Parado por erro", erro: true });
    if (!ligado() && sist.v.desligado_em && SMS.isoLocal(new Date(sist.v.desligado_em)) === SMS.isoLocal(agora)) {
      grupos.push({ d: new Date(sist.v.desligado_em), ev: `Automático desligado por ${String(sist.v.desligado_por || "").split("@")[0]}` });
    }
    grupos.sort((a, b) => a.d - b.d);
    const rodadas = slotsDeHoje().length;
    const erros = hoje.filter((t) => t.status === "erro").length;
    $("#c-agenda-conta").textContent = `${plural(rodadas, "rodada", "rodadas")} · ${erros ? plural(erros, "erro", "erros") : "nenhum erro"}`;
    const li = [];
    let escondidas = 0;
    let vis = grupos;
    if (!mostrarTodaAgenda && grupos.length > 10) { escondidas = grupos.length - 9; vis = grupos.slice(-9); }
    if (escondidas) li.push(el("li", { class: "mais" }, el("span"), el("span"), el("button", { type: "button", text: `Mostrar ${plural(escondidas, "registro anterior", "registros anteriores")}`, onclick: () => { mostrarTodaAgenda = true; desenharAgenda(); } })));
    for (const g of vis) {
      if (g.ev) {
        li.push(el("li", {}, el("time", { text: hhmm(g.d) }), el("span", { class: "c-ponto " + (g.erro ? "erro" : ""), "aria-hidden": "true" }),
          el("div", { class: "chips" }, el("span", { class: "c-chip " + (g.erro ? "erro" : ""), text: g.ev }))));
        continue;
      }
      const chips = g.ts.map(chipTarefa);
      const pior = chips.reduce((m, c) => { const cl = c.className.replace("c-chip", "").trim(); return PESO[cl] > PESO[m] ? cl : m; }, "ok");
      li.push(el("li", {}, el("time", { text: hhmm(g.d) }), el("span", { class: "c-ponto " + pior, "aria-hidden": "true" }), el("div", { class: "chips" }, ...chips)));
    }
    li.push(el("li", { class: "agora" }, el("time", { text: hhmm(agora) }), el("span", { class: "c-ponto vazio", "aria-hidden": "true" }),
      el("div", { class: "chips" }, el("span", { class: "c-chip agora", text: "Agora" }))));
    // próximas
    if (ligado()) {
      const futuras = [];
      const fim = new Date(); fim.setHours(23, 59, 0, 0);
      for (const k of ["automacao/executar", "reef/kemis"]) {
        let d = proxIntervalo(k);
        const passo = minutosDe(k) * 60000;
        for (let i = 0; d && d <= fim && i < 3; i++, d = new Date(d.getTime() + passo)) futuras.push({ d, k });
      }
      for (const k of ["reef/buscar", "reef/cobrar"]) { const d = proxDiaria(k); if (d && d <= fim) futuras.push({ d, k }); }
      futuras.sort((a, b) => a.d - b.d);
      const porHora = [];
      for (const f of futuras) {
        const g = porHora[porHora.length - 1];
        if (g && Math.abs(f.d - g.d) < 5 * 60000) g.ks.push(f.k); else porHora.push({ d: f.d, ks: [f.k] });
      }
      porHora.slice(0, 3).forEach((g, i) => {
        const min = Math.max(0, Math.round((g.d - agora) / 60000));
        li.push(el("li", { class: i === 0 ? "proxima" : "futuro" }, el("time", { text: hhmm(g.d) }), el("span", { class: "c-ponto", "aria-hidden": "true" }),
          el("div", { class: "chips" }, el("span", { class: "c-chip " + (i === 0 ? "prox" : "futuro"),
            text: i === 0 ? `Próxima rodada · ${min < 1 ? "agora" : "em " + min + " min"} · ${[...new Set(g.ks.map((k) => ROT[k].curto))].join(" · ")}`
              : [...new Set(g.ks.map((k) => ROT[k].curto))].join(" · ") }))));
      });
      const intervalo = Math.min(minutosDe("automacao/executar"), minutosDe("reef/kemis"));
      li.push(el("li", { class: "futuro" }, el("time", { text: "" }), el("span", { class: "c-ponto", "aria-hidden": "true" }),
        el("div", { class: "chips" }, el("span", { class: "c-chip futuro", text: `e assim de ${intervalo} em ${intervalo} min enquanto o automático estiver ligado` }))));
    }
    $("#c-agenda").replaceChildren(...li);
  }
  function hojeMenos(dias) { const d = new Date(); d.setDate(d.getDate() - dias); return SMS.isoLocal(d); }
  async function rodarAgora(k) {
    const teste = modoTeste();
    const c = confs[ROT[k].conf] || {};
    let params, detalhes = [];
    if (k === "automacao/executar") {
      const dias = Math.max(parseInt(c.dias, 10) || 30, 1);
      params = { ini: hojeMenos(dias), fim: SMS.isoLocal(new Date()), kemis: c.kemis !== false, asurre: c.asurre !== false, sharepoint: c.sharepoint !== false, conferir: teste };
      detalhes = [["Período", `últimos ${dias} dias`]];
    } else if (k === "reef/kemis") {
      params = { gravar: !teste, dias: Math.max(parseInt(c.dias, 10) || 60, 1) };
      detalhes = [["Período", `últimos ${params.dias} dias`]];
    } else if (k === "reef/buscar") {
      params = { cursos: c.cursos || CURSOS_REEF, conferir_kemis: c.conferir_kemis !== false };
      detalhes = [["Treinamentos", params.cursos.join(", ")], ["E-mail", "não sai sozinho: envie pela tela da REEF"]];
    } else if (k === "automacao/ativos") {
      params = { conferir: teste };
      detalhes = [["Quem", "todos os ativos do VLP com pasta em ATIVOS"], ["Cursos", "CBSP e T-HUET"], ["Tempo", "uns 20 a 40 min"]];
    } else {
      params = { gravar: !teste };
    }
    if (!(await SMS.confirmar({ titulo: `Rodar agora: ${ROT[k].curto}?`, texto: ROT[k].texto,
      detalhes: [...detalhes, ["Modo", k === "reef/buscar" ? "só monta o formulário" : teste ? "teste (só confere)" : "grava no VLP"]],
      confirmar: "Rodar agora" }))) return;
    try { await SMS.criarTarefa(...k.split("/"), params); recarregarLogo(); } catch (e) { /* criarTarefa já avisou */ }
  }
  function desenharFaz() {
    $("#c-faz").replaceChildren(...Object.entries(ROT).map(([k, r]) => {
      const c = confs[r.conf] || {};
      const inc = incluido(r.conf);
      const freq = !inc ? "fora do automático"
        : r.semana ? `toda ${DIAS_SEMANA[Math.min(Math.max(parseInt(c.dia, 10) || 1, 1), 7)]} ${c.hora || r.hora}`
          : r.dia ? `todo dia ${c.hora || r.hora}` : `a cada ${minutosDe(k)} min`;
      const botoes = [el("button", { class: "c-bt so-admin", type: "button", text: "Rodar agora", onclick: () => rodarAgora(k) })];
      if (r.opcional) {
        botoes.push(el("button", { class: "c-bt-texto so-admin", type: "button", text: inc ? "Tirar do automático" : "Incluir no automático semanal",
          onclick: () => incluirOpcional(r.conf, !inc) }));
      }
      return el("li", { class: inc ? "" : "fora" }, el("div", { class: "topo" }, el("b", { text: r.curto }), el("span", { class: "freq", text: freq })),
        el("p", { text: r.texto }), ...botoes);
    }));
  }
  async function incluirOpcional(chave, incluir) {
    if (!(chave in confs)) return avisar("Ligue (ou reinicie) o robô uma vez para criar essa rotina.", "erro");
    if (incluir && !(await SMS.confirmar({ titulo: "Incluir no automático semanal?",
      texto: "Com o automático ligado, roda uma vez por semana (segunda, 06:00) e grava no VLP – ou só confere, se o Modo teste estiver ligado.",
      confirmar: "Incluir" }))) return;
    if (await SMS.salvarConfig(chave, { dia: 1, hora: "06:00", ...(confs[chave] || {}), ligado: incluir })) recarregar();
  }
  function desenharAcessos() {
    const nota = $("#c-acessos-nota");
    nota.hidden = !!chaveRobo();
    nota.textContent = "O robô ainda não mandou a chave dele. Ligue o robô no servidor para poder alterar senhas.";
    $("#c-acessos").replaceChildren(...ACESSOS.map(([sec, nome]) => {
      const e = estadoAcesso(sec);
      const txt = e.classe === "ok" ? "usuário e senha salvos" : e.rotulo;
      const sm = el("small", { class: e.classe, text: txt });
      if (e.quando) SMS.dica(sm, e.quando, { semFoco: true });
      return el("li", {}, el("div", {}, el("b", { text: nome === "SharePoint" ? "SharePoint" : nome }), sm),
        el("button", { class: "c-bt-texto so-admin", type: "button", text: "Alterar", "aria-label": `Alterar o acesso do ${nome}`, onclick: () => dialogoAcesso(sec, nome) }));
    }));
  }
  function desenharRobo() {
    desenharChaves();
    desenharAgenda();
    desenharFaz();
    desenharAcessos();
  }

  // ------------------------------------------------------------------ Colaboradores
  let filtroColab = "", pessoas = [], pessoaSel = null, buscaSeq = 0;
  const GRAVOU = /^(Atualizada|Criada como Apto|Criada e atualizada|Apto Parcial \(declaração anexada|Criada Em andamento)/;
  function categoria(r) {
    const a = r.acao || r.situacao || r.status || "";
    if (/^(Conferir|ERRO)/i.test(a)) return "precisa";
    if (/^Desligado – não criado/.test(a)) return "confirmar";
    if (/Em andamento|^Incluído|^A lançar|Já tem solicitação|Aprovado, mas/.test(a)) return "andamento";
    if (/Apto|Atualizada|Criada/.test(a)) return "emdia";
    return "outro";
  }
  const CAT = { precisa: ["Precisa de você", "atencao", 0], confirmar: ["Para confirmar", "info", 1], andamento: ["Em andamento", "", 2], emdia: ["Em dia", "ok", 3], outro: ["Acompanhado", "", 4] };
  function vlpTexto(r) {
    const a = r.acao || r.situacao || "";
    if (r.fonte === "busca") return r.status === "Incluído" ? "No formulário da REEF" : `Fora do formulário${r.motivo ? " – " + r.motivo : ""}`;
    if (/^Conferir/.test(a)) return r.solicitacao ? "Solicitação aberta" : "Sem solicitação";
    if (/Desligado/.test(a)) return "Colaborador desligado";
    if (/Apto parcial/i.test(a)) return "Apto parcial";
    if (/Apto/i.test(a)) return "Apto";
    if (/Em andamento/i.test(a)) return "Em andamento";
    if (/Já tem solicitação/.test(a)) return "Solicitação aberta";
    return a || "—";
  }
  function fornTexto(r) {
    if (r.fonte === "auto") return `${r.origem || "Fornecedor"}${r.obs ? " · " + r.obs : r.acao ? " · " + r.acao : ""}`;
    if (r.fonte === "kemis") return `Kemis · ${r.situacao || ""}${r.validade ? " · válido até " + r.validade : ""}`;
    if (r.fonte === "lanc") return `REEF · ${r.situacao || ""}`;
    return `REEF · vence ${r.vencimentos || "—"}`;
  }
  function textoLinha(r) {
    if (r.fonte === "auto") return `${r.origem || "Automação"}: ${r.acao || ""}${r.obs ? " – " + r.obs : ""}`;
    if (r.fonte === "kemis") return `Kemis: ${r.situacao || ""}`;
    if (r.fonte === "lanc") return `VLP: ${r.situacao || ""}${r.solicitacao ? " (" + r.solicitacao + ")" : ""}`;
    return `Busca da REEF: ${r.status || ""}${r.motivo ? " – " + r.motivo : ""}${r.vencimentos ? " · vence " + r.vencimentos : ""}`;
  }
  async function buscarLinhas(q) {
    const numero = /^\d[\d/]*$/.test(q);
    const filtro = (tab, cols) => {
      let x = sb.from(tab).select(cols);
      x = numero ? x.ilike("solicitacao", `%${q}%`) : x.ilike("nome", `%${q}%`);
      return x.order("id", { ascending: false }).limit(300);
    };
    const [a, k, l, b] = await Promise.all([
      filtro("automacao_registros", "tarefa_id,origem,nome,curso,data_curso,acao,solicitacao,observacao"),
      filtro("reef_certificados", "tarefa_id,nome,curso,situacao,solicitacao,validade"),
      filtro("reef_lancamentos", "tarefa_id,nome,curso,situacao,solicitacao,data_curso"),
      numero ? Promise.resolve({ data: [] }) : sb.from("reef_colaboradores").select("tarefa_id,nome,cursos,status,motivo,vencimentos").ilike("nome", `%${q}%`).order("id", { ascending: false }).limit(300),
    ]);
    return [
      ...(a.data || []).map((r) => ({ ...r, fonte: "auto", obs: r.observacao })),
      ...(k.data || []).map((r) => ({ ...r, fonte: "kemis" })),
      ...(l.data || []).map((r) => ({ ...r, fonte: "lanc" })),
      ...(b.data || []).map((r) => ({ ...r, fonte: "busca", curso: r.cursos })),
    ];
  }
  async function linhasPadrao() {
    const ids = [ultimas["automacao/executar"], ultimas["reef/kemis"]].filter(Boolean).map((t) => t.id);
    const lanc = hoje.filter((t) => ["enviar", "lancar"].includes(t.acao)).map((t) => t.id);
    const [a, k, l] = await Promise.all([
      ids[0] ? SMS.linhasDe("automacao_registros", ultimas["automacao/executar"].id) : [],
      ultimas["reef/kemis"] ? SMS.linhasDe("reef_certificados", ultimas["reef/kemis"].id) : [],
      lanc.length ? sb.from("reef_lancamentos").select("*").in("tarefa_id", lanc).limit(500).then((r) => r.data || []) : [],
    ]);
    // só quem precisa de você, para confirmar, ou teve algo gravado
    const interessa = (r) => ["precisa", "confirmar"].includes(categoria(r)) || GRAVOU.test(r.acao || r.situacao || "");
    return [
      ...a.filter(interessa).map((r) => ({ ...r, fonte: "auto", obs: r.observacao })),
      ...k.filter(interessa).map((r) => ({ ...r, fonte: "kemis" })),
      ...l.map((r) => ({ ...r, fonte: "lanc" })),
    ];
  }
  async function tempos(linhas) {
    const ids = [...new Set(linhas.map((r) => r.tarefa_id))];
    const mapa = {};
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await sb.from("tarefas").select("id,criado_em").in("id", ids.slice(i, i + 100));
      for (const t of data || []) mapa[t.id] = t.criado_em;
    }
    linhas.forEach((r) => { r.em = mapa[r.tarefa_id] || null; });
    return linhas;
  }
  function agrupar(linhas) {
    const por = new Map();
    for (const r of linhas) {
      const k = norm(r.nome);
      if (!k) continue;
      if (!por.has(k)) por.set(k, { chave: k, nome: r.nome, linhas: [] });
      por.get(k).linhas.push(r);
    }
    const lista = [...por.values()].map((p) => {
      p.linhas.sort((a, b) => String(b.em || "").localeCompare(String(a.em || "")));
      const porCurso = new Map();
      for (const r of p.linhas) { const c = r.curso || "—"; if (!porCurso.has(c)) porCurso.set(c, r); }
      p.cursos = [...porCurso.entries()].map(([curso, r]) => ({ curso, r, cat: categoria(r) }));
      p.cat = p.cursos.reduce((m, c) => (CAT[c.cat][2] < CAT[m][2] ? c.cat : m), "outro");
      const r0 = (p.cursos.find((c) => c.cat === p.cat) || p.cursos[0]).r;
      p.sub = `${r0.curso || ""} · ${r0.fonte === "auto" ? r0.origem || "Automação" : r0.fonte === "kemis" ? "Kemis" : "REEF"}`;
      return p;
    });
    return lista.sort((a, b) => CAT[a.cat][2] - CAT[b.cat][2] || a.nome.localeCompare(b.nome));
  }
  async function carregarPessoas() {
    const q = $("#c-busca").value.trim();
    const seq = ++buscaSeq;
    $("#c-lista-conta").textContent = "Procurando…";
    let linhas;
    try {
      linhas = q.length >= 3 ? await buscarLinhas(q) : await linhasPadrao();
      linhas = await tempos(linhas);
    } catch (e) { avisar("Não consegui procurar: " + e.message, "erro"); linhas = []; }
    if (seq !== buscaSeq) return;
    pessoas = agrupar(linhas);
    $("#c-lista-rodape").textContent = q.length >= 3 ? "" : "Mostrando quem precisa de você e quem teve algo gravado nas últimas rodadas. Procure pelo nome para ver qualquer pessoa.";
    if (q && q.length < 3) $("#c-lista-rodape").textContent = "Digite pelo menos 3 letras.";
    desenharPessoas();
  }
  function desenharPessoas() {
    const vis = pessoas.filter((p) => !filtroColab || p.cat === filtroColab);
    $("#c-lista-conta").textContent = vis.length ? plural(vis.length, "pessoa nesta lista", "pessoas nesta lista") : "Ninguém nesta lista.";
    if (!pessoaSel || !vis.some((p) => p.chave === pessoaSel)) pessoaSel = vis[0] ? vis[0].chave : null;
    $("#c-pessoas").replaceChildren(...vis.slice(0, 200).map((p) => {
      const [rot, cl] = CAT[p.cat];
      return el("li", {}, el("button", { type: "button", "aria-current": String(p.chave === pessoaSel), onclick: () => { pessoaSel = p.chave; desenharPessoas(); } },
        el("span", { class: "c-ini " + (p.cat === "precisa" ? "atencao" : p.cat === "confirmar" ? "info" : ""), "aria-hidden": "true", text: iniciais(p.nome) }),
        el("span", {}, el("b", { text: nomeBonito(p.nome) }), el("small", { text: p.sub })),
        el("span", { class: "c-chip " + cl, text: rot })));
    }));
    desenharPessoa(vis.find((p) => p.chave === pessoaSel));
  }
  function desenharPessoa(p) {
    const caixa = $("#c-pessoa");
    if (!p) { caixa.replaceChildren(el("div", { class: "c-cartao c-vazio", text: "Escolha alguém na lista ou procure pelo nome." })); return; }
    const principal = p.cursos.find((c) => c.cat === p.cat) || p.cursos[0];
    const temPend = pend.some((i) => i.nome && norm(i.nome) === p.chave);
    const resumo = p.cat === "precisa" ? `${principal.curso}: ${principal.r.obs || principal.r.acao || principal.r.situacao || "precisa de você"}`
      : p.cat === "confirmar" ? `${principal.curso}: desligado no VLP, o robô não criou a solicitação.`
        : `${p.cursos.length === 1 ? "1 treinamento acompanhado" : p.cursos.length + " treinamentos acompanhados"} pelo robô.`;
    const primeiro = nomeBonito(p.nome).split(" ")[0];
    // linha do tempo: junta repetições seguidas
    const eventos = [];
    for (const r of p.linhas) {
      const txt = `${r.curso ? r.curso + " – " : ""}${textoLinha(r)}`;
      const ult = eventos[eventos.length - 1];
      if (ult && ult.txt === txt) { ult.vezes++; ult.desde = r.em; continue; }
      eventos.push({ txt, em: r.em, vezes: 1, cat: categoria(r) });
    }
    caixa.replaceChildren(
      el("section", { class: "c-cartao c-pessoa-cabeca" },
        el("span", { class: "c-ini grande " + (p.cat === "precisa" ? "atencao" : p.cat === "confirmar" ? "info" : ""), "aria-hidden": "true", text: iniciais(p.nome) }),
        el("div", {}, el("h2", { text: nomeBonito(p.nome) }), el("p", { text: resumo })),
        temPend ? el("button", { class: "c-bt primario", type: "button", text: "Resolver no Início", onclick: () => irPara("inicio", null, p.chave) }) : null),
      el("section", { class: "c-cartao" }, el("h2", { class: "c-cartao-titulo", text: "Treinamentos" }),
        el("ul", { class: "c-trein" }, ...p.cursos.map(({ curso, r, cat }) => el("li", {},
          el("span", { class: "curso", text: curso }),
          el("span", {}, el("small", { text: "No VLP" }), el("span", { class: "v", text: vlpTexto(r) }), r.solicitacao ? el("small", { text: "Solicitação " + r.solicitacao }) : null),
          el("span", {}, el("small", { text: "No fornecedor" }), el("span", { class: "v", text: fornTexto(r) })),
          el("span", { class: "c-chip " + CAT[cat][1], text: cat === "precisa" ? "Conferir" : CAT[cat][0] }))))),
      el("section", { class: "c-cartao" }, el("h2", { class: "c-cartao-titulo", text: `O que o robô fez com ${primeiro}` }),
        el("ol", { class: "c-linha-tempo" }, ...eventos.slice(0, 15).map((e) => el("li", {},
          el("span", { class: "c-ponto " + (e.cat === "precisa" ? "atencao" : e.cat === "confirmar" ? "info" : e.cat === "emdia" ? "ok" : ""), "aria-hidden": "true" }),
          el("time", { text: e.em ? quandoTexto(e.em) : "" }),
          el("p", { text: e.vezes > 1 ? `${e.txt} (igual em ${e.vezes} rodadas, desde ${quandoTexto(e.desde)})` : e.txt }))))));
  }
  function quandoTexto(iso) {
    const d = new Date(iso);
    const h = new Date(); const ontem = new Date(); ontem.setDate(h.getDate() - 1);
    if (SMS.isoLocal(d) === SMS.isoLocal(h)) return "Hoje, " + hhmm(d);
    if (SMS.isoLocal(d) === SMS.isoLocal(ontem)) return "Ontem, " + hhmm(d);
    return `${ddmm(d)}, ${hhmm(d)}`;
  }

  // ------------------------------------------------------------------ Fazer à mão
  const CURSOS_ARQ = ["CBSP", "CPSO", "CA-EBS", "T-HUET", "NR-12", "NR-11/17", "NR-20/26"];
  const DATA_BR = /^\d{2}\/\d{2}\/\d{4}$/;
  const MAX_MB = 15;
  let FORN = ["", "WEST GROUP (MACAÉ)", "LIGHTHOUSE", "REEF", "FOX", "AUTORIDADE MARITIMA"];
  let leitura = null, lidos = [];
  function carregarFornecedores() {
    const nomes = (((confs.vlp_fornecedores || {}).lista) || []).map((f) => f.nome).filter(Boolean);
    if (nomes.length) FORN = ["", ...nomes];
  }
  function fornDoVlp(lido) {
    if (!lido || FORN.includes(lido)) return lido;
    const n = norm(lido);
    const ach = FORN.filter((f) => f && norm(f).includes(n));
    return ach.length === 1 ? ach[0] : lido;
  }
  /** Acompanha uma tarefa até terminar, mostrando o andamento numa caixa. */
  function seguir(t, caixa, rotulo) {
    return new Promise((resolver) => {
      caixa.hidden = false;
      const txt = el("span"), barra = el("span"), bt = el("button", { class: "c-bt pequeno so-admin", type: "button", text: "Cancelar", onclick: () => SMS.cancelarTarefa(t.id) });
      caixa.className = "c-progresso";
      caixa.replaceChildren(txt, el("span", { class: "barra", "aria-hidden": "true" }, barra), bt);
      const mostrar = (x) => {
        const pr = x.progresso;
        txt.textContent = x.status === "pendente" ? `${rotulo}: na fila, esperando o robô…` : `${rotulo}: rodando${pr && pr.total ? ` (${pr.atual}/${pr.total})` : "…"}`;
        barra.style.width = pr && pr.total ? Math.round((pr.atual / pr.total) * 100) + "%" : x.status === "rodando" ? "15%" : "3%";
      };
      mostrar(t);
      const timer = setInterval(async () => {
        const { data } = await sb.from("tarefas").select("*").eq("id", t.id).maybeSingle();
        if (!data) return;
        if (!SMS.terminou(data)) return mostrar(data);
        clearInterval(timer);
        caixa.className = "c-progresso " + (data.status === "concluida" ? "ok" : "erro");
        caixa.replaceChildren(el("span", { text: data.status === "concluida" ? `${rotulo}: pronto. ${SMS.resumoCurto(data).replace(/ – confira em Certificados \(OCR\)/, "")}` : `${rotulo}: ${SMS.nomeStatus(data.status).toLowerCase()}. ${data.erro || ""}` }),
          el("a", { class: "c-link", href: "acompanhamento.html#tarefa=" + encodeURIComponent(data.id), text: "Ver detalhes" }));
        recarregarLogo();
        resolver(data);
      }, 2000);
    });
  }
  function campoMini(l, chave, rotulo, data, largo) {
    const i = el("input", { type: "text", value: l[chave] || "", placeholder: data ? "dd/mm/aaaa" : "", inputmode: data ? "numeric" : null });
    const ver = () => i.setAttribute("aria-invalid", String(!!(data && l[chave] && !DATA_BR.test(l[chave]))));
    i.addEventListener("input", () => { l[chave] = i.value.trim(); ver(); });
    i.addEventListener("change", desenharLidosResumo);
    ver();
    return el("label", { class: largo ? "largo" : "" }, rotulo, i);
  }
  function listaMini(l, chave, rotulo, opcoes) {
    const s = el("select", {}, ...opcoes.map((o) => el("option", { value: o, text: o || "—" })));
    if (l[chave] && !opcoes.includes(l[chave])) s.append(el("option", { value: l[chave], text: l[chave] }));
    s.value = l[chave] || "";
    s.addEventListener("change", () => { l[chave] = s.value; desenharLidos(); });
    return el("label", {}, rotulo, s);
  }
  function viraEm(l) {
    if (!(l.nome && l.curso && l.ini && l.fim)) return ["Falta preencher", "atencao"];
    if (l.tipo === "Declaração") return ["CBSP", "CPSO"].includes(l.curso) ? ["Vai virar Apto Parcial", "info"] : ["Declaração só para CBSP/CPSO", "erro"];
    return ["Vai virar Apto", "ok"];
  }
  function desenharLidosResumo() {
    $("#c-lancar").textContent = `Lançar ${lidos.length} no VLP`;
    $("#c-lancar").disabled = !lidos.length;
  }
  function desenharLidos() {
    $("#c-pdf-lidos").hidden = !lidos.length;
    $("#c-lidos").replaceChildren(...lidos.map((l) => {
      const [vira, cl] = viraEm(l);
      const edicao = el("div", { class: "c-campos-mini", hidden: !l._editar },
        campoMini(l, "nome", "Colaborador", false, true), listaMini(l, "curso", "Curso", ["", ...CURSOS_ARQ]), listaMini(l, "tipo", "Tipo", ["Certificado", "Declaração"]),
        campoMini(l, "ini", "Início", true), campoMini(l, "fim", "Fim", true), campoMini(l, "validade", "Validade", true),
        campoMini(l, "emissao", "Data da declaração", true), listaMini(l, "forn", "Fornecedor", FORN));
      const btCorr = el("button", { class: "c-bt pequeno", type: "button", "aria-expanded": String(!!l._editar), text: l._editar ? "Pronto" : "Corrigir",
        onclick: () => { l._editar = !l._editar; desenharLidos(); } });
      return el("li", { class: "c-lido" },
        el("div", { class: "c-lido-linha" },
          el("div", {}, el("b", { text: l.nome ? nomeBonito(l.nome) : "(sem nome)" }), el("small", { text: `${l.arquivo || ""}${l.forn ? " · " + l.forn : ""}` })),
          el("div", {}, el("small", { text: `${l.tipo || "Certificado"} ${l.curso || ""}`.trim() }),
            el("span", { class: "datas", text: `${l.ini || "—"} a ${l.fim || "—"}${l.validade ? " · válido até " + l.validade : ""}` })),
          el("span", { class: "c-chip " + cl, text: vira }),
          el("span", { class: "acoes" }, btCorr, el("button", { class: "c-bt pequeno", type: "button", text: "Tirar", onclick: () => { lidos = lidos.filter((x) => x !== l); desenharLidos(); } }))),
        l.leitura ? el("p", { class: "leitura", text: l.leitura }) : null,
        edicao);
    }));
    desenharLidosResumo();
    $("#c-pdf-info").textContent = leitura ? `Lido em ${SMS.dataHora(leitura.terminado_em || leitura.criado_em)} por ${String(leitura.criado_por_email || "").split("@")[0]}` : "";
  }
  async function enviarPdfs(arqs) {
    arqs = [...arqs];
    if (!arqs.length) return;
    const ruins = arqs.filter((f) => !/\.pdf$/i.test(f.name) || f.size > MAX_MB * 1048576);
    if (ruins.length) return avisar(`Só PDF de até ${MAX_MB} MB: ${ruins.map((f) => f.name).join(", ")}`, "erro");
    const caixa = $("#c-pdf-prog");
    caixa.hidden = false;
    caixa.className = "c-progresso";
    try {
      const lote = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      const enviados = [];
      for (const [n, f] of arqs.entries()) {
        caixa.textContent = `Enviando ${n + 1} de ${arqs.length}: ${f.name}`;
        const seguro = f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "_");
        const caminho = `entrada/${lote}/${String(n + 1).padStart(3, "0")}_${seguro}`;
        const { error } = await sb.storage.from("arquivos").upload(caminho, f, { contentType: "application/pdf", upsert: false });
        if (error) throw new Error(`${f.name}: ${error.message}`);
        enviados.push({ caminho, nome: f.name });
      }
      lidos = [];
      desenharLidos();
      $("#c-pdf-res").hidden = true;
      const t = await SMS.criarTarefa("automacao", "ler_arquivos", { arquivos: enviados });
      const fim = await seguir(t, caixa, `Lendo ${plural(arqs.length, "PDF", "PDFs")}`);
      aoLer(fim);
    } catch (e) {
      caixa.className = "c-progresso erro";
      caixa.textContent = "Não consegui enviar os PDFs: " + e.message;
    } finally {
      $("#c-pdfs").value = "";
    }
  }
  function aoLer(t) {
    leitura = t;
    carregarFornecedores();
    lidos = t.status === "concluida" ? ((t.resumo || {}).itens || []).map((x) => ({ ...x, forn: fornDoVlp(x.forn), _editar: !!x.leitura })) : [];
    desenharLidos();
  }
  async function lancarPdfs() {
    if (!lidos.length) return;
    const falta = lidos.filter((l) => !(l.nome && l.curso && l.ini && l.fim));
    if (falta.length) { falta.forEach((l) => { l._editar = true; }); desenharLidos(); return avisar("Preencha colaborador, curso, início e fim: " + falta.map((l) => l.arquivo).join(", "), "erro"); }
    const datas = lidos.filter((l) => ["ini", "fim", "validade", "emissao"].some((k) => l[k] && !DATA_BR.test(l[k])));
    if (datas.length) return avisar("Data fora do formato dd/mm/aaaa em: " + datas.map((l) => l.arquivo).join(", "), "erro");
    const decl = lidos.filter((l) => l.tipo === "Declaração" && !["CBSP", "CPSO"].includes(l.curso));
    if (decl.length) return avisar("Declaração (Apto Parcial) só existe para CBSP e CPSO: " + decl.map((l) => l.arquivo).join(", "), "erro");
    const conferir = $("#c-pdf-conferir").checked;
    if (!conferir && !(await SMS.confirmar({ titulo: "Gravar no VLP?", texto: `O robô vai anexar ${plural(lidos.length, "arquivo", "arquivos")} no VLP: certificado vira Apto, declaração vira Apto Parcial.`,
      nota: "Para ver o resultado sem gravar nada, marque \"Só conferir\" antes.", confirmar: "Gravar no VLP" }))) return;
    const itens = lidos.map(({ arquivo, caminho, nome, curso, tipo, ini, fim, validade, emissao, forn }) => ({ arquivo, caminho, nome, curso, tipo, ini, fim, validade, emissao, forn }));
    let t;
    try { t = await SMS.criarTarefa("automacao", "anexar", { itens, conferir, leitura_id: leitura && leitura.id }); } catch (e) { return; }
    if (!conferir) { lidos = []; desenharLidos(); }
    const fim = await seguir(t, $("#c-pdf-prog"), conferir ? "Conferindo no VLP" : "Lançando no VLP");
    const regs = await SMS.linhasDe("automacao_registros", fim.id);
    $("#c-pdf-res").hidden = !regs.length;
    $("#c-pdf-res-lista").replaceChildren(...regs.map((r) => {
      const a = r.acao || "";
      const cl = a === "ERRO" ? "erro" : GRAVOU.test(a) ? "ok" : /^(Pendente|Conferir|Não encontrado|Desligado|Passaria|Criaria)/.test(a) ? "atencao" : "";
      return el("li", {}, el("span", {}, el("b", { text: `${nomeBonito(r.nome)} · ${r.curso}` }), r.observacao ? el("small", { class: "c-suave", text: " " + r.observacao } ) : null),
        el("span", { class: "c-chip " + cl, text: a + (r.solicitacao ? ` (${r.solicitacao})` : "") }));
    }));
  }
  async function retomarLeitura() {
    const [ultLer] = await SMS.listarTarefas("automacao", "ler_arquivos", 1);
    const [ultAnexar] = await SMS.listarTarefas("automacao", "anexar", 1);
    const jaGravado = ultLer && ultAnexar && (ultAnexar.parametros || {}).leitura_id === ultLer.id && !(ultAnexar.parametros || {}).conferir;
    if (!ultLer || jaGravado) return;
    if (SMS.terminou(ultLer)) aoLer(ultLer);
    else aoLer(await seguir(ultLer, $("#c-pdf-prog"), "Lendo PDFs"));
  }
  function desenharReefMao() {
    const b = confs.reef_auto_busca || {};
    $("#c-passo-reef-dica").textContent = `Montar de novo fora do horário das ${b.hora || "07:00"}.`;
    const a = confs.automacao_auto || {};
    $("#c-passo-periodo-dica").textContent = `Buscar além dos últimos ${a.dias || 30} dias.`;
    const t = ultimas["reef/buscar"];
    const caixa = $("#c-reef-ultima");
    if (!t) { caixa.textContent = "Ainda não há busca da REEF."; return; }
    const r = t.resumo || {};
    caixa.replaceChildren(
      el("b", { text: `Última busca: ${quandoTexto(t.criado_em)}` }),
      el("p", { class: "c-suave", text: `${r.total ?? "?"} encontrados · ${r.no_formulario ?? "?"} no formulário${r.aviso ? " · formulário em versão simples" : ""}` }),
      el("div", { class: "c-acoes-linha" }, ...(r.arquivos || []).map((f) => el("button", { class: "c-bt pequeno", type: "button", text: "Baixar " + f.nome.replace(/\.(xlsx?|xls)$/i, ""), onclick: () => SMS.baixar(f.caminho) }))));
  }
  async function montarReef() {
    const b = confs.reef_auto_busca || {};
    const cursos = b.cursos || CURSOS_REEF;
    if (!(await SMS.confirmar({ titulo: "Montar o formulário da REEF agora?", texto: "O robô busca no VLP quem vence e monta o formulário. O e-mail não sai sozinho: confira e envie pela tela da REEF.",
      detalhes: [["Treinamentos", cursos.join(", ")]], confirmar: "Montar agora" }))) return;
    let t;
    try { t = await SMS.criarTarefa("reef", "buscar", { cursos, conferir_kemis: b.conferir_kemis !== false }); } catch (e) { return; }
    await seguir(t, $("#c-reef-prog"), "Busca da REEF");
    await carregarUltimas();
    desenharReefMao();
  }
  async function rodarPeriodo(ev) {
    ev.preventDefault();
    const ini = $("#c-per-ini").value, fim = $("#c-per-fim").value;
    if (!ini || !fim || ini > fim) return avisar("Escolha um período válido (De antes de Até).", "erro");
    const kemis = $("#c-per-kemis").checked, asurre = $("#c-per-asurre").checked, sharepoint = $("#c-per-sp").checked;
    if (!(kemis || asurre || sharepoint)) return avisar("Marque pelo menos um lugar para procurar.", "erro");
    const conferir = $("#c-per-conferir").checked;
    const nomes = $("#c-per-nomes").value.split("\n").map((s) => s.trim()).filter(Boolean);
    const br = (s) => s.split("-").reverse().join("/");
    if (!conferir && !(await SMS.confirmar({ titulo: "Gravar no VLP?", texto: "O robô procura os cursos concluídos e atualiza as solicitações no VLP.",
      detalhes: [["Período", `${br(ini)} a ${br(fim)}`], ["Onde", [kemis && "Kemis", asurre && "Asurre", sharepoint && "SharePoint"].filter(Boolean).join(", ")], ["Nomes", nomes.length ? String(nomes.length) : "todos"]],
      nota: "Para ver o resultado sem gravar nada, marque \"Só conferir\" antes.", confirmar: "Gravar no VLP" }))) return;
    let t;
    try { t = await SMS.criarTarefa("automacao", "executar", { ini, fim, kemis, asurre, sharepoint, conferir, nomes }); } catch (e) { return; }
    await seguir(t, $("#c-per-prog"), "Cursos do período");
  }
  let passoMao = "pdf";
  function mostrarPasso(p) {
    passoMao = p;
    for (const b of document.querySelectorAll("#c-passos [role=tab]")) {
      const sel = b.dataset.passo === p;
      b.setAttribute("aria-selected", String(sel));
      b.tabIndex = sel ? 0 : -1;
      $("#" + b.getAttribute("aria-controls")).hidden = !sel;
    }
    if (p === "reef") desenharReefMao();
  }

  // ------------------------------------------------------------------ navegação
  const VISTAS = ["inicio", "colaboradores", "robo", "mao"];
  let vistaAtual = "";
  function irPara(vista, passo, nome) {
    location.hash = vista + (passo ? "/" + passo : "");
    if (nome) setTimeout(() => {
      const alvo = document.querySelector(`.c-pend[data-nome="${CSS.escape(nome)}"]`);
      if (alvo) { alvo.scrollIntoView({ behavior: "smooth", block: "center" }); alvo.setAttribute("tabindex", "-1"); alvo.focus({ preventScroll: true }); }
    }, 60);
  }
  function lerHash() {
    const [v, p] = location.hash.replace(/^#/, "").split("/");
    const vista = VISTAS.includes(v) && !(v === "mao" && SMS.soLeitura()) ? v : "inicio";
    const mudou = vista !== vistaAtual;
    vistaAtual = vista;
    for (const x of VISTAS) $("#vista-" + x).hidden = x !== vista;
    for (const a of document.querySelectorAll(".c-nav a")) {
      if (a.dataset.vista === vista) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    if (vista === "mao" && p) mostrarPasso(p);
    if (mudou) { window.scrollTo(0, 0); desenhar(); if (vista === "colaboradores") carregarPessoas(); }
    document.title = `${{ inicio: "Início", colaboradores: "Colaboradores", robo: "O robô", mao: "Fazer à mão" }[vista]} · Central do robô`;
  }
  function desenhar() {
    desenharPill();
    if (vistaAtual === "inicio") desenharInicio();
    else if (vistaAtual === "robo") desenharRobo();
    else if (vistaAtual === "mao") desenharReefMao();
  }

  // ------------------------------------------------------------------ início
  async function iniciar() {
    if (!sb) { location.replace("index.html"); return; }
    const s = await SMS.sessao();
    if (!s) { location.replace("index.html"); return; }
    const { data: membro } = await sb.rpc("eh_membro");
    if (!membro) {
      document.querySelector("main").replaceChildren(el("div", { class: "c-alerta erro", text: "Seu login ainda não foi liberado para o SMS Web. Peça para incluir o seu e-mail na tabela \"membros\" do Supabase." }));
      return;
    }
    await SMS.carregarPerfil();
    if (!SMS.podeAbrir("central")) { location.replace("acompanhamento.html"); return; }   // Central: só ADM
    eu = s.user ? s.user.email : "";
    const local = eu.split("@")[0].split(/[._-]+/).filter(Boolean);
    $("#c-avatar").textContent = ((local[0] || "?")[0] + (local[1] ? local[1][0] : "")).toUpperCase();
    $("#c-avatar").setAttribute("aria-label", "Conta " + eu);
    $("#c-email").textContent = eu;
    const menu = $("#c-menu-conta"), av = $("#c-avatar");
    av.addEventListener("click", () => { menu.hidden = !menu.hidden; av.setAttribute("aria-expanded", String(!menu.hidden)); });
    document.addEventListener("click", (e) => { if (!e.target.closest(".c-conta")) { menu.hidden = true; av.setAttribute("aria-expanded", "false"); } });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { menu.hidden = true; av.setAttribute("aria-expanded", "false"); av.focus(); } });
    $("#c-sair").addEventListener("click", SMS.sair);

    // interruptores
    $("#c-auto-bt").addEventListener("click", () => ligarAutomatico(!ligado()));
    $("#c-teste-bt").addEventListener("click", async () => {
      if (!ligado()) { modoTesteLocal = !modoTesteLocal; desenhar(); return; }
      const novo = !sist.v.so_conferir;
      if (!(await SMS.confirmar({ titulo: novo ? "Passar para o modo teste?" : "Sair do modo teste?",
        texto: novo ? "As próximas rodadas só conferem: não gravam no VLP, não enviam e-mail nem mensagem." : "As próximas rodadas voltam a gravar no VLP e a enviar e-mail e mensagem.",
        confirmar: novo ? "Modo teste" : "Gravar de verdade" }))) return;
      await ligarAutomatico(true, novo);
    });
    // colaboradores
    let timerBusca = null;
    $("#c-busca").addEventListener("input", () => { clearTimeout(timerBusca); timerBusca = setTimeout(carregarPessoas, 350); });
    for (const b of document.querySelectorAll("#c-filtros button")) {
      b.addEventListener("click", () => {
        filtroColab = b.dataset.filtro;
        for (const x of document.querySelectorAll("#c-filtros button")) x.setAttribute("aria-pressed", String(x === b));
        desenharPessoas();
      });
    }
    // fazer à mão
    for (const b of document.querySelectorAll("#c-passos [role=tab]")) b.addEventListener("click", () => irPara("mao", b.dataset.passo));
    $("#c-passos").addEventListener("keydown", (e) => {
      if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
      const tabs = [...document.querySelectorAll("#c-passos [role=tab]")];
      const i = tabs.findIndex((t) => t.dataset.passo === passoMao);
      const n = tabs[(i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      e.preventDefault(); n.focus(); irPara("mao", n.dataset.passo);
    });
    const zona = $("#c-soltar");
    $("#c-pdfs").addEventListener("change", (e) => enviarPdfs(e.target.files));
    zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("arrastando"); });
    zona.addEventListener("dragleave", () => zona.classList.remove("arrastando"));
    zona.addEventListener("drop", (e) => { e.preventDefault(); zona.classList.remove("arrastando"); enviarPdfs(e.dataTransfer.files); });
    $("#c-lancar").addEventListener("click", lancarPdfs);
    $("#c-reef-montar").addEventListener("click", montarReef);
    $("#c-form-periodo").addEventListener("submit", rodarPeriodo);
    $("#c-per-fim").value = SMS.isoLocal(new Date());
    $("#c-per-ini").value = hojeMenos(180);

    // quando o estado do robô ou do automático muda, as pendências mudam junto
    SMS.vigiarRobo((info) => { const mudou = info.estado !== roboInfo.estado; roboInfo = info; if (mudou) recarregarLogo(); else desenhar(); });
    SMS.vigiarSistema((e) => { const mudou = e.estado !== sist.estado || !!(e.v || {}).so_conferir !== !!sist.v.so_conferir; sist = { estado: e.estado, v: e.v || {} }; if (mudou) recarregarLogo(); else desenhar(); });
    sb.channel("central-tarefas").on("postgres_changes", { event: "*", schema: "public", table: "tarefas" }, recarregarLogo).subscribe();
    window.addEventListener("hashchange", lerHash);
    mostrarPasso("pdf");
    await recarregar();
    lerHash();
    retomarLeitura();
    setInterval(recarregar, 60000);
    setInterval(() => { desenharPill(); if (vistaAtual === "inicio") desenharAgora(); }, 20000);
  }

  iniciar();
})();
