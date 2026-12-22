/*
 * Portal do SMS – Usuários e acessos (usuarios.html), no mesmo modelo do Logística de Pessoal:
 * criar pelo e-mail com senha provisória, ligar e desligar cada acesso nos botões do cartão,
 * resetar senha, desativar e excluir. Quem grava é a Edge Function "admin-usuarios"; o banco confere tudo.
 * Tudo que vem do banco é mostrado com textContent (nunca como HTML).
 */
(function () {
  "use strict";
  const { sb, el, $, avisar } = SMS;

  let usuarios = [];   // usuarios_lista(): { id, email, nome, admin, ativo, troca_senha, criado_em, ultimo_acesso, perm: [] }
  let catalogo = [];   // permissoes_catalogo: { chave, grupo, nome, ordem, depende }
  let busca = "";

  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const quando = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
  const quem = (u) => u.nome || u.email;

  async function carregar() {
    const [cat, lista] = await Promise.all([
      sb.from("permissoes_catalogo").select("chave, grupo, nome, ordem, depende").order("ordem"),
      sb.rpc("usuarios_lista"),
    ]);
    const erro = cat.error || lista.error;
    if (erro) { avisar("Não consegui carregar os usuários: " + erro.message, "erro"); return; }
    catalogo = cat.data || [];
    usuarios = (lista.data || []).map((u) => ({ ...u, perm: u.perm || [] }));
    desenhar();
  }

  // grupos de permissão na ordem do catálogo: [["Painel", [...]], ["Central do robô", [...]], ...]
  function grupos() {
    const m = new Map();
    for (const c of catalogo) {
      if (!m.has(c.grupo)) m.set(c.grupo, []);
      m.get(c.grupo).push(c);
    }
    return [...m.entries()];
  }

  // quem está logado pode mexer neste usuário? (a função e o banco conferem de novo)
  function podeMexer(u) {
    const eu = SMS.eu();
    if (SMS.ehAdmin()) return true;
    return !u.admin && u.id !== eu.id;
  }

  function bt(texto, fn, perigo) {
    return el("button", { type: "button", class: "bt pequeno" + (perigo ? " linha" : ""), text: texto, onclick: fn });
  }

  function chip(u, c) {
    const on = u.admin || u.perm.includes(c.chave);
    const travado = u.admin || !u.ativo || !podeMexer(u) || (!SMS.ehAdmin() && c.chave === "admin.usuarios");
    return el("button", {
      type: "button", class: "pchip" + (on ? " on" : "") + (u.admin ? " fixo" : ""), "aria-pressed": String(on),
      disabled: travado, text: c.nome, onclick: () => alternar(u, c),
    });
  }

  // editar nome e e-mail (o e-mail é o login da pessoa) – 21/12/2026
  function editar(u) {
    const iNome = el("input", { type: "text", value: u.nome || "", autocomplete: "off", "aria-label": "Nome completo" });
    const iEmail = el("input", { type: "email", value: u.email || "", autocomplete: "off", spellcheck: "false", "aria-label": "E-mail" });
    const msg = el("p", { class: "dica ued-msg", "aria-live": "polite", text: "O e-mail é o login: a pessoa passa a entrar com o e-mail novo e a mesma senha." });
    const fechar = () => { fundo.remove(); document.removeEventListener("keydown", tecla); };
    const tecla = (e) => { if (e.key === "Escape") fechar(); };
    const salvar = el("button", { type: "button", class: "bt primario", text: "Salvar", onclick: async () => {
      const nome = iNome.value.trim(), email = iEmail.value.trim().toLowerCase();
      if (!nome) { msg.textContent = "Informe o nome completo."; iNome.focus(); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg.textContent = "Informe um e-mail válido."; iEmail.focus(); return; }
      const corpo = { acao: "atualizar", id: u.id };
      if (nome !== (u.nome || "")) corpo.nome = nome;
      if (email !== String(u.email || "").toLowerCase()) corpo.email = email;
      if (!corpo.nome && !corpo.email) { fechar(); return; }
      salvar.disabled = true;
      try {
        await SMS.chamarAdmin(corpo);
        fechar(); avisar(`${nome}: cadastro atualizado.`, "ok"); carregar();
      } catch (e) { msg.textContent = e.message; salvar.disabled = false; }
    } });
    const fundo = el("div", { class: "ued-fundo", onclick: (e) => { if (e.target === fundo) fechar(); } },
      el("div", { class: "ued-caixa", role: "dialog", "aria-modal": "true", "aria-label": "Editar usuário" },
        el("h2", { text: "Editar usuário" }),
        el("label", { class: "ued-campo" }, el("span", { text: "Nome completo" }), iNome),
        el("label", { class: "ued-campo" }, el("span", { text: "E-mail (login)" }), iEmail),
        msg,
        el("div", { class: "botoes ued-botoes" }, el("button", { type: "button", class: "bt linha", text: "Cancelar", onclick: fechar }), salvar)));
    document.body.appendChild(fundo); document.addEventListener("keydown", tecla); iNome.focus();
  }
  function cartao(u) {
    const eu = SMS.eu();
    const souEu = u.id === eu.id;
    const [classe, rotulo] = !u.ativo ? ["off", "desativado"] : u.admin ? ["adm", "administrador"]
      : u.troca_senha ? ["espera", "aguardando 1º acesso"] : ["ok", "ativo"];
    const meta = [
      u.ultimo_acesso ? `Último acesso: ${quando(u.ultimo_acesso)}` : "Ainda não entrou",
      `Acesso: ${SMS.nomePerfil(u)}`,
      souEu ? "Você" : null,
    ].filter(Boolean).join(" · ");
    const acoes = [];
    if (podeMexer(u)) acoes.push(bt("Editar", () => editar(u)));
    if (podeMexer(u) && !souEu) {
      acoes.push(bt("Resetar senha", () => resetar(u)), bt(u.ativo ? "Desativar" : "Reativar", () => ativar(u)), bt("Excluir", () => excluir(u), true));
    }
    const linhas = [];
    // atalhos de perfil (os perfis de antes: TST e Treinamentos)
    if (!u.admin && u.ativo && podeMexer(u)) {
      linhas.push(el("div", { class: "ug perfis" }, el("span", { text: "Perfil rápido" }),
        el("div", { class: "ugc" },
          ...Object.entries(SMS.PERFIS).map(([k, p]) => el("button", { type: "button", class: "pchip perfil", text: p.nome, onclick: () => aplicarPerfil(u, k) })),
          el("button", { type: "button", class: "pchip perfil", text: "Sem acesso", onclick: () => aplicarPerfil(u, "nenhum") }))));
    }
    // administrador = acesso total (só outro administrador muda; ninguém tira o próprio)
    if (SMS.ehAdmin()) {
      linhas.push(el("div", { class: "ug" }, el("span", { text: "Administrador" }),
        el("div", { class: "ugc" }, el("button", {
          type: "button", class: "pchip" + (u.admin ? " on" : ""), "aria-pressed": String(!!u.admin), disabled: souEu || !u.ativo,
          text: u.admin ? "Acesso total" : "Dar acesso total", onclick: () => alternarAdmin(u),
        }))));
    }
    for (const [g, itens] of grupos()) {
      linhas.push(el("div", { class: "ug" }, el("span", { text: g }), el("div", { class: "ugc" }, ...itens.map((c) => chip(u, c)))));
    }
    return el("article", { class: "ucard" + (u.ativo ? "" : " inativo") + (souEu ? " eu" : ""), "aria-label": quem(u) },
      el("div", { class: "uh" },
        el("div", {}, el("b", { text: u.nome || "(sem nome)" }), el("div", { class: "ue", text: u.email }), el("div", { class: "ua", text: meta })),
        el("div", { class: "uacts" }, el("span", { class: "utag " + classe, text: rotulo }), ...acoes)),
      ...linhas);
  }

  function desenhar() {
    const q = norm(busca.trim());
    const lista = q ? usuarios.filter((u) => norm(u.nome).includes(q) || norm(u.email).includes(q)) : usuarios;
    $("#u-lista").replaceChildren(...(lista.length ? lista.map(cartao) : [el("p", { class: "dica", text: q ? "Ninguém com esse nome ou e-mail." : "Nenhum usuário ainda." })]));
    const ativos = usuarios.filter((u) => u.ativo).length;
    $("#u-conta").textContent = `${usuarios.length} ${usuarios.length === 1 ? "usuário" : "usuários"}, ${ativos} ${ativos === 1 ? "ativo" : "ativos"}` +
      (q ? ` · mostrando ${lista.length}` : "");
  }

  // ------------------------------------------------------------------ ações
  async function alternar(u, c) {
    const antes = [...u.perm];
    const set = new Set(u.perm);
    if (set.has(c.chave)) {
      set.delete(c.chave);
      catalogo.filter((x) => x.depende === c.chave).forEach((x) => set.delete(x.chave));   // sem "Ver", sai o resto da tela
    } else {
      set.add(c.chave);
      if (c.depende) set.add(c.depende);                                                  // pedir tarefas inclui ver a tela
    }
    u.perm = [...set];
    desenhar();
    try { await SMS.chamarAdmin({ acao: "atualizar", id: u.id, permissoes: u.perm }); }
    catch (e) { u.perm = antes; desenhar(); avisar(e.message, "erro"); }
  }

  async function aplicarPerfil(u, chave) {
    const perfil = chave === "nenhum" ? { nome: "Sem acesso", perms: [] } : SMS.PERFIS[chave];
    if (!(await SMS.confirmar({
      titulo: `Aplicar "${perfil.nome}"?`,
      texto: `Os acessos de ${quem(u)} passam a ser os do perfil ${perfil.nome}. Depois dá para ajustar um por um.`,
      confirmar: "Aplicar",
    }))) return;
    try {
      await SMS.chamarAdmin({ acao: "atualizar", id: u.id, permissoes: perfil.perms });
      avisar(`Acessos de ${quem(u)}: ${perfil.nome}.`, "ok");
      await carregar();
    } catch (e) { avisar(e.message, "erro"); }
  }

  async function alternarAdmin(u) {
    const virar = !u.admin;
    if (!(await SMS.confirmar({
      titulo: virar ? "Dar acesso total?" : "Tirar o acesso total?",
      texto: virar ? `${quem(u)} vira administrador: vê e faz tudo no portal, inclusive criar usuários e mudar acessos.`
        : `${quem(u)} deixa de ser administrador e fica só com os acessos marcados no cartão.`,
      confirmar: virar ? "Dar acesso total" : "Tirar acesso total", perigo: !virar,
    }))) return;
    try {
      await SMS.chamarAdmin({ acao: "atualizar", id: u.id, admin: virar });
      avisar(virar ? `${quem(u)} agora é administrador.` : `${quem(u)} não é mais administrador.`, "ok");
      await carregar();
    } catch (e) { avisar(e.message, "erro"); }
  }

  async function resetar(u) {
    if (!(await SMS.confirmar({
      titulo: "Resetar a senha?",
      texto: `${quem(u)} recebe uma senha provisória nova e cria a senha dela no próximo acesso. A senha atual deixa de funcionar.`,
      confirmar: "Resetar senha",
    }))) return;
    try {
      const r = await SMS.chamarAdmin({ acao: "resetar_senha", id: u.id });
      await carregar();
      mostrarSenha(u, r.senha, "Senha resetada");
    } catch (e) { avisar(e.message, "erro"); }
  }

  async function ativar(u) {
    if (u.ativo && !(await SMS.confirmar({
      titulo: "Desativar o acesso?",
      texto: `${quem(u)} deixa de entrar no portal na hora. Os acessos ficam guardados para quando reativar.`,
      confirmar: "Desativar", perigo: true,
    }))) return;
    try {
      await SMS.chamarAdmin({ acao: "atualizar", id: u.id, ativo: !u.ativo });
      avisar(u.ativo ? "Acesso desativado." : "Acesso reativado.", "ok");
      await carregar();
    } catch (e) { avisar(e.message, "erro"); }
  }

  async function excluir(u) {
    if (!(await SMS.confirmar({
      titulo: "Excluir o usuário?",
      texto: `${quem(u)} perde o acesso ao portal e a conta é apagada. Isso não pode ser desfeito; para só bloquear por um tempo, use Desativar.`,
      confirmar: "Excluir", perigo: true,
    }))) return;
    try {
      await SMS.chamarAdmin({ acao: "excluir", id: u.id });
      avisar("Usuário excluído.", "ok");
      await carregar();
    } catch (e) { avisar(e.message, "erro"); }
  }

  /** Mostra a senha provisória uma vez só, com o botão de copiar. */
  function mostrarSenha(u, senha, titulo) {
    const codigo = el("code", { text: senha });
    const btCopiar = el("button", { type: "button", class: "bt-p", text: "Copiar" });
    btCopiar.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(senha); btCopiar.textContent = "Copiada"; }
      catch (e) { getSelection().selectAllChildren(codigo); btCopiar.textContent = "Selecionada: use Ctrl+C"; }
    });
    const btFechar = el("button", { type: "submit", class: "bt-p pri", text: "Fechar" });
    const dlg = el("dialog", { class: "senha-dialogo", "aria-labelledby": "prov-titulo", "aria-modal": "true" },
      el("form", { method: "dialog" },
        el("h2", { id: "prov-titulo", text: titulo }),
        el("p", { text: `Passe esta senha provisória para ${quem(u)} (${u.email}). No 1º acesso a pessoa cria a senha dela. Esta senha não aparece de novo.` }),
        el("div", { class: "provisoria" }, codigo, btCopiar),
        el("p", { text: "Endereço do portal: " + location.origin }),
        el("div", { class: "acoes" }, btFechar)));
    document.body.append(dlg);
    dlg.addEventListener("close", () => dlg.remove());
    dlg.showModal();
    btCopiar.focus();
  }

  // ------------------------------------------------------------------ criar usuário
  $("#f-novo").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#n-email").value.trim().toLowerCase();
    const nome = $("#n-nome").value.trim();
    const perfil = $("#n-perfil").value;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { avisar("Informe um e-mail válido.", "erro"); $("#n-email").focus(); return; }
    if (!nome) { avisar("Informe o nome completo.", "erro"); $("#n-nome").focus(); return; }
    const admin = perfil === "admin";
    const permissoes = admin || perfil === "nenhum" ? [] : SMS.PERFIS[perfil].perms;
    const bt = $("#n-criar");
    bt.disabled = true;
    try {
      const r = await SMS.chamarAdmin({ acao: "criar", email, nome, admin, permissoes });
      $("#n-email").value = "";
      $("#n-nome").value = "";
      await carregar();
      mostrarSenha({ nome, email }, r.senha, "Usuário criado");
    } catch (err) {
      avisar(err.message, "erro");
    } finally {
      bt.disabled = false;
    }
  });

  async function iniciar() {
    const s = await SMS.iniciarPagina("usuarios");
    if (!s) return;
    if (!SMS.ehAdmin()) { const op = $('#n-perfil option[value="admin"]'); if (op) op.remove(); }
    let timer = null;
    $("#u-busca").addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => { busca = $("#u-busca").value; desenhar(); }, 200);
    });
    await carregar();
  }

  iniciar();
})();
