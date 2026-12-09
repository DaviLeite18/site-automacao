/* Portal do SMS – Faltando no VLP: treinamentos exigidos pela Matriz de documentos que não estão no VLP,
   para procurar na pasta do colaborador no SharePoint, conferir o PDF, ler com OCR e anexar no VLP.
   Os dados vêm do SMS (Gestão de Cursos e Treinamentos), abertos só com o login do Portal do SMS (veja sso-gestao.js);
   a lista vem pronta do servidor (função sms-faltando, o mesmo cálculo da tela do SMS). */
(function () {
  "use strict";
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const fmt = d => d ? d.split('-').reverse().join('/') : '';
  // ================================================================== lista pronta (calculada no servidor)
  // A Edge Function sms-faltando (projeto do SMS – Gestão) faz o mesmo cálculo da tela do SMS e guarda o resultado em
  // sms_faltando: roda depois de cada robô do VLP (VPS), no botão Atualizar e quando a lista está velha. A tela só lê.
  const FN_FALTANDO = "https://fzugytxlmuccmrwwjzev.supabase.co/functions/v1/sms-faltando";
  const VELHA_MIN = 90;   // lista calculada há mais de 90 min (ou com erro): ao abrir, a tela pede um cálculo novo
  const SB = SSO_GESTAO.cliente();   // sessão só na memória, aberta com o login do Portal do SMS
  let D = { matriz: [], atualizado: "" }, META = {}, AFAST = new Map(), RECALC = false;
  let MARCAS = new Map(), LINHAS = [], VIS = [];
  let ACHADOS = new Map();   // resultado da busca do robô no SharePoint, por colaborador|curso
  let SOLIC = new Map();     // Solicitação de curso do portal (vlp_solicitacoes), a mais nova por colaborador|curso da matriz
  const F = { st: "pendente", q: "", cli: "", pos: "", curso: "" };
  try { const s = JSON.parse(sessionStorage.getItem("falt:f") || "{}"); Object.assign(F, s); } catch (e) { /* sem armazenamento */ }
  const guarda = () => { try { sessionStorage.setItem("falt:f", JSON.stringify(F)); } catch (e) { /* idem */ } };

  async function carregar() {
    const q = async (t, o) => { const todos = []; for (let de = 0; ; de += 1000) { let x = SB.from(t).select("*"); if (o) x = x.order(o); const r = await x.range(de, de + 999); if (r.error) throw r.error; todos.push(...r.data); if (r.data.length < 1000) return todos; } };
    const [fl, mz, marcas, meta, ex] = await Promise.all([q("sms_faltando", "nome"), q("sms_matriz", "nome"), q("sms_sp_marcas"),
      SB.from("sms_faltando_meta").select("gerado_em,vlp_lido_em,total,pessoas,erro,calculando_desde").eq("id", 1).maybeSingle(),
      SB.from("ce_execucoes").select("fim").in("rotina", ["documentos", "situacao"]).eq("ok", true).order("fim", { ascending: false }).limit(1)]);
    if (meta.error) throw meta.error;
    if (!mz.length) throw new Error("sem acesso aos dados do SMS");
    META = meta.data || {};
    const ult = ex.data && ex.data[0] && ex.data[0].fim;
    D = { matriz: mz, atualizado: ult ? new Date(ult).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "" };
    MARCAS = new Map((marcas || []).map((x) => [x.codigo + "|" + x.curso_id, x]));
    await carregarSolicitacoes();
    AFAST = new Map(); const P = new Map();
    LINHAS = fl.map((r) => {
      const k = String(r.codigo);
      if (!P.has(k)) P.set(k, { codigo: r.codigo, nome: r.nome, funcao: r.funcao, cliente: r.cliente, unidade_id: r.unidade_id, sigla: r.sigla, situacao: r.situacao, grupo: r.grupo, prog: r.prog || null });
      if (r.af) AFAST.set(k, r.af);
      return { p: P.get(k), x: { curso: r.curso, curso_id: r.curso_id, novo: !!r.novo, provisorio: !!r.provisorio, sit: "faltando" } };
    });
  }
  /** Pede à função um cálculo novo (ela não recalcula se o último tem menos de 1 min, nem faz dois ao mesmo tempo). */
  async function recalcular() {
    const r = await fetch(FN_FALTANDO, { method: "POST" }).then((x) => x.json()).catch((e) => ({ erro: String(e.message || e) }));
    if (r && r.calculando) {   // outro cálculo em andamento: espera ele terminar (até 1 min)
      for (let i = 0; i < 12; i++) {
        await new Promise((ok) => setTimeout(ok, 5000));
        const { data } = await SB.from("sms_faltando_meta").select("calculando_desde,erro").eq("id", 1).maybeSingle();
        if (data && !data.calculando_desde) return { ok: !data.erro, erro: data.erro || "" };
      }
    }
    return r || {};
  }
  const velha = () => !META.gerado_em || !!META.erro || Date.now() - new Date(META.gerado_em) > VELHA_MIN * 60e3;
  const quando = (d) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  // ================================================================== tela
  const $id = (i) => document.getElementById(i);
  const ST = { achado: "Achei no SharePoint", nao_achado: "Não está no SharePoint", incluido: "Incluído no VLP" };
  const CLS = { achado: "atencao", nao_achado: "erro", incluido: "ok" };
  const sigla = (p) => p.sigla || "Reserva";   // navio (centro de custo) já vem calculado do servidor
  const posDe = (p) => (p.situacao === "E" ? "E" : p.prog ? "P" : "D");
  const POS = { E: "A bordo", P: "Programado (RT)", D: "Em terra" };
  const marca = (l) => MARCAS.get(l.p.codigo + "|" + l.x.curso_id);
  const nomeCurso = (x) => x.curso.replace(/ \(declaração provisória\)/i, "");
  // SharePoint da empresa: quem procura é o robô do Portal do SMS, na ATIVOS (tarefa automacao/procurar_sp)
  const SP_SITE = "https://fratellicosulichltdaa.sharepoint.com/sites/FCdB-COLABS";
  const SP_ATIVOS = SP_SITE + "/Documentos%20Compartilhados/Forms/AllItems.aspx?id=%2Fsites%2FFCdB%2DCOLABS%2FDocumentos%20Compartilhados%2FATIVOS";
  const chaveL = (l) => l.p.codigo + "|" + l.x.curso_id;
  const achado = (l) => ACHADOS.get(chaveL(l));
  function folha(l) { const r = achado(l); return (r && r.pasta_link) || ""; }
  function busca(p, x) {
    const termo = nomeCurso(x).replace(/\(.*?\)/g, "").split(/\s+-\s+|\s+/).slice(0, 4).join(" ");
    return SP_SITE + "/_layouts/15/search.aspx/siteall?q=" + encodeURIComponent(`"${p.nome}" ${termo}`);
  }
  const passaSt = (l) => { const m = marca(l); return F.st === "todos" ? true : F.st === "pendente" ? !m : !!m && m.status === F.st; };
  const passaResto = (l) => (!F.cli || (l.p.cliente || "SEM CLIENTE") === F.cli) && (!F.pos || posDe(l.p) === F.pos) && (!F.curso || nomeCurso(l.x) === F.curso)
    && (!F.q || norm(l.p.nome + " " + (l.p.funcao || "") + " " + l.p.codigo + " " + (l.p.cliente || "") + " " + sigla(l.p) + " " + l.x.curso).includes(norm(F.q)));

  function opcoes(sel, valores, todos, atual) {
    sel.innerHTML = `<option value="">${esc(todos)}</option>` + valores.map(([v, t]) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(t)}</option>`).join("");
  }
  function montarFiltros() {
    const base = LINHAS;
    const conta = (f) => { const m = new Map(); base.forEach((l) => { const k = f(l); m.set(k, (m.get(k) || 0) + 1); }); return m; };
    const cli = conta((l) => l.p.cliente || "SEM CLIENTE"), cur = conta((l) => nomeCurso(l.x)), pos = conta((l) => posDe(l.p));
    opcoes($id("f-cli"), [...cli].sort((a, b) => a[0].localeCompare(b[0])).map(([k, n]) => [k, `${k} (${n})`]), "Todos os clientes", F.cli);
    opcoes($id("f-curso"), [...cur].sort((a, b) => a[0].localeCompare(b[0])).map(([k, n]) => [k, `${k} (${n})`]), "Todos os treinamentos", F.curso);
    opcoes($id("f-pos"), ["E", "P", "D"].filter((k) => pos.has(k)).map((k) => [k, `${POS[k]} (${pos.get(k)})`]), "A bordo, programados e em terra", F.pos);
    $id("f-q").value = F.q;
  }
  function desenhar() {
    guarda();
    const resto = LINHAS.filter(passaResto);
    const n = (s) => resto.filter((l) => { const m = marca(l); return s === "todos" ? true : s === "pendente" ? !m : !!m && m.status === s; }).length;
    $id("f-st").innerHTML = [["pendente", "A procurar"], ["achado", "Achei"], ["nao_achado", "Não está"], ["incluido", "Incluído no VLP"], ["todos", "Todos"]]
      .map(([v, t]) => `<button type="button" data-st="${v}" class="${F.st === v ? "ativa" : ""}" aria-pressed="${F.st === v}">${v !== "todos" && v !== "pendente" ? `<span class="ponto ${CLS[v]}" aria-hidden="true"></span>` : ""}${t}<b class="conta">${n(v)}</b></button>`).join("");
    VIS = resto.filter(passaSt).sort((a, b) => ({ E: 0, P: 1, D: 2 }[posDe(a.p)] - { E: 0, P: 1, D: 2 }[posDe(b.p)]) || (a.p.cliente || "").localeCompare(b.p.cliente || "")
      || a.p.nome.localeCompare(b.p.nome) || a.x.curso.localeCompare(b.x.curso));
    const pessoasN = new Set(LINHAS.map((l) => l.p.codigo)).size;
    $id("resumo").innerHTML = `<span class="chip erro">Faltando no VLP: <b>${LINHAS.length}</b></span><span class="chip">Colaboradores: <b>${pessoasN}</b></span>`
      + `<span class="chip atencao">A procurar: <b>${LINHAS.filter((l) => !marca(l)).length}</b></span><span class="chip ok">Incluídos no VLP: <b>${LINHAS.filter((l) => (marca(l) || {}).status === "incluido").length}</b></span>`;
    // percentual de atualização: o que já foi incluído no VLP (inclusive o que já saiu da lista na leitura seguinte do VLP)
    const chaves = new Set(LINHAS.map((l) => l.p.codigo + "|" + l.x.curso_id));
    const incl = [...MARCAS.values()].filter((m) => m.status === "incluido");
    const fora = incl.filter((m) => !chaves.has(m.codigo + "|" + m.curso_id)).length;
    const feitos = incl.length, totalP = LINHAS.length + fora, pct = totalP ? Math.round((feitos / totalP) * 1000) / 10 : 100;
    $id("f-prog").innerHTML = `<span class="fv-prog-txt">Atualização no VLP: <b>${String(pct).replace(".", ",")}%</b></span>`
      + `<progress max="${totalP || 1}" value="${feitos}" aria-label="Percentual incluído no VLP"></progress><span class="fv-prog-sub">${feitos} de ${totalP} incluídos</span>`;
    $id("sp-raiz").href = SP_ATIVOS;
    const nBusca = alvoBusca().length;
    $id("bt-procurar").hidden = !PODE_PROCURAR || !!BUSCA || !nBusca;
    $id("bt-procurar").textContent = `Procurar no SharePoint (${nBusca})`;
    $id("sp-ultima").textContent = BUSCA ? "· o robô está procurando…" : ULTIMA_BUSCA ? `· última busca: ${ULTIMA_BUSCA}` : "";
    $id("conta").textContent = `${VIS.length} de ${LINHAS.length}`;
    $id("bt-limpar").hidden = !(F.q || F.cli || F.pos || F.curso);
    $id("carimbo").textContent = [D.atualizado && `Dados do VLP lidos em ${D.atualizado}`, RECALC ? "recalculando a lista…" : META.gerado_em && `lista calculada em ${quando(META.gerado_em)}`,
      !RECALC && META.erro && `o último cálculo deu erro (${META.erro})`].filter(Boolean).join(" · ") + ".";
    if (!VIS.length) { $id("corpo").innerHTML = `<tr><td colspan="6"><div class="vazio">${LINHAS.length ? "Nada nesta lista com esses filtros." : RECALC ? "Calculando a lista…" : "Nenhum treinamento faltando no VLP."}</div></td></tr>`; return; }
    $id("corpo").innerHTML = VIS.map((l, i) => {
      const { p, x } = l, m = marca(l), f = folha(l), b = busca(p, x), af = AFAST.get(String(p.codigo));
      const pos = posDe(p), tagPos = pos === "E" ? '<span class="fv-pos emb">A bordo</span>' : pos === "P" ? `<span class="fv-pos prog" title="${esc("RT " + p.prog.num + " · " + p.prog.navio)}">Embarca ${esc(p.prog.quando)}</span>` : "";
      const tagAf = af ? `<span class="fv-af">${esc(af.tipo === "ferias" ? "Férias" : af.tipo === "atestados" ? "Atestado" : "Afastado")}${af.fim ? " até " + esc(fmt(af.fim).slice(0, 5)) : ""}</span>` : "";
      return `<tr class="${m ? CLS[m.status] : ""}"><td class="forte">${esc(p.nome)}<div class="fv-sub">${esc(p.funcao || "")} · mat. ${esc(p.codigo)} ${tagPos}${tagAf}</div></td>
        <td class="nw">${esc(p.cliente || "")}<div class="fv-sub">${esc(sigla(p))}</div></td>
        <td><span class="res-selo erro">${esc(x.curso)}</span>${x.novo ? ' <span class="fv-novo" title="O funcionário não tem esta restrição no cadastro do VLP: crie a restrição antes de anexar o documento">NOVO</span>' : ""}</td>
        <td class="fv-acoes">${celulaSp(l, i, f, b)}${celulaSolic(l, m)}</td>
        <td><select class="fv-sel" data-i="${i}" aria-label="Situação de ${esc(p.nome)} – ${esc(x.curso)}"><option value="">A procurar</option>${Object.entries(ST).map(([k, t]) => `<option value="${k}"${m && m.status === k ? " selected" : ""}>${t}</option>`).join("")}</select></td>
        <td class="nw suave">${m && m.em ? esc(new Date(m.em).toLocaleDateString("pt-BR")) : ""}</td></tr>`;
    }).join("");
  }
  /** Solicitação de curso do portal para a linha (a mais nova que não foi cancelada) */
  async function carregarSolicitacoes() {
    SOLIC = new Map();
    const { data, error } = await SB.from("vlp_solicitacoes").select("id,codigo,matriz_id,status,nro_solic,ini,fim").neq("status", "cancelada").order("id");
    if (error) return;   // sem a tabela ou sem acesso: só não mostra
    for (const r of data || []) if (r.matriz_id) SOLIC.set(r.codigo + "|" + r.matriz_id, r);
  }
  const SOL_TXT = { aguardando_data: "aguardando data", pendente: "na fila do robô", rodando: "enviando ao VLP", ok: "feita no VLP", erro: "com erro" };
  /** "Solicitar curso" (abre a tela Solicitação de curso já com o colaborador e o curso) ou a situação da que já existe */
  function celulaSolic(l, m) {
    const s = SOLIC.get(l.p.codigo + "|" + l.x.curso_id);
    if (s) return `<div class="fv-solic ${s.status === "erro" ? "erro" : s.status === "ok" ? "ok" : ""}"><a href="solicitacao.html?id=${s.id}" target="_blank" rel="noopener">Solicitação de curso</a>: ${esc(SOL_TXT[s.status] || s.status)}${s.nro_solic ? " · nº " + esc(s.nro_solic) : ""}${s.ini ? " · " + esc(fmt(s.ini).slice(0, 5)) : ""}</div>`;
    if (!PODE_VLP || (m && m.status === "incluido")) return "";
    const q = new URLSearchParams({ codigo: l.p.codigo, matriz: l.x.curso_id, curso: l.x.curso });
    return ` <a class="bt pequeno linha" href="solicitacao.html?${q}" target="_blank" rel="noopener" title="Abre a Solicitação de curso com o colaborador e o curso desta linha">Solicitar curso</a>`;
  }
  /** Ações da linha: o que o robô achou no SharePoint (Conferir / Abrir) ou o motivo de não ter achado. */
  function celulaSp(l, i, f, b) {
    const r = achado(l), m = marca(l);
    const linkPasta = f ? `<a class="bt pequeno linha" href="${esc(f)}" target="_blank" rel="noopener">Pasta</a> ` : "";
    const linkBusca = `<a class="bt pequeno linha" href="${esc(b)}" target="_blank" rel="noopener" title="Procura o nome e o treinamento no SharePoint">Buscar</a>`;
    const deNovo = PODE_PROCURAR && !BUSCA && (!m || m.status !== "incluido");
    if (r && r.achou) {
      const outro = outroCurso(l, r.item && r.item.curso, r.substituto ? r.substituto_id : null);
      return `<div class="fv-achou" title="${esc(r.rel || r.arquivo)}">Achei: ${esc(r.arquivo)}${r.substituto ? ` <span class="suave">· ${esc(r.substituto)}, que substitui o curso</span>` : ""}${r.item && r.item.validade ? ` <span class="suave">· vence ${esc(r.item.validade)}</span>` : ""}${emissorLido(r.item)}</div>`
        + (outro ? `<div class="fv-outro">⚠ ${esc(avisoOutro(outro, l.x.curso))}</div>` : "")
        + (PODE_ANEXAR && (!m || m.status !== "incluido") ? `<button type="button" class="bt pequeno" data-anexar="${i}">Conferir</button> ` : "")
        + `<a class="bt pequeno linha" href="${esc(r.sp_link)}" target="_blank" rel="noopener">Abrir</a> ` + linkPasta
        + (deNovo ? `<button type="button" class="bt pequeno linha" data-procurar="${i}" title="O robô procura este treinamento de novo no SharePoint">Procurar de novo</button>` : "");
    }
    return (r ? `<div class="fv-naoachou">${esc(r.motivo || "O robô não achou o arquivo.")}</div>` : "") + linkPasta + linkBusca
      + (deNovo ? ` <button type="button" class="bt pequeno linha" data-procurar="${i}">${r ? "Procurar de novo" : "Procurar"}</button>` : "")
      + (PODE_ANEXAR ? ` <button type="button" class="bt pequeno" data-anexar="${i}">Ver / ler PDF</button>` : "");
  }
  const marcar = (i, status) => marcarLinha(VIS[i], status);
  async function marcarLinha(l, status) {
    if (!l) return; const codigo = String(l.p.codigo), curso_id = l.x.curso_id, k = codigo + "|" + curso_id;
    const r = status ? await SB.from("sms_sp_marcas").upsert({ codigo, curso_id, status, em: new Date().toISOString(), obs: "Marcado na tela" })
      : await SB.from("sms_sp_marcas").delete().eq("codigo", codigo).eq("curso_id", curso_id);
    if (r.error) { SMS.avisar("Não consegui salvar: " + r.error.message, "erro"); desenhar(); return; }
    if (status) MARCAS.set(k, { codigo, curso_id, status, em: new Date().toISOString(), obs: "Marcado na tela" }); else MARCAS.delete(k);
    SMS.avisar(`${l.p.nome}: ${status ? ST[status].toLowerCase() : "voltou para a procurar"}.`, "ok");
    desenhar();
  }
  function baixarCsv() {
    const c = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const linhas = [["Colaborador", "Matrícula", "Função", "Cliente", "Navio", "Posição", "Treinamento faltando no VLP", "Situação", "Pasta SharePoint"]]
      .concat(VIS.map((l) => { const m = marca(l); return [l.p.nome, l.p.codigo, l.p.funcao, l.p.cliente, sigla(l.p), POS[posDe(l.p)], l.x.curso, m ? ST[m.status] : "A procurar", folha(l) || ((achado(l) || {}).sp_link || "")]; }));
    const blob = new Blob(["﻿" + linhas.map((r) => r.map(c).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `faltando-no-vlp-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ================================================================== anexar no VLP (mesma leitura OCR da tela Certificados)
  // 1) escolhe o PDF baixado da pasta do colaborador e confere vendo o arquivo; 2) o robô lê (automacao/ler_arquivos);
  // 3) confere/corrige os campos (curso, tipo, datas, emissor); 4) o robô anexa no VLP (automacao/anexar). Gravou -> "Incluído no VLP".
  let PODE_ANEXAR = false, ANX = null, quadroLer = null, quadroAnx = null;
  const CURSOS_ARQ = ["CBSP", "CPSO", "CA-EBS", "T-HUET", "NR-12", "NR-11/17", "NR-20/26"];
  const TIPOS_ARQ = ["Certificado", "Declaração"];
  let FORN = ["", "WEST GROUP (MACAÉ)", "LIGHTHOUSE", "REEF", "FOX", "AUTORIDADE MARITIMA"];
  const DATA_BR = /^\d{2}\/\d{2}\/\d{4}$/;
  const GRAVOU = /^(Atualizada para Apto|Criada como Apto|Apto Parcial \(declaração anexada|Criada Em andamento)/;
  const NU = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  /** treinamento da matriz -> curso que o robô sabe anexar (ou "" se ainda não sabe) */
  function cursoArq(x) {
    const n = NU(x.curso).replace(/\(.*?\)/g, " ");
    if (/\bCBSP\b|\bCIR\b/.test(n)) return "CBSP";
    if (/\bCPSO\b/.test(n)) return "CPSO";
    if (/\bEBS\b/.test(n)) return "CA-EBS";
    if (/HUET/.test(n)) return "T-HUET";
    const nr = n.replace(/\bNR\s*-?\s*0*(\d+)/g, "NR$1");
    if (/\bNR12\b/.test(nr)) return "NR-12";
    if (/\bNR11\b|\bNR17\b/.test(nr)) return "NR-11/17";
    if (/\bNR20\b|\bNR26\b/.test(nr)) return "NR-20/26";
    return "";
  }
  /** O PDF lido é de outro curso que o robô conhece (ex.: linha do T-HUET e o PDF é do CBSP): devolve o curso lido, ou "" se está certo
   *  ou não dá para dizer. Vale o curso da linha, o documento que o substitui (ex.: CIR) e os nomes da Matriz. */
  function outroCurso(l, lido, subId) {
    lido = String(lido || "").trim();
    if (!CURSOS_ARQ.includes(lido) || lido === cursoArq(l.x)) return "";
    const s = subId ? D.matriz.find((y) => y.id === subId) : null;
    if (s && lido === cursoArq({ curso: s.nome || "" })) return "";
    const k = NU(lido).replace(/[^A-Z0-9]/g, "");
    const termos = [...termosDe(l.x), ...(s ? termosItem(s) : [])].map((t) => NU(t).replace(/[^A-Z0-9]/g, "")).filter(Boolean);
    return termos.some((t) => t.includes(k) || k.includes(t)) ? "" : lido;
  }
  const avisoOutro = (c, x) => `O PDF lido é do ${c}, não ${x ? "do " + x : "deste curso"}: confira antes de incluir.`;
  /** emissor lido no PDF (o robô lê do certificado; quando não acha, a conferência pede para preencher) */
  const emissorLido = (it) => !it ? "" : it.forn ? ` <span class="suave">· emissor ${esc(it.forn)}</span>` : ' <span class="fv-semforn">· sem emissor no PDF</span>';
  async function carregarFornecedores() {
    const { data } = await SMS.sb.from("configuracoes").select("valor").eq("chave", "vlp_fornecedores").maybeSingle();
    const nomes = ((data && data.valor && data.valor.lista) || []).map((f) => f.nome).filter(Boolean);
    if (nomes.length) FORN = ["", ...nomes];
  }
  function fornecedorDoVlp(lido) {
    if (!lido || FORN.includes(lido)) return lido || "";
    const achados = FORN.filter((f) => f && NU(f).includes(NU(lido).trim()));
    return achados.length === 1 ? achados[0] : lido;
  }
  function abrirAnexar(i) {
    const l = VIS[i]; if (!l) return;
    ANX = { l, arquivo: null, url: null, item: null, curso: cursoArq(l.x), subId: null };
    $id("anx-quem").textContent = `${l.p.nome} · mat. ${l.p.codigo}`;
    $id("anx-curso").textContent = l.x.curso;
    const r = achado(l), f = folha(l), b = busca(l.p, l.x);
    const outroR = r && r.achou ? outroCurso(l, r.item && r.item.curso, r.substituto ? r.substituto_id : null) : "";
    $id("anx-links").innerHTML = (r && r.achou ? `<span class="fv-achou">O robô achou: ${esc(r.rel || r.arquivo)}${r.pasta_nome ? ` (pasta ${esc(r.pasta_nome)})` : ""}${r.substituto ? ` – é o ${esc(r.substituto)}, que substitui este curso` : ""}${emissorLido(r.item)}</span>${outroR ? ` <span class="fv-outro">⚠ ${esc(avisoOutro(outroR, l.x.curso))}</span>` : ""} <a class="bt pequeno linha" href="${esc(r.sp_link)}" target="_blank" rel="noopener">Abrir no SharePoint</a> `
        : r ? `<span class="fv-naoachou">${esc(r.motivo || "O robô não achou o arquivo.")}</span> ` : "")
      + (f ? `<a class="bt pequeno linha" href="${esc(f)}" target="_blank" rel="noopener">Pasta do colaborador</a> ` : "")
      + `<a class="bt pequeno linha" href="${esc(b)}" target="_blank" rel="noopener">Buscar no SharePoint</a>`;
        $id("anx-arq").value = ""; $id("anx-ver").disabled = true; $id("anx-ler").disabled = true; $id("anx-arq-info").textContent = "";
    $id("anx-passo2").hidden = true;
    quadroLer.parar && quadroLer.parar();
    $id("anx-quadro-ler").hidden = true;
    $id("anexar").hidden = false; $id("anexar").scrollIntoView({ behavior: "smooth", block: "start" });
    if (r && r.achou && r.caminho) carregarAchado(r);
  }
  /** PDF que o robô achou no SharePoint: baixa do portal e já preenche os campos com a leitura dele. */
  async function carregarAchado(r) {
    const atual = ANX; if (!atual) return;
    $id("anx-arq-info").textContent = "Baixando o PDF que o robô achou no SharePoint…";
    try {
      const { data, error } = await SMS.sb.storage.from("arquivos").download(r.caminho);
      if (error || !data) throw new Error(error ? error.message : "arquivo vazio");
      if (ANX !== atual) return;
      if (ANX.url) URL.revokeObjectURL(ANX.url);
      ANX.arquivo = new File([data], r.arquivo || "arquivo.pdf", { type: "application/pdf" });
      ANX.subId = r.substituto_id || null;   // achou o documento que substitui o curso (ex.: CIR no lugar do CBSP)
      ANX.url = URL.createObjectURL(ANX.arquivo);
      $id("anx-ver").disabled = false; $id("anx-ler").disabled = false;
      $id("anx-arq-info").textContent = `${ANX.arquivo.name} · achado pelo robô. Abra em "Ver arquivo" e confira se é o documento certo.`;
      if (r.item) {
        ANX.leituraId = r.tarefa_id;
        ANX.item = { ...r.item, forn: fornecedorDoVlp(r.item.forn), curso: r.item.curso || ANX.curso, nome_lido: r.item.nome };
        await desenharCampos();
      }
    } catch (e) {
      if (ANX === atual) $id("anx-arq-info").textContent = `Não consegui baixar o PDF achado (${e.message || e}). Abra no SharePoint, baixe e escolha aqui.`;
    }
  }
  function fecharAnexar() { clearInterval(POLL); $id("anexar").hidden = true; if (ANX && ANX.url) URL.revokeObjectURL(ANX.url); ANX = null; }
  function escolheuArquivo() {
    const f = $id("anx-arq").files[0];
    if (ANX.url) URL.revokeObjectURL(ANX.url);
    ANX.arquivo = f || null; ANX.url = f ? URL.createObjectURL(f) : null; ANX.subId = null;
    const ruim = f && (!/\.pdf$/i.test(f.name) || f.size > 15 * 1048576);
    $id("anx-arq-info").textContent = !f ? "" : ruim ? "Só PDF de até 15 MB." : `${f.name} · ${(f.size / 1048576).toFixed(1)} MB — abra em "Ver arquivo" e confira se é o documento certo.`;
    $id("anx-ver").disabled = !f; $id("anx-ler").disabled = !f || ruim;
  }
  function verArquivo() { if (ANX && ANX.url) window.open(ANX.url, "_blank", "noopener"); }
  async function lerOcr() {
    if (!ANX || !ANX.arquivo) return;
    const bt = $id("anx-ler"); bt.disabled = true;
    try {
      const f = ANX.arquivo, lote = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
      const seguro = f.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "_");
      const caminho = `entrada/${lote}/001_${seguro}`;
      $id("anx-arq-info").textContent = "Enviando o PDF…";
      const { error } = await SMS.sb.storage.from("arquivos").upload(caminho, f, { contentType: "application/pdf", upsert: false });
      if (error) throw new Error(error.message);
      $id("anx-arq-info").textContent = "O robô está lendo o PDF (OCR)…";
      const t = await SMS.criarTarefa("automacao", "ler_arquivos", { arquivos: [{ caminho, nome: f.name }] });
      $id("anx-quadro-ler").hidden = false; quadroLer.seguir(t);
    } catch (e) { $id("anx-arq-info").textContent = ""; SMS.avisar("Não consegui enviar o PDF: " + e.message, "erro"); bt.disabled = false; }
  }
  // ================================================================== procurar no SharePoint (robô do Portal do SMS)
  let BUSCA = null, quadroSp = null, PODE_PROCURAR = false, ULTIMA_BUSCA = "";
  const MAX_BUSCA = 300;
  /** Linhas da lista na tela que vão para a busca: as que ainda não têm resultado (ou todas, para procurar de novo). */
  function alvoBusca() {
    const base = VIS.filter((l) => (marca(l) || {}).status !== "incluido");
    const novas = base.filter((l) => !achado(l));
    return novas.length ? novas : base;
  }
  const termosItem = (m) => [m.nome, m.abrev, m.curso_vlp, m.tipo_doc_vlp, ...(m.sinonimos || [])].filter(Boolean).map(String);
  function termosDe(x) {
    const m = D.matriz.find((y) => y.id === x.curso_id) || {};
    return [...new Set([nomeCurso(x), ...termosItem(m)])];
  }
  /** documento que substitui o curso na Matriz (ex.: CIR no lugar do CBSP): o robô procura se não achar o do curso */
  function subDe(x) { const m = D.matriz.find((y) => y.id === x.curso_id); return m && m.substituto_id ? D.matriz.find((y) => y.id === m.substituto_id) || null : null; }
  /** linha só do CIR: a busca não usa a regra do CBSP (é o CIR que substitui o CBSP, não o contrário) */
  const cursoArqBusca = (x) => { const n = NU(x.curso); return /\bCIR\b/.test(n) && !/\bCBSP\b/.test(n) ? "" : cursoArq(x); };
  async function procurar(linhas) {
    if (BUSCA) return SMS.avisar("O robô já está procurando: espere terminar.", "atencao");
    let alvo = (linhas || []).filter((l) => l && (marca(l) || {}).status !== "incluido");
    if (!alvo.length) return SMS.avisar("Nada para procurar nesta lista.", "atencao");
    const corta = alvo.length > MAX_BUSCA;
    if (corta) alvo = alvo.slice(0, MAX_BUSCA);
    const min = Math.max(1, Math.round((alvo.length * 6) / 60));
    if (alvo.length > 1 && !(await SMS.confirmar({ titulo: "Procurar no SharePoint?",
      texto: `O robô vai procurar ${alvo.length} treinamento(s) na ATIVOS: acha a pasta do colaborador e o arquivo do curso, baixa e lê as datas. Leva uns ${min} min.`,
      nota: (corta ? `A lista tem mais de ${MAX_BUSCA}: vão os ${MAX_BUSCA} primeiros (use os filtros para escolher). ` : "") + "Não grava nada no VLP: o que ele achar fica para você conferir.",
      confirmar: "Procurar" }))) return;
    const itens = alvo.map((l) => { const s = subDe(l.x);
      return { chave: chaveL(l), codigo: l.p.codigo, nome: l.p.nome, funcao: l.p.funcao || "", curso: nomeCurso(l.x), curso_id: l.x.curso_id,
        curso_arq: cursoArqBusca(l.x), termos: termosDe(l.x), ...(s ? { termos_sub: [...new Set(termosItem(s))], curso_sub: s.nome, sub_id: s.id } : {}) }; });
    try { BUSCA = await SMS.criarTarefa("automacao", "procurar_sp", { itens }); } catch (e) { return; }
    $id("sp-quadro").hidden = false; quadroSp.seguir(BUSCA); desenhar();
  }
  function terminouBusca(t) {
    BUSCA = null;
    if (t.status === "erro") {
      SMS.avisar(/desconhecida/i.test(t.erro || "") ? "O robô ainda não sabe procurar no SharePoint: instale a atualização do robô (versão 1.3.2) no computador dele."
        : "A busca no SharePoint deu erro: " + (t.erro || ""), "erro");
      desenhar(); return;
    }
    const r = t.resumo || {};
    if (r.erro_geral) SMS.avisar(r.erro_geral, "erro");
    juntarResultados([t]);
    marcarResultados(r.itens || []);
    desenhar();
  }
  /** Resultados das buscas (da mais antiga para a mais nova: a mais nova vale). */
  function juntarResultados(tarefas) {
    for (const t of tarefas) for (const it of ((t.resumo || {}).itens || [])) if (it && it.chave) ACHADOS.set(it.chave, { ...it, tarefa_id: t.id });
    const ult = tarefas.filter((t) => t.status === "concluida").slice(-1)[0];
    if (ult) ULTIMA_BUSCA = new Date(ult.terminado_em || ult.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }
  /** Quem ainda estava "A procurar" passa para Achei / Não está (o que alguém já marcou não muda).
   *  silencioso: ao abrir a tela (busca que terminou com a tela fechada) – sem aviso e sem trocar o filtro. */
  async function marcarResultados(itens, silencioso) {
    const linhas = new Map(LINHAS.map((l) => [chaveL(l), l])), em = new Date().toISOString(), rows = [];
    for (const it of itens) {
      const l = linhas.get(it.chave); if (!l) continue;
      const m = marca(l);
      if (m && (m.status === "incluido" || !String(m.obs || "").startsWith("Robô:"))) continue;
      if (m && m.status === (it.achou ? "achado" : "nao_achado") && m.obs === "Robô: " + (it.achou ? it.rel || it.arquivo : it.motivo || "não achou")) continue;
      rows.push({ codigo: String(l.p.codigo), curso_id: l.x.curso_id, status: it.achou ? "achado" : "nao_achado", em,
        obs: "Robô: " + (it.achou ? it.rel || it.arquivo : it.motivo || "não achou") });
    }
    if (!rows.length) {
      if (!silencioso && itens.length) SMS.avisar(`Busca no SharePoint terminou: ${itens.filter((x) => x.achou).length} achado(s), ${itens.filter((x) => !x.achou).length} não achado(s).`, "ok");
      return;
    }
    const { error } = await SB.from("sms_sp_marcas").upsert(rows);
    if (error) return SMS.avisar("Não consegui marcar o resultado da busca: " + error.message, "erro");
    rows.forEach((x) => MARCAS.set(x.codigo + "|" + x.curso_id, x));
    const a = rows.filter((x) => x.status === "achado").length;
    if (!silencioso) {
      SMS.avisar(`Busca no SharePoint: ${a} achado(s) para conferir, ${rows.length - a} não achado(s).`, "ok");
      if (a && F.st === "pendente") F.st = "achado";
    }
    desenhar();
  }
  async function carregarBuscas() {
    const ts = (await SMS.listarTarefas("automacao", "procurar_sp", 15)) || [];
    const prontas = ts.filter((t) => t.status === "concluida" || t.status === "cancelada");
    juntarResultados(prontas.slice().reverse());
    // busca que terminou com a tela fechada (nas últimas 24 h): marca agora quem ainda está "A procurar"
    const ult = prontas[0];
    if (ult && Date.now() - new Date(ult.terminado_em || ult.criado_em) < 864e5) await marcarResultados((ult.resumo || {}).itens || [], true);
    const rodando = ts.find((t) => t.status === "pendente" || t.status === "rodando");
    if (rodando && quadroSp && !BUSCA) { BUSCA = rodando; $id("sp-quadro").hidden = false; quadroSp.seguir(rodando); }
  }
  function lido(t) {
    if (!ANX) return;
    $id("anx-ler").disabled = false;
    const it = t.status === "concluida" ? ((t.resumo || {}).itens || [])[0] : null;
    if (!it) { $id("anx-arq-info").textContent = "O robô não conseguiu ler este PDF. Confira o arquivo ou preencha na tela Certificados (OCR)."; return; }
    $id("anx-arq-info").textContent = "";
    ANX.leituraId = t.id;
    ANX.item = { ...it, forn: fornecedorDoVlp(it.forn), curso: it.curso || ANX.curso, nome_lido: it.nome };
    desenharCampos();
  }
  // ---------- campos do VLP (listas copiadas do VLP pelo robô 1)
  let LISTAS = null, PODE_VLP = false, POLL = null;
  async function carregarListas() {
    if (LISTAS) return LISTAS;
    const todos = []; for (let de = 0; ; de += 1000) { const r = await SB.from("vlp_listas").select("tipo,id,nome,extra").range(de, de + 999); if (r.error) break; todos.push(...r.data); if (r.data.length < 1000) break; }
    LISTAS = { restricao: todos.filter((x) => x.tipo === "restricao").sort((a, b) => a.nome.localeCompare(b.nome)), tipo_doc: todos.filter((x) => x.tipo === "tipo_doc").sort((a, b) => a.nome.localeCompare(b.nome)),
      emissor: todos.filter((x) => x.tipo === "emissor").sort((a, b) => a.nome.localeCompare(b.nome)) };
    $id("anx-emissores").innerHTML = LISTAS.emissor.map((e) => `<option value="${esc(e.nome)}">`).join("");
    return LISTAS;
  }
  const brIso = (s) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || "").trim()); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
  const KX = (s) => NU(s).replace(/&/g, " E ").replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  function emissorDoVlp(lido) {
    if (!lido || !LISTAS) return "";
    const k = KX(lido); const ex = LISTAS.emissor.find((e) => KX(e.nome) === k); if (ex) return ex.nome;
    const parc = LISTAS.emissor.filter((e) => KX(e.nome).includes(k) || k.includes(KX(e.nome))); return parc.length === 1 ? parc[0].nome : "";
  }
  async function desenharCampos() {
    const it = ANX.item, l = ANX.l;
    const difNome = it.nome_lido && NU(it.nome_lido).replace(/\s+/g, " ").trim() !== NU(l.p.nome).replace(/\s+/g, " ").trim();
    $id("anx-nome-aviso").hidden = !difNome;
    $id("anx-nome-aviso").textContent = difNome ? `Atenção: no PDF está "${it.nome_lido}", e a linha é de ${l.p.nome}. Confira se é o arquivo dele.` : "";
    const outro = outroCurso(l, it.curso, ANX.subId);
    $id("anx-curso-aviso").hidden = !outro;
    $id("anx-curso-aviso").textContent = outro ? avisoOutro(outro, l.x.curso) + " Se for o arquivo errado, escolha o PDF certo no passo 1." : "";
    $id("anx-leitura").textContent = it.leitura ? "Leitura com dúvida: " + it.leitura : "";
    $id("anx-lido").textContent = [it.curso, it.tipo, it.ini && "início " + it.ini, it.fim && "fim " + it.fim, it.validade && "validade " + it.validade, it.forn && "emissor " + it.forn].filter(Boolean).join(" · ") || "nada";
    await carregarListas();
    const m = D.matriz.find((y) => y.id === (ANX.subId || l.x.curso_id)) || {};   // documento substituto: a restrição dele
    const kR = [m.curso_vlp, m.nome, m.abrev, ...(m.sinonimos || [])].filter(Boolean).map(KX);
    const rSel = LISTAS.restricao.find((r) => kR.includes(KX(r.nome)));
    $id("anx-v-restr").innerHTML = '<option value="">— escolha —</option>' + LISTAS.restricao.map((r) => `<option value="${esc(r.nome)}"${rSel && r.id === rSel.id ? " selected" : ""}>${esc(r.nome)}</option>`).join("");
    const preTipo = () => { const rr = LISTAS.restricao.find((r) => r.nome === $id("anx-v-restr").value);
      const kT = [m.tipo_doc_vlp, rr && rr.extra && rr.extra.ttpdoc].filter(Boolean).map(KX);
      const t = LISTAS.tipo_doc.find((d) => kT.includes(KX(d.nome))) || (rr && LISTAS.tipo_doc.find((d) => d.extra && String(d.extra.rtemb) === rr.id));
      $id("anx-v-tipo").innerHTML = '<option value="">— escolha —</option>' + LISTAS.tipo_doc.map((d) => `<option value="${esc(d.nome)}"${t && d.id === t.id ? " selected" : ""}>${esc(d.nome)}</option>`).join(""); };
    preTipo(); $id("anx-v-restr").onchange = preTipo;
    $id("anx-v-ini").value = it.fim || it.ini || it.emissao || "";
    $id("anx-v-fim").value = it.validade || "";
    $id("anx-v-emissor").value = emissorDoVlp(it.forn);
    $id("anx-v-emissor-dica").textContent = !it.forn ? "O PDF não traz o emissor: escolha na lista do VLP (ou deixe vazio)."
      : !$id("anx-v-emissor").value ? `No PDF o emissor é ${it.forn}, que não está na lista de emissores do VLP: escolha o mais parecido (ou deixe vazio).` : `Emissor lido no PDF: ${it.forn}.`;
    $id("anx-v-info").textContent = LISTAS.restricao.length ? (l.x.novo ? "NOVO: o robô cria a restrição no cadastro, depois o documento e anexa o PDF." : "O robô usa a restrição que já existe (ou cria, se faltar), cadastra o documento e anexa o PDF.")
      : "As listas do VLP ainda não foram copiadas: rode o robô 1 (Cadastro) em Robôs do VLP.";
    $id("anx-vlp-pode").hidden = !PODE_VLP; $id("anx-vlp-sem").hidden = PODE_VLP;
    $id("anx-passo2").hidden = false; $id("anx-passo3").hidden = true;
  }
  async function incluirVlp() {
    const l = ANX.l, it = ANX.item;
    const restr = $id("anx-v-restr").value, tipo = $id("anx-v-tipo").value, emissor = $id("anx-v-emissor").value.trim();
    const ini = brIso($id("anx-v-ini").value), fimTxt = $id("anx-v-fim").value.trim(), fim = fimTxt ? brIso(fimTxt) : null;
    if (!restr || !tipo) return SMS.avisar("Escolha a restrição e o tipo de documento do VLP.", "erro");
    if (!ini) return SMS.avisar("\"Realizado em\" precisa estar em dd/mm/aaaa.", "erro");
    if (fimTxt && !fim) return SMS.avisar("\"Vence em\" precisa estar em dd/mm/aaaa (ou vazio para sem validade).", "erro");
    if (emissor && !LISTAS.emissor.some((e) => e.nome === emissor)) return SMS.avisar("Escolha o emissor da lista do VLP (ou deixe vazio).", "erro");
    const conferir = $id("anx-conferir").checked;
    const outro = outroCurso(l, it && it.curso, ANX.subId);
    if (!conferir && !(await SMS.confirmar({ titulo: "Gravar no VLP?", texto: (outro ? "Atenção: " + avisoOutro(outro, l.x.curso) + " " : "") + `O robô vai incluir no cadastro de ${l.p.nome}: restrição ${restr}${l.x.novo ? " (nova)" : ""}, documento ${tipo}${emissor ? " do emissor " + emissor : ""}, de ${$id("anx-v-ini").value} a ${fimTxt || "sem validade"}, e anexar o PDF.`,
      nota: "Se já existir igual, o robô reaproveita e não duplica. Para ver antes sem gravar, marque \"Só conferir\".", confirmar: "Gravar no VLP" }))) return;
    const b64 = await new Promise((ok, erro) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = erro; fr.readAsDataURL(ANX.arquivo); });
    const nomeArq = ANX.arquivo.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\- ]+/g, "_");
    $id("anx-incluir").disabled = true;
    const { data, error } = await SB.from("vlp_inclusoes").insert({ codigo: Number(l.p.codigo), nome: l.p.nome, matriz_id: ANX.subId || l.x.curso_id, restricao: restr, tipo_doc: tipo, emissor: emissor || null,
      inicio: ini, fim, arquivo_nome: nomeArq, arquivo_b64: b64, conferir }).select("id").single();
    $id("anx-incluir").disabled = false;
    if (error) return SMS.avisar("Não consegui pedir a inclusão: " + error.message, "erro");
    $id("anx-passo3").hidden = false;
    acompanhar(data.id, conferir);
    $id("anx-passo3").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function acompanhar(id, conferir) {
    clearInterval(POLL); const t0 = Date.now();
    const pinta = (r) => {
      const st = r ? r.status : "pendente";
      const cls = st === "ok" ? "ok" : st === "erro" ? "erro" : "atencao";
      const txt = st === "pendente" ? "Na fila: o robô pega em até 1 minuto…" : st === "rodando" ? "O robô está gravando no VLP…" : st === "ok" ? (conferir ? "Conferido (nada foi gravado)" : "Incluído no VLP") : "Não concluiu";
      $id("anx-resultado").innerHTML = `<p><span class="res-selo ${cls}">${esc(txt)}</span></p>` + (r && r.passos && r.passos.length ? `<ul class="fv-passos">${r.passos.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "")
        + (r && st === "erro" ? `<p class="aviso">${esc(r.resultado || "")}</p>` : "") + (r && st === "ok" && conferir ? '<p class="dica">Se estiver tudo certo, desmarque "Só conferir" e clique em Incluir no VLP.</p>' : "");
    };
    pinta(null);
    POLL = setInterval(async () => {
      const { data } = await SB.from("vlp_inclusoes").select("status,resultado,passos").eq("id", id).maybeSingle();
      pinta(data);
      if (data && (data.status === "ok" || data.status === "erro")) { clearInterval(POLL); if (data.status === "ok" && !conferir) { MARCAS.set(ANX.l.p.codigo + "|" + ANX.l.x.curso_id, { status: "incluido", em: new Date().toISOString() }); desenhar(); } }
      if (Date.now() - t0 > 15 * 60e3) clearInterval(POLL);
    }, 3000);
  }
  function ligarAnexar() {
    PODE_ANEXAR = SMS.podeTarefa("automacao", "ler_arquivos");
    if (!PODE_ANEXAR) return;
    carregarFornecedores().catch(() => {});
    quadroLer = SMS.QuadroTarefa($id("anx-quadro-ler"), { resumo: (t) => [["PDF", (t.resumo || {}).total ?? 1]], aoTerminar: lido, semLog: true });
    $id("corpo").addEventListener("click", (e) => { const b = e.target.closest("[data-anexar]"); if (b) abrirAnexar(+b.dataset.anexar); });
    $id("anx-fechar").addEventListener("click", fecharAnexar);
    $id("anx-arq").addEventListener("change", escolheuArquivo);
    $id("anx-ver").addEventListener("click", verArquivo);
    $id("anx-ver2").addEventListener("click", verArquivo);
    $id("anx-ler").addEventListener("click", lerOcr);
    $id("anx-incluido").addEventListener("click", async () => { if (!ANX) return; await marcarLinha(ANX.l, "incluido"); fecharAnexar(); });
    $id("anx-incluir").addEventListener("click", incluirVlp);
    for (const k of ["ini", "fim"]) $id("anx-v-" + k).addEventListener("input", (e) => e.target.classList.toggle("invalido", !!(e.target.value && !DATA_BR.test(e.target.value.trim()))));
  }

  // ================================================================== dados do SMS – Gestão: só com o login do Portal do SMS (sso-gestao.js)
  async function temSessao() { const { data } = await SB.auth.getSession(); return !!(data && data.session); }
  function semAcesso(msg) { $id("lista").hidden = true; $id("login-sms").hidden = false; $id("ls-msg").textContent = msg || "Não consegui abrir os dados do SMS."; }
  async function abrir(repetindo, depoisDoCalculo) {
    $id("login-sms").hidden = true; $id("lista").hidden = false;
    $id("corpo").innerHTML = '<tr><td colspan="6"><div class="vazio">Carregando a lista…</div></td></tr>';
    if (repetindo === true || !(await temSessao())) {
      const r = await SSO_GESTAO.entrar(SB);
      if (!r.ok) return semAcesso(r.erro);
    }
    try { await carregar(); }
    catch (e) {
      if (repetindo !== true) return abrir(true);   // a sessão pode ter vencido: pega outra com o login do Portal do SMS e tenta de novo
      $id("corpo").innerHTML = `<tr><td colspan="6"><div class="vazio">Não consegui ler os dados do SMS: ${esc(e.message || e)}.</div></td></tr>`; return;
    }
    // incluir no VLP: quem tem a permissão de enviar certificados no Portal do SMS (e acesso ao SMS)
    await SB.rpc("vlp_pode_incluir").then(({ data }) => { PODE_VLP = !!data && SMS.podeTarefa("automacao", "anexar"); }).catch(() => {});
    await carregarBuscas().catch(() => {});
    montarFiltros(); desenhar();
    if (!depoisDoCalculo && velha()) atualizar(true);   // lista velha ou com erro: calcula de novo sem travar a tela
  }
  /** Botão Atualizar (ou lista velha ao abrir): a função calcula a lista de novo no servidor e a tela recarrega. */
  async function atualizar(silencioso) {
    if (RECALC) return;
    RECALC = true; desenhar();
    const r = await recalcular();
    RECALC = false;
    if (r.erro && !silencioso) SMS.avisar("Não consegui recalcular a lista: " + r.erro + ". Fica a última lista calculada.", "erro");
    if (!silencioso) return abrir(false, true);
    try { await carregar(); } catch (e) { /* fica a lista que já está na tela */ }
    montarFiltros(); desenhar();
  }

  async function iniciar() {
    if (!(await SMS.iniciarPagina("faltando"))) return;
    ligarAnexar();
    $id("f-st").addEventListener("click", (e) => { const b = e.target.closest("[data-st]"); if (b) { F.st = b.dataset.st; desenhar(); } });
    $id("f-q").addEventListener("input", (e) => { F.q = e.target.value; desenhar(); });
    for (const [id, k] of [["f-cli", "cli"], ["f-pos", "pos"], ["f-curso", "curso"]]) $id(id).addEventListener("change", (e) => { F[k] = e.target.value; desenhar(); });
    $id("bt-limpar").addEventListener("click", () => { F.q = F.cli = F.pos = F.curso = ""; montarFiltros(); desenhar(); });
    $id("corpo").addEventListener("change", (e) => { const s = e.target.closest(".fv-sel"); if (s) marcar(+s.dataset.i, s.value); });
    PODE_PROCURAR = SMS.podeTarefa("automacao", "procurar_sp");
    quadroSp = SMS.QuadroTarefa($id("sp-quadro"), { aoTerminar: terminouBusca,
      resumo: (t) => { const r = t.resumo || {}; return [["Procurados", r.total ?? "…"], ["Achados", r.achados ?? 0], ["Sem pasta", r.sem_pasta ?? 0], ["Sem arquivo", r.sem_arquivo ?? 0]]; } });
    $id("bt-procurar").addEventListener("click", () => procurar(alvoBusca()));
    $id("corpo").addEventListener("click", (e) => { const b = e.target.closest("[data-procurar]"); if (b) procurar([VIS[+b.dataset.procurar]]); });
    $id("bt-csv").addEventListener("click", baixarCsv);
    $id("bt-atualizar").addEventListener("click", () => atualizar(false));
    $id("ls-tentar").addEventListener("click", () => abrir(true));
    abrir();
  }
  iniciar();
})();
