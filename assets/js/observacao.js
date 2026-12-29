/* SMS Web – o escritório do robô, visto de cima, ao vivo: o quadro "Agora" do Acompanhamento.
 * Quem liga é o acompanhamento.js: SMS.escritorio.iniciar({ resumo }).
 *
 * O robô trabalha em quatro filas ao mesmo tempo (robo_sms.py: REEF/Kemis, Automação, Portal: Vencidos e Faltando,
 * Portal: rotinas rápidas).
 * Cada fila é uma pessoa do escritório, cada uma com a sua cara, e o lugar onde ela está diz o que a fila faz:
 *   - na MESA, digitando  -> tem tarefa rodando (o balão mostra o passo, traduzido pelo comum.js);
 *   - PASSEANDO           -> livre: circula entre a copa e o sofá, trocando de lugar de tempos em tempos;
 *   - no SOFÁ, dormindo   -> o robô está desligado.
 * Erro e pendência da última tarefa não aparecem no mapa: ficam só no card da lista ao lado.
 * Quando a situação muda, a pessoa ANDA até o lugar novo pelos corredores e portas (um grafo de pontos, NOS/LIGA).
 * Na recepção, cada envelope no balcão é uma tarefa na fila de espera (tarefas.status = 'pendente'). O robozinho leva um
 * por vez ao escaninho da cor da fila; o que está na mão dele também conta. Entre um envelope e outro leva folhas da
 * bandeja para as outras cores: as folhas são só enfeite, não são tarefas. Sem espera, ele fica parado.
 * Clicar numa pessoa abre o andamento da fila dela; sem escolha, o andamento segue sozinho a tarefa que estiver rodando.
 *
 * O desenho: duas camadas <svg> do mesmo tamanho (fundo e frente) com as pessoas entre elas, para a mesa
 * ficar na frente das pernas de quem está sentado. Por cima, a camada dos balões e nomes, em HTML.
 */
(function () {
  "use strict";
  const { sb, el, $ } = SMS;
  const SVG = "http://www.w3.org/2000/svg";
  const W = 410, H = 282;          // tamanho do desenho (unidades = pixels da arte)
  const OX = 4, OY = -6;           // onde começa o prédio dentro do desenho (o resto é o jardim)
  const VELOCIDADE = 55;           // unidades por segundo quando alguém anda
  const SEM_MOVIMENTO = window.matchMedia("(prefers-reduced-motion: reduce)");

  // as mesmas filas do robô (robo_sms.py → Robo.FILAS e fila_da_tarefa)
  const ACOES_PENDENCIAS = new Set(["vencidos", "faltando"]);
  const ACOES_PORTAL = new Set(["a_vencer", "declaracoes", "sem_emissor", "sem_restricao", "peat_validade", "aviso_peat", "pasta_certificados"]);
  const filaDaTarefa = (t) => (t.sistema === "reef" ? "reef" : ACOES_PENDENCIAS.has(t.acao) ? "pendencias"
    : ACOES_PORTAL.has(t.acao) ? "portal" : "automacao");

  const BANCADAS = [
    { fila: "reef", nome: "REEF / Kemis", tag: "REEF", mesa: "mesa_reef", sofa: "sofa_0",
      faz: "Busca no VLP, formulário e e-mail da REEF, normativas do Kemis e o prazo de 3 dias das solicitações." },
    { fila: "automacao", nome: "Automação", tag: "Automação", mesa: "mesa_auto", sofa: "sofa_1",
      faz: "Kemis, Asurre e SharePoint para o VLP (CBSP, CPSO, CA-EBS, T-HUET) e os certificados lidos por OCR." },
    { fila: "pendencias", nome: "Portal: Vencidos e Faltando", tag: "Vencidos", mesa: "mesa_pend", sofa: "sofa_2",
      faz: "Busca de certificado válido (OneDrive, Drake, Asurre, Kemis) para os vencidos e os faltando no cadastro." },
    { fila: "portal", nome: "Portal: rotinas rápidas", tag: "Portal", mesa: "mesa_portal", sofa: "sofa_3",
      faz: "A vencer 30/90 dias, declarações, documentos sem emissor e sem restrição, PEAT e pasta de certificados." },
  ];

  // nome curto da tarefa, para caber no balão e na lista (o nome inteiro fica nas Tarefas de hoje)
  const CURTO = {
    "reef/buscar": "Busca da REEF no VLP", "reef/regerar": "Ajuste do formulário", "reef/enviar": "E-mail da REEF e lançamento",
    "reef/lancar": "Lançamento no VLP", "reef/kemis": "Normativas do Kemis", "reef/cobrar": "Prazo e mensagem no app",
    "automacao/ler_arquivos": "Leitura de PDFs (OCR)", "automacao/anexar": "Certificados para o VLP",
    "automacao/procurar_sp": "Busca no SharePoint", "automacao/executar": "Externos para o VLP",
    "automacao/ativos": "Ativos sem CBSP/T-HUET", "automacao/vencidos": "Vencidos do portal",
    "automacao/a_vencer": "A vencer 30/90 dias", "automacao/declaracoes": "Declarações para definitivo",
    "automacao/sem_restricao": "Documentos sem restrição", "automacao/faltando": "Faltando no cadastro",
    "automacao/sem_emissor": "Documentos sem emissor",
    "automacao/peat_validade": "Validade do PEAT", "automacao/aviso_peat": "Aviso do PEAT", "automacao/pasta_certificados": "Pasta de certificados",
  };
  const curto = (t) => CURTO[`${t.sistema}/${t.acao}`] || SMS.nomeAcao(t);

  // ---------------------------------------------------------------- as pessoas, em pixel (cabeça e tronco, de frente)
  // Um caractere por quadradinho; "." é vazio. H cabelo, S pele, s sombra da pele, E olho, T roupa, t sombra da roupa,
  // W gola, G óculos, A fone ou boné, L/R mãos. As pernas são peças à parte (pernas()), para poderem andar.
  const PESSOAS = {
    reef: [                       // cabelo comprido e óculos
      "....HHHHHH....",
      "...HHHHHHHH...",
      "..HHHHHHHHHH..",
      "..HHSSSSSSHH..",
      "..HGEGSSGEGH..",
      "..HSSSSSSSSH..",
      "..HSSSssSSSH..",
      "..HHSSSSSSHH..",
      "..HHHsSSsHHH..",
      "..HTTTWWTTTH..",
      ".tTTTTWWTTTTt.",
      ".tTTTTTTTTTTt.",
      ".tTTTTTTTTTTt.",
      ".LTTTTTTTTTTR.",
    ],
    automacao: [                  // ruivo, de fone e moletom
      "...AAAAAAAA...",
      "..AHHHHHHHHA..",
      "..AHHHHHHHHA..",
      ".AAHSSSSSSHAA.",
      ".AASESSSSESAA.",
      "..ASSSSSSSSA..",
      "...SSSssSSS...",
      "....SSSSSS....",
      ".....ssss.....",
      "..TTTTTTTTTT..",
      ".TTTTtWWtTTTT.",
      ".TTTTTTTTTTTT.",
      ".TTTTttttTTTT.",
      ".LTTTTTTTTTTR.",
    ],
    pendencias: [                 // cabelo black power
      "...HHHHHHHH...",
      "..HHHHHHHHHH..",
      ".HHHHHHHHHHHH.",
      ".HHHHHHHHHHHH.",
      ".HHSSSSSSSSHH.",
      ".HHSESSSSESHH.",
      "..HSSSSSSSSH..",
      "...SSSssSSS...",
      "....SSSSSS....",
      "..TTTTTTTTTT..",
      ".TTTTWWWWTTTT.",
      ".TTTTTWWTTTTT.",
      ".TTTTTTTTTTTT.",
      ".LTTTTTTTTTTR.",
    ],
    portal: [                     // de boné e barba
      "..............",
      "...AAAAAAAA...",
      "..AAAAAAAAAA..",
      "..AAAAAAAAAAAA",
      "..HSSSSSSSSH..",
      "..HSESSSSESH..",
      "...SSSssSSS...",
      "...HSSSSSSH...",
      "....HHHHHH....",
      "..TTTTWWTTTT..",
      ".TTTTTWWTTTTT.",
      ".TTTTTTTTTTTT.",
      ".TTTTTTTTTTTT.",
      ".LTTTTTTTTTTR.",
    ],
  };

  // a cabeça de perfil, olhando para a direita (para a esquerda, o CSS espelha)
  const PERFIL = {
    reef: [
      "....HHHHHH....",
      "...HHHHHHHH...",
      "..HHHHHHHHHH..",
      "..HHHHHSSSS...",
      "..HHHHHSGEG...",
      "..HHHHHSSSSS..",
      "..HHHHHSSss...",
      "..HHHHHSSSS...",
      "..HHHHssS.....",
      "..HHHTTTT.....",
      "...HTTTTTT....",
    ],
    automacao: [
      "....AAAAA.....",
      "...HHAAHHHH...",
      "..HHHHAAHHHH..",
      "..HHHHAAHSS...",
      "..HHHAAAASE...",
      "..HHHAAAASSS..",
      "...HHAAAASs...",
      "....SSSSSSS...",
      "......sss.....",
      "....TTTTTT....",
      "...TTTTTTT....",
    ],
    pendencias: [
      "...HHHHHHHH...",
      "..HHHHHHHHHH..",
      ".HHHHHHHHHHHH.",
      ".HHHHHHHHHHHH.",
      ".HHHHHHHSSSS..",
      ".HHHHHHHSSES..",
      "..HHHHHHSSSSS.",
      "...HHSSSSSs...",
      "......SSS.....",
      "....TTTTTT....",
      "....TTTTTT....",
    ],
    portal: [
      "..............",
      "...AAAAAAAA...",
      "..AAAAAAAAAA..",
      "..AAAAAAAAAAAA",
      "..HHHHSSSSS...",
      "..HHHSSSSES...",
      "...HHSSSSSSS..",
      "....SSHHHHH...",
      "......HHHH....",
      "....TTTTTT....",
      "....TTTTTT....",
    ],
  };
  const TRONCO_PERFIL = ["....TTTTTT....", "....TTTTTT....", "....TTTTTT...."];
  /** De costas: o mesmo desenho da frente, com o cabelo no lugar do rosto e sem a gola. */
  function deCostas(fila) {
    return PESSOAS[fila].map((linha, y) => {
      if (y > 8) return linha.replace(fila === "automacao" ? /[Wt]/g : /W/g, "T");   // o bolso do moletom é só na frente
      if (fila === "portal" && y === 3) return "..AAAAAAAAAA..";       // a aba do boné fica do outro lado
      if (fila === "portal" && y > 6) return linha.replace(/[HS]/g, "s"); // a barba também: aparece a nuca
      if (fila !== "reef" && y > 6) return linha.replace(/S/g, "s");
      return linha.replace(/[SsEG]/g, "H");
    });
  }

  // ---------------------------------------------------------------- por onde as pessoas andam
  // Pontos (canto de cima à esquerda do boneco, em unidades do prédio) e as ligações entre eles.
  const NOS = {
    mesa_reef: [41, 104], c_reef: [41, 60], mesa_auto: [91, 104], c_auto: [91, 60], mesa_pend: [141, 104], c_pend: [141, 60],
    mesa_portal: [191, 104], c_portal: [191, 66],
    op_leste: [206, 60], copa_oeste: [240, 60], cafe: [240, 38], copa_lado: [268, 82], copa_1: [295, 82], copa_2: [331, 82],
    copa_sul: [358, 120], desc_entrada: [358, 162],
    sofa_0: [252, 176], sofa_1: [276, 176], sofa_2: [300, 176], sofa_3: [324, 176],
  };
  // quem está livre circula entre estes lugares (os mesmos de sempre), e a lista diz onde está
  const LAZER = {
    cafe: "tomando café", copa_1: "na copa", copa_2: "na copa",
    sofa_0: "descansando no sofá", sofa_1: "descansando no sofá", sofa_2: "descansando no sofá", sofa_3: "descansando no sofá",
  };
  const LIGA = [
    ["mesa_reef", "c_reef"], ["mesa_auto", "c_auto"], ["mesa_pend", "c_pend"], ["mesa_portal", "c_portal"],
    ["c_reef", "c_auto"], ["c_auto", "c_pend"], ["c_pend", "c_portal"], ["c_portal", "op_leste"], ["op_leste", "copa_oeste"],
    ["copa_oeste", "cafe"], ["copa_oeste", "copa_lado"], ["copa_lado", "copa_1"], ["copa_1", "copa_2"],
    ["copa_2", "copa_sul"], ["copa_sul", "desc_entrada"], ["desc_entrada", "sofa_3"], ["sofa_3", "sofa_2"], ["sofa_2", "sofa_1"],
    ["sofa_1", "sofa_0"],
  ];
  const VIZINHOS = {};
  for (const [a, b] of LIGA) { (VIZINHOS[a] = VIZINHOS[a] || []).push(b); (VIZINHOS[b] = VIZINHOS[b] || []).push(a); }
  /** Caminho mais curto (em trechos) de um ponto a outro, os dois incluídos. */
  function caminho(de, para) {
    const antes = { [de]: null }, fila = [de];
    while (fila.length) {
      const n = fila.shift();
      if (n === para) break;
      for (const v of VIZINHOS[n] || []) if (!(v in antes)) { antes[v] = n; fila.push(v); }
    }
    if (!(para in antes)) return [de, para];
    const r = [];
    for (let n = para; n !== null; n = antes[n]) r.unshift(n);
    return r;
  }

  // ---------------------------------------------------------------- peças de desenho
  function no(tag, attrs, ...filhos) {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    e.append(...filhos);
    return e;
  }
  const q = (x, y, w, h, c) => no("rect", { x, y, width: w, height: h, class: c });
  const qs = (lista) => lista.map(([x, y, w, h, c]) => q(x, y, w, h, "c-" + c));
  const chao = (x, y, w, h, id) => no("rect", { x, y, width: w, height: h, fill: `url(#obs-p-${id})` });
  const padrao = (id, w, h, rects) => no("pattern", { id: "obs-p-" + id, width: w, height: h, patternUnits: "userSpaceOnUse" }, ...qs(rects));
  const camada = (classe, ...filhos) => no("svg", { class: "obs-camada " + classe, viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none",
    "shape-rendering": "crispEdges", "aria-hidden": "true", focusable: "false" }, ...filhos);

  const janela = (x) => [[x, 24, 26, 8, "moldura"], [x + 1, 25, 11, 6, "vidro"], [x + 14, 25, 11, 6, "vidro"],
    [x + 2, 26, 3, 2, "vidro-brilho"], [x + 15, 26, 3, 2, "vidro-brilho"]];
  const losango = (pontos, c) => no("polygon", { points: pontos, class: "c-" + c });
  const planta = (x, y) => [[x + 3, y + 10, 6, 6, "vaso"], [x + 3, y + 10, 6, 1, "vaso-2"], [x, y + 1, 12, 9, "planta"],
    [x + 4, y - 2, 4, 3, "planta"], [x + 2, y + 2, 4, 3, "planta-clara"], [x + 7, y + 5, 4, 3, "planta-2"]];
  // árvore: o que fica parado (sombra e tronco) e a copa, que balança; duas espécies, alternadas
  const arvoreBase = (x, y) => [[x + 1, y + 18, 14, 3, "sombra"], [x + 6, y + 12, 4, 7, "tronco"], [x + 9, y + 12, 1, 7, "tronco-2"]];
  const copaRedonda = (x, y) => [[x, y + 3, 16, 9, "arvore"], [x + 2, y + 1, 12, 13, "arvore"], [x + 4, y, 8, 1, "arvore"],
    [x + 9, y + 8, 6, 3, "arvore-2"], [x + 5, y + 11, 8, 2, "arvore-2"], [x + 3, y + 3, 5, 3, "arvore-clara"], [x + 9, y + 3, 2, 1, "arvore-clara"]];
  const copaPinheiro = (x, y) => [[x + 6, y - 2, 4, 3, "pinho"], [x + 4, y + 1, 8, 4, "pinho"], [x + 3, y + 5, 10, 4, "pinho"], [x + 1, y + 9, 14, 5, "pinho"],
    [x + 9, y + 2, 3, 3, "pinho-2"], [x + 9, y + 6, 4, 3, "pinho-2"], [x + 9, y + 10, 6, 4, "pinho-2"], [x + 5, y + 2, 2, 2, "pinho-claro"], [x + 3, y + 10, 3, 2, "pinho-claro"]];
  const arbusto = (x, y) => [[x, y + 7, 14, 2, "sombra"], [x, y + 2, 14, 6, "arvore"], [x + 2, y, 10, 2, "arvore"], [x + 2, y + 2, 4, 2, "arvore-clara"], [x + 8, y + 5, 5, 2, "arvore-2"]];
  const flor = (x, y, c) => [[x + 1, y + 2, 1, 3, "arvore-2"], [x, y, 3, 1, c], [x + 1, y - 1, 1, 3, c], [x + 1, y, 1, 1, "miolo"]];
  // a bandeira da Fratelli (como no logo): mastro, xadrez de duas colunas e 9 listras; cada fatia desce 1 para ondular
  const bandeira = (x, y) => {
    const r = [[x, y, 1, 12, "bandeira"]];
    for (const [dx, larg, dy, ate] of [[1, 1, 1, 9], [2, 1, 1, 9], [3, 5, 1, 9], [8, 5, 2, 9], [13, 3, 1, 9], [16, 1, 1, 3], [16, 1, 6, 3]]) {
      for (let i = 0; i < ate; i++) {
        const listra = dx === 16 ? i + dy - 1 : i;
        r.push([x + dx, y + dy + i, larg, 1, (listra + (dx === 2 ? 1 : 0)) % 2 ? "branco" : "bandeira"]);
      }
    }
    return r;
  };
  const letreiro = (x, y) => [[0, "S"], [5, "M"], [12, "S"]].flatMap(([dx, letra]) => (letra === "S"
    ? [[0, 0, 3, 1], [0, 1, 1, 1], [0, 2, 3, 1], [2, 3, 1, 1], [0, 4, 3, 1]]
    : [[0, 0, 1, 5], [1, 1, 1, 1], [2, 2, 1, 1], [3, 1, 1, 1], [4, 0, 1, 5]]).map(([a, b, l, h]) => [x + dx + a, y + b, l, h, "branco"]));
  // quadros: moldura, céu, mar e um navio de perfil (proa à direita), num espaço de 28×8
  const quadro = (x, ceu, navio) => [[x, 157, 30, 10, "moldura-escura"], [x + 1, 158, 28, 8, ceu], [x + 1, 164, 28, 2, "mar"],
    ...navio.map(([dx, dy, l, h, c]) => [x + 1 + dx, 158 + dy, l, h, c]),
    [x + 2, 165, 4, 1, "mar-claro"], [x + 12, 165, 5, 1, "mar-claro"], [x + 23, 165, 3, 1, "mar-claro"]];
  const CONTEINEIRO = [[17, 0, 5, 1, "branco"], [3, 4, 22, 1, "casco"], [22, 3, 4, 1, "casco"], [4, 5, 20, 1, "bandeira"],
    [4, 1, 4, 3, "branco"], [4, 2, 4, 1, "vidro-escuro"], [5, 0, 2, 1, "bandeira"],
    [9, 2, 3, 1, "livro-1"], [12, 2, 3, 1, "livro-3"], [15, 2, 3, 1, "livro-2"], [9, 3, 3, 1, "livro-2"], [12, 3, 3, 1, "livro-1"], [15, 3, 3, 1, "arte-3"], [18, 3, 3, 1, "livro-3"], [9, 1, 3, 1, "arte-3"]];
  const PETROLEIRO = [[19, 1, 3, 3, "lampada"], [2, 4, 23, 1, "casco"], [23, 3, 3, 1, "casco"], [3, 5, 21, 1, "bandeira"],
    [3, 1, 4, 3, "branco"], [3, 2, 4, 1, "vidro-escuro"], [4, 0, 1, 1, "casco"], [8, 3, 14, 1, "metal"], [14, 1, 1, 3, "metal"], [13, 2, 3, 1, "metal"]];
  const APOIO = [[3, 1, 5, 1, "branco"], [4, 4, 20, 1, "laranja"], [17, 3, 8, 1, "laranja"], [5, 5, 18, 1, "casco"],
    [17, 1, 5, 2, "branco"], [18, 1, 5, 1, "vidro-escuro"], [17, 3, 5, 1, "branco"], [19, 0, 1, 1, "casco"], [15, 2, 1, 2, "casco"],
    [6, 3, 3, 1, "livro-2"], [10, 3, 3, 1, "arte-3"]];
  const cadeira = (dx) => [[dx + 17, 98, 16, 14, "cadeira"], [dx + 18, 99, 14, 2, "cadeira-2"]];
  // mesa de trabalho: tampo, monitor (de costas, com a beirada da tela acesa), teclado, caneca na cor da fila e gavetas
  const mesa = (dx) => [[dx, 118, 50, 15, "madeira-mesa"], [dx, 118, 50, 1, "madeira-clara"], [dx, 133, 50, 5, "madeira-mesa-2"], [dx + 49, 118, 1, 20, "madeira-mesa-2"],
    [dx + 3, 134, 13, 3, "madeira-mesa"], [dx + 8, 135, 3, 1, "madeira-clara"], [dx + 34, 134, 13, 3, "madeira-mesa"], [dx + 39, 135, 3, 1, "madeira-clara"],
    [dx + 20, 134, 10, 3, "fila"],
    [dx + 5, 121, 11, 2, "sombra"], [dx + 4, 104, 13, 14, "monitor"], [dx + 5, 105, 11, 1, "monitor-2"], [dx + 8, 109, 4, 4, "monitor-2"], [dx + 9, 118, 3, 3, "monitor"], [dx + 6, 120, 9, 2, "monitor"],
    [dx + 16, 105, 1, 11, "tela"], [dx + 13, 115, 2, 1, "led"], [dx + 19, 120, 13, 4, "teclado-2"], [dx + 19, 120, 13, 3, "teclado"], [dx + 20, 121, 11, 1, "teclado-2"],
    [dx + 34, 126, 3, 1, "sombra"], [dx + 33, 122, 4, 4, "caneca"], [dx + 37, 123, 1, 2, "caneca"], [dx + 34, 122, 2, 1, "cafe"]];
  // o canto pessoal de cada mesa
  const ENFEITE = {
    reef: (x) => [[x + 1, 130, 9, 1, "sombra"], [x, 127, 10, 2, "livro-1"], [x + 1, 129, 8, 1, "livro-1"], [x + 4, 120, 1, 7, "tronco"], [x + 5, 121, 4, 5, "branco"], [x + 2, 123, 2, 3, "branco"]],
    automacao: (x) => [[x + 1, 129, 4, 1, "sombra"], [x + 1, 121, 4, 8, "metal"], [x + 1, 123, 4, 3, "livro-2"], [x + 6, 123, 5, 6, "livro-3"], [x + 7, 124, 3, 1, "branco"]],
    pendencias: (x) => [[x, 128, 11, 2, "sombra"], [x, 122, 10, 7, "papel-sombra"], [x + 1, 121, 10, 7, "papel"], [x, 120, 10, 7, "papel-sombra"], [x, 119, 10, 7, "papel"],
      [x + 1, 121, 7, 1, "papel-sombra"], [x + 1, 123, 6, 1, "papel-sombra"]],
    portal: (x) => [[x + 3, 130, 6, 1, "sombra"], [x + 3, 126, 6, 4, "vaso"], [x + 3, 126, 6, 1, "vaso-2"], [x + 4, 119, 4, 7, "planta"], [x + 2, 121, 2, 1, "planta"], [x + 2, 120, 1, 2, "planta"],
      [x + 8, 123, 2, 1, "planta"], [x + 9, 121, 1, 3, "planta"], [x + 5, 120, 1, 5, "planta-clara"]],
  };
  const MESAS = { reef: 23, automacao: 73, pendencias: 123, portal: 173 };   // 4 mesas lado a lado (bancada)

  // Planta (coordenadas do prédio): em cima Operações (22..226) e Copa (232..380); embaixo Recepção e Descanso (y 156..250).
  // tudo o que fica ATRÁS das pessoas
  const FUNDO = [
    // paredes vistas de frente (o lado de dentro da parede de cima de cada sala)
    [22, 22, 204, 12, "face"], [22, 33, 204, 1, "face-2"], [232, 22, 148, 12, "face"], [232, 33, 148, 1, "face-2"],
    [22, 156, 204, 12, "face"], [22, 167, 204, 1, "face-2"], [232, 156, 120, 12, "face"], [232, 167, 120, 1, "face-2"],
    [16, 256, 84, 10, "face-ext"], [16, 265, 84, 1, "face-2"], [136, 256, 250, 10, "face-ext"], [136, 265, 250, 1, "face-2"],
    [100, 256, 36, 10, "soleira"],
    // topo das paredes
    [16, 16, 370, 6, "parede"], [16, 16, 6, 240, "parede"], [380, 16, 6, 240, "parede"],
    [16, 250, 84, 6, "parede"], [136, 250, 250, 6, "parede"],
    [226, 16, 6, 36, "parede"], [226, 80, 6, 176, "parede"], [16, 150, 210, 6, "parede"], [226, 150, 126, 6, "parede"],
    // luz no topo das paredes e sombra delas no chão: dão a altura
    [16, 16, 370, 1, "parede-luz"], [16, 16, 1, 240, "parede-luz"], [16, 150, 210, 1, "parede-luz"], [232, 150, 120, 1, "parede-luz"], [226, 80, 1, 70, "parede-luz"],
    [22, 34, 204, 3, "sombra-leve"], [232, 34, 148, 3, "sombra-leve"], [22, 168, 204, 3, "sombra-leve"], [232, 168, 120, 3, "sombra-leve"],
    [22, 37, 2, 113, "sombra-leve"], [232, 80, 2, 70, "sombra-leve"], [22, 171, 2, 79, "sombra-leve"], [232, 171, 2, 79, "sombra-leve"],
    // sombra dos móveis
    [23, 138, 200, 3, "sombra"], [192, 56, 32, 3, "sombra"], [236, 50, 102, 3, "sombra"], [292, 116, 60, 3, "sombra"], [72, 216, 100, 3, "sombra"],
    [248, 198, 96, 2, "sombra"], [206, 198, 16, 2, "sombra"], [206, 220, 16, 2, "sombra"],
    // Operações: janelas, relógio, estante e cadeiras
    ...janela(30), ...janela(64), ...janela(156),
    [100, 23, 10, 10, "moldura-escura"], [101, 24, 8, 8, "branco"],
    [114, 23, 36, 10, "moldura-escura"],
    [192, 24, 30, 30, "madeira-escura"], [194, 26, 26, 6, "estante"], [194, 34, 26, 6, "estante"], [194, 42, 26, 6, "estante"],
    [195, 27, 3, 5, "livro-1"], [198, 28, 3, 4, "livro-2"], [201, 27, 2, 5, "livro-3"], [204, 27, 3, 5, "livro-1"], [212, 28, 6, 4, "papel"],
    [195, 35, 4, 5, "livro-3"], [200, 36, 3, 4, "livro-1"], [204, 35, 3, 5, "livro-2"], [210, 35, 3, 5, "livro-3"],
    [196, 43, 3, 5, "livro-2"], [200, 43, 3, 5, "livro-3"], [206, 44, 4, 4, "papel"], [192, 54, 30, 2, "madeira-mesa-2"],
    ...cadeira(23), ...cadeira(73), ...cadeira(123), ...cadeira(173),
    // Copa: balcão com café, pia e micro-ondas, geladeira e as cadeiras da mesa
    [236, 30, 100, 14, "balcao"], [236, 30, 100, 1, "branco"], [236, 44, 100, 6, "balcao-2"],
    [240, 20, 14, 22, "maquina"], [242, 24, 10, 6, "maquina-2"], [250, 32, 2, 2, "luz-vermelha"], [244, 36, 6, 4, "branco"],
    [276, 33, 18, 7, "metal"], [278, 34, 14, 5, "metal-2"], [284, 30, 2, 4, "metal"],
    [306, 24, 22, 14, "maquina"], [308, 26, 14, 10, "vidro-escuro"], [324, 28, 2, 6, "metal"],
    [348, 22, 28, 40, "geladeira"], [348, 40, 28, 1, "geladeira-2"], [372, 26, 2, 10, "metal"], [372, 44, 2, 12, "metal"], [348, 62, 28, 2, "sombra"],
    [296, 84, 12, 12, "cadeira"], [297, 85, 10, 2, "cadeira-2"], [332, 84, 12, 12, "cadeira"], [333, 85, 10, 2, "cadeira-2"],
    // Recepção: placa com a bandeira da Fratelli, quadros de navio, cadeiras de espera e tapete da porta
    [92, 156, 64, 12, "marca"], ...bandeira(104, 156), ...letreiro(128, 159),
    ...quadro(28, "por-do-sol", PETROLEIRO), ...quadro(182, "arte-2", CONTEINEIRO),
    [204, 184, 16, 14, "sofa"], [218, 184, 2, 14, "sofa-2"], [204, 206, 16, 14, "sofa"], [218, 206, 2, 14, "sofa-2"],
    [100, 236, 36, 12, "tapete-porta"],
    // Descanso: quadro de navio, sofá, tapete, mesinha e bebedouro
    ...quadro(290, "arte-2", APOIO),
    [246, 168, 96, 12, "sofa-2"], [250, 180, 88, 12, "sofa"], [271, 180, 1, 12, "sofa-2"], [295, 180, 1, 12, "sofa-2"], [319, 180, 1, 12, "sofa-2"], [250, 180, 88, 1, "sofa-claro"],
    [250, 183, 7, 7, "livro-3"], [331, 183, 7, 7, "tapete"],
    [244, 206, 120, 38, "tapete-borda"], [247, 209, 114, 32, "tapete"],
    [250, 212, 108, 1, "tapete-claro"], [250, 237, 108, 1, "tapete-claro"], [250, 212, 1, 26, "tapete-claro"], [357, 212, 1, 26, "tapete-claro"], [274, 231, 44, 2, "sombra"],
    [272, 216, 44, 12, "madeira-mesa"], [272, 228, 44, 3, "madeira-mesa-2"], [288, 219, 4, 4, "branco"], [300, 220, 8, 5, "livro-2"],
    [368, 204, 10, 8, "agua"], [368, 212, 10, 12, "geladeira"], [370, 224, 6, 2, "sombra"],
  ];
  // tudo o que fica NA FRENTE das pessoas (fora as mesas de trabalho, que mudam de cor)
  const FRENTE = [
    // mesa da copa
    [290, 96, 60, 16, "madeira-mesa"], [290, 96, 60, 1, "madeira-clara"], [290, 112, 60, 4, "madeira-mesa-2"],
    [304, 100, 4, 4, "branco"], [332, 101, 4, 4, "caneca"], [316, 102, 8, 5, "papel"],
    // braços e frente do sofá
    [246, 174, 6, 24, "sofa-2"], [336, 174, 6, 24, "sofa-2"], [246, 192, 96, 6, "sofa-2"],
    // balcão da recepção, com o computador
    [157, 188, 12, 9, "monitor"], [161, 197, 4, 2, "monitor"],
    [70, 196, 100, 14, "balcao-recep"], [70, 196, 100, 1, "madeira-clara"], [70, 210, 100, 6, "madeira-mesa-2"],
    // plantas
    ...planta(236, 128), ...planta(24, 232), ...planta(186, 232),
  ];
  // o robozinho da recepção: M metal, m sombra do metal, V visor, F faixa. Olhos, antena e braços são peças à parte.
  const ROBO = [
    "..............",
    "......mm......",
    "..MMMMMMMMMM..",
    ".MMMMMMMMMMMM.",
    ".MVVVVVVVVVVM.",
    "mMVVVVVVVVVVMm",
    "mMVVVVVVVVVVMm",
    ".MVVVVVVVVVVM.",
    ".MMMMMMMMMMMm.",
    "..mmmmmmmmmm..",
    ".....mmmm.....",
    "..MMMMMMMMMM..",
    ".MMMMMMMMMMMM.",
    ".MMFFFFFFFFMM.",
    ".MMMMMMMMMMMM.",
    ".mMMMMMMMMMMm.",
    ".mMMMMMMMMMMm.",
  ];
  const ROBO_X = 103, ROBO_Y = 180, ESCANINHO_X = 131;
  const envelope = (x, y) => qs([[x + 1, y + 6, 8, 1, "sombra"], [x, y, 8, 6, "papel"], [x, y, 8, 1, "papel-sombra"], [x, y, 1, 6, "metal"], [x + 7, y, 1, 6, "metal"],
    [x + 3, y + 2, 2, 2, "lacre"]]);
  // folha avulsa (enfeite): sem lacre, com a tarja na cor de para onde vai; e a bandeja de onde ela sai
  const folha = (x, y) => qs([[x, y, 7, 8, "metal"], [x + 1, y, 5, 7, "papel"], [x, y, 7, 2, "fila"], [x + 2, y + 3, 3, 1, "papel-sombra"], [x + 2, y + 5, 3, 1, "papel-sombra"]]);
  const BANDEJA = [[105, 207, 12, 1, "sombra"], [105, 199, 10, 6, "papel"], [105, 201, 10, 1, "metal"], [105, 203, 10, 1, "metal"], [104, 204, 12, 3, "madeira-escura"]];
  const ARVORES = [[2, 20], [1, 90], [2, 160], [1, 226], [393, 30], [394, 100], [392, 170], [394, 232],
    [6, 259], [46, 261], [158, 260], [212, 259], [272, 261], [332, 260], [378, 259]];
  const FLORES = [[12, 58, "livro-3"], [4, 134, "branco"], [13, 200, "livro-1"], [396, 74, "branco"], [404, 146, "livro-3"], [396, 210, "livro-1"],
    [30, 272, "branco"], [70, 270, "livro-3"], [186, 272, "livro-1"], [240, 270, "branco"], [300, 272, "livro-3"], [360, 270, "livro-1"]];
  const SALAS = [["Operações", 124, 19], ["Copa", 306, 19], ["Recepção", 124, 153], ["Descanso", 292, 153]];
  const pct = (x, y) => [((OX + x) / W) * 100 + "%", ((OY + y) / H) * 100 + "%"];

  function montarMapa(caixa) {
    const defs = no("defs", {},
      padrao("grama", 10, 10, [[0, 0, 10, 10, "grama"], [2, 3, 1, 1, "grama-2"], [7, 7, 1, 1, "grama-2"], [6, 1, 1, 1, "grama-3"]]),
      padrao("madeira", 72, 18, [[0, 0, 72, 18, "madeira"], [0, 6, 72, 6, "madeira-3"], [0, 5, 72, 1, "madeira-2"], [0, 11, 72, 1, "madeira-2"], [0, 17, 72, 1, "madeira-2"],
        [8, 0, 1, 5, "madeira-2"], [50, 6, 1, 5, "madeira-2"], [30, 12, 1, 5, "madeira-2"], [20, 2, 9, 1, "madeira-3"], [60, 8, 8, 1, "madeira"], [44, 14, 10, 1, "madeira-3"]]),
      padrao("azulejo", 16, 16, [[0, 0, 16, 16, "azulejo"], [0, 0, 8, 8, "azulejo-2"], [8, 8, 8, 8, "azulejo-2"]]),
      padrao("piso", 16, 16, [[0, 0, 16, 16, "piso"], [15, 0, 1, 16, "piso-2"], [0, 15, 16, 1, "piso-2"]]),
      padrao("carpete", 6, 6, [[0, 0, 6, 6, "carpete"], [2, 2, 1, 1, "carpete-2"]]),
      padrao("pedra", 12, 8, [[0, 0, 12, 8, "pedra"], [0, 7, 12, 1, "pedra-2"], [5, 0, 1, 7, "pedra-2"]]));
    const tv = q(116, 24, 32, 8, "c-tv");
    const predio = (...pecas) => no("g", { transform: `translate(${OX} ${OY})` }, ...pecas);
    const fundo = camada("obs-fundo", defs,
      no("rect", { x: 0, y: 0, width: W, height: H, fill: "url(#obs-p-grama)" }),
      chao(OX + 100, OY + 266, 36, H - OY - 266, "pedra"),
      ...FLORES.flatMap(([x, y, c]) => qs(flor(x, y, c))),
      ...ARVORES.flatMap(([x, y]) => qs(arvoreBase(x, y))),
      predio(
        chao(22, 34, 204, 116, "madeira"), chao(232, 34, 148, 116, "azulejo"), chao(22, 168, 204, 82, "piso"), chao(232, 168, 148, 82, "carpete"),
        chao(226, 52, 6, 28, "madeira"), chao(352, 150, 28, 18, "azulejo"), chao(100, 250, 36, 6, "piso"),
        ...[30, 64, 156].map((x) => losango(`${x + 3},37 ${x + 23},37 ${x + 37},80 ${x + 17},80`, "sol")),
        ...qs(FUNDO), tv, q(117, 25, 30, 1, "c-tv-brilho")));

    // camada viva: o pouco que se mexe no cenário fica num <svg> só dele, para o fundo não ser redesenhado a cada quadro
    const ponteiro = (c, tam) => no("rect", { x: -0.5, y: -tam, width: 1, height: tam + 0.5, class: c });
    const horas = ponteiro("c-ponteiro", 2.2), minutos = ponteiro("c-ponteiro", 3.3);
    const poste = (x, y) => [q(x - 9, y - 9, 20, 16, "c-clarao"), q(x - 5, y - 6, 12, 10, "c-clarao"), q(x, y, 2, 13, "c-monitor"), q(x - 1, y - 3, 4, 4, "c-lampada")];
    const vivo = camada("obs-vivo",
      ...ARVORES.map(([x, y], i) => {
        const g = no("g", { class: "obs-copa" }, ...qs(i % 3 === 1 ? copaPinheiro(x, y) : copaRedonda(x, y)));
        g.style.animationDelay = -(i * 1.3 % 6) + "s";
        return g;
      }),
      ...qs([...arbusto(84, 254), ...arbusto(146, 254)]),
      no("path", { class: "c-noite", "fill-rule": "evenodd", d: `M0 0H${W}V${H}H0Z M20 10H390V250H20Z` }),
      ...poste(99, 264), ...poste(143, 264),
      predio(
        no("g", { transform: "translate(105 28)", "shape-rendering": "geometricPrecision" }, horas, minutos),
        ...[[245, 33], [247, 32], [246, 34]].map(([x, y]) => q(x, y, 1, 2, "c-vapor")),
        q(371, 209, 1, 1, "c-bolha"), q(374, 210, 1, 1, "c-bolha")));

    const mesas = {};
    const envelopes = no("g", {});
    // o robô da recepção: o corpo atrás do balcão; os braços e o envelope na frente dele, e na frente de tudo os escaninhos
    const lugar = { transform: `translate(${ROBO_X} ${ROBO_Y})` };
    const naMao = no("g", { class: "robo-env" }, no("g", { class: "leva-envelope" }, ...envelope(3, 19)), no("g", { class: "leva-folha" }, ...folha(4, 17)));
    const roboCorpo = no("g", { class: "robo-anda" }, no("g", { class: "robo-corpo" }, ...pixels(ROBO),
      no("g", { class: "robo-olhos" }, q(4, 5, 2, 2, "c-robo-olho"), q(8, 5, 2, 2, "c-robo-olho")), q(6, 0, 2, 1, "c-robo-luz")));
    const roboMaos = no("g", { class: "robo-anda" }, no("g", { class: "robo-maos" }, naMao,
      ...[[0, 13, 2, 7, "p-m"], [12, 13, 2, 7, "p-m"], [0, 20, 4, 2, "p-V"], [10, 20, 4, 2, "p-V"]].map(([x, y, w, h, cl]) => q(x, y, w, h, cl))));
    const vaos = BANCADAS.map((b, i) => no("g", { "data-fila": b.fila }, ...qs([[ESCANINHO_X + i * 6, 201, 6, 7, "fila"], [ESCANINHO_X + i * 6 + 2, 204, 2, 1, "branco"], [ESCANINHO_X + i * 6, 201, 1, 7, "sombra"]])));
    const frenteG = predio();
    for (const [fila, dx] of Object.entries(MESAS)) {
      mesas[fila] = no("g", { class: "obs-mesa-g obs-cor", "data-fila": fila },
        losango(`${dx + 17},106 ${dx + 31},101 ${dx + 31},118 ${dx + 17},116`, "brilho"),
        ...qs(mesa(dx)), ...qs(ENFEITE[fila](dx + 38)),
        // as mãos no teclado, com a ponta da manga: só aparecem com a pessoa sentada, trabalhando
        no("g", { class: "obs-mao" }, q(dx + 19, 117, 3, 2, "p-t"), q(dx + 20, 119, 3, 2, "p-S")),
        no("g", { class: "obs-mao dois" }, q(dx + 29, 117, 3, 2, "p-t"), q(dx + 28, 119, 3, 2, "p-S")));
      frenteG.append(mesas[fila]);
    }
    frenteG.append(no("g", lugar, roboCorpo), ...qs(FRENTE), ...qs([[ESCANINHO_X, 197, 24, 4, "madeira-escura"], [ESCANINHO_X + 1, 208, 24, 1, "sombra"]]),
      ...qs(BANDEJA), envelopes, no("g", lugar, roboMaos), ...vaos);
    const frente = camada("obs-frente", frenteG);

    // a hora do dia: o relógio da parede marca a hora certa, e depois das 18h escurece lá fora
    const relogio = () => {
      const agora = new Date(), h = agora.getHours(), m = agora.getMinutes();
      horas.setAttribute("transform", `rotate(${(h % 12) * 30 + m / 2})`);
      minutos.setAttribute("transform", `rotate(${m * 6})`);
      caixa.classList.toggle("noite", h < 6 || h >= 18);
    };
    relogio();
    setInterval(relogio, 30000);

    const gente = el("div", { class: "obs-gente" });
    const conta = el("span", { class: "obs-sala-conta" });
    const rotulos = el("div", { class: "obs-rotulos" },
      ...SALAS.map(([txt, x, y]) => {
        const s = el("span", { class: "obs-sala-nome", text: txt });
        [s.style.left, s.style.top] = pct(x, y);
        return s;
      }), conta);
    [conta.style.left, conta.style.top] = pct(120, 221);
    caixa.style.setProperty("--obs-larg", String(W));
    caixa.style.setProperty("--obs-alt", String(H));
    caixa.append(fundo, vivo, gente, frente, el("div", { class: "obs-escuro" }), rotulos);
    // fim de uma viagem do robô: ele está de volta à pilha, sem nada na mão
    roboCorpo.addEventListener("animationiteration", (ev) => { if (ev.target === roboCorpo) pegar(true); });
    return { raiz: caixa, tv, mesas, envelopes, gente, rotulos, conta, naMao, robo: [roboCorpo, roboMaos] };
  }

  // ---------------------------------------------------------------- uma pessoa
  /** Os quadradinhos de um mapa de caracteres, juntando os vizinhos iguais; por cima dos olhos, as pálpebras. */
  function pixels(linhas) {
    const partes = [], palpebras = [];
    linhas.forEach((linha, y) => {
      let x = 0;
      while (x < linha.length) {
        const c = linha[x];
        if (c === ".") { x++; continue; }
        let n = 1;
        while (linha[x + n] === c) n++;
        partes.push(q(x, y, n, 1, "p-" + c));
        if (c === "E") palpebras.push(q(x, y, n, 1, "p-palpebra"));
        x += n;
      }
    });
    return [...partes, ...palpebras];
  }
  const g = (classe, ...filhos) => no("g", { class: classe }, ...filhos);
  // quadril e duas pernas soltas; de perfil, a de trás é mais escura
  const pernas = () => [q(3, 14, 8, 2, "p-P"), g("perna um", q(3, 16, 3, 2, "p-P"), q(3, 18, 3, 1, "p-B")), g("perna dois", q(8, 16, 3, 2, "p-P"), q(8, 18, 3, 1, "p-B"))];
  const pernasPerfil = () => [g("perna dois", q(5, 15, 3, 3, "p-P2"), q(5, 18, 4, 1, "p-B")), q(4, 14, 6, 2, "p-P"), g("perna um", q(5, 16, 3, 2, "p-P"), q(5, 18, 4, 1, "p-B"))];
  /** O boneco em <svg>, com as três vistas (o CSS mostra uma). avatar = só cabeça e ombros, de frente, para a lista do lado. */
  function boneco(fila, avatar) {
    const frente = pixels(PESSOAS[fila]);
    const base = { "shape-rendering": "crispEdges", "aria-hidden": "true", focusable: "false" };
    if (avatar) return no("svg", { class: "obs-avatar-svg", viewBox: "0 0 14 12", ...base }, ...frente);
    return no("svg", { class: "obs-boneco", viewBox: "0 0 14 19", ...base },
      q(2, 18, 10, 2, "c-sombra"),
      g("vista frente", ...pernas(), g("tronco", ...frente,
        g("coisa caneca", q(8, 10, 4, 3, "c-branco"), q(12, 11, 1, 1, "c-branco"), q(8, 10, 4, 1, "c-cafe"), q(9, 12, 3, 1, "p-S")),
        g("coisa livro", q(3, 10, 8, 1, "c-papel"), q(3, 11, 8, 3, "c-livro-1"), q(7, 11, 1, 3, "c-tapete-borda"), q(2, 12, 2, 1, "p-S"), q(10, 12, 2, 1, "p-S")))),
      g("vista costas", ...pernas(), g("tronco", ...pixels(deCostas(fila)))),
      g("vista perfil", ...pernasPerfil(), g("tronco", ...pixels([...PERFIL[fila], ...TRONCO_PERFIL]),
        g("braco", q(6, 10, 2, 3, "p-t"), q(6, 13, 2, 1, "p-S")))));
  }

  function montarPessoa(b) {
    const corpo = el("div", { class: "obs-pessoa obs-cor", dataset: { fila: b.fila } });
    corpo.append(boneco(b.fila));
    const titulo = el("b"), fala = el("span"), anda = el("i");
    const balao = el("span", { class: "obs-fala" }, titulo, fala, anda);
    const tag = el("span", { class: "obs-tag", text: b.tag });
    const rot = el("div", { class: "obs-pessoa obs-pessoa-rot obs-cor", dataset: { fila: b.fila } },
      balao, el("span", { class: "obs-zz" }, el("i", { text: "z" }), el("i", { text: "z" }), el("i", { text: "Z" })),
      el("span", { class: "obs-feito" }), tag);
    // a pessoa inteira é clicável (o boneco, o nome e o balão); pelo teclado, o card da lista faz o mesmo
    rot.addEventListener("click", () => abrirDetalhe(b.fila));
    rot.addEventListener("pointerenter", () => apontar(b.fila, true));
    rot.addEventListener("pointerleave", () => apontar(b.fila, false));
    mapa.gente.append(corpo);
    mapa.rotulos.append(rot);
    return { corpo, rot, titulo, fala, anda, no: null, indo: null, destino: null, rota: [], timer: null };
  }
  const partesDe = (p) => [p.corpo, p.rot];
  /** Destaca a mesma pessoa no mapa e na lista (mouse em cima de uma das duas, ou detalhe aberto). */
  function apontar(fila, sim) {
    const e = est[fila];
    e.apontada = sim;
    marcar(e);
  }
  function marcar(e) {
    const sim = !!e.apontada || abertaAgora === e.b.fila;
    for (const a of [...partesDe(e.p), e.lista.item]) a.classList.toggle("marcada", sim);
  }

  /** Leva a pessoa até um ponto. Em cqw (largura do mapa), para usar só transform: anda liso e acompanha o tamanho da tela. */
  function colocar(p, n, dur) {
    const [x, y] = NOS[n];
    const cq = (v) => ((v / W) * 100).toFixed(3) + "cqw";
    for (const a of partesDe(p)) {
      a.style.transitionDuration = dur + "s";
      a.style.transform = `translate(${cq(OX + x)}, ${cq(OY + y)})`;
      a.style.zIndex = String(Math.round(y));     // quem está mais embaixo fica na frente
    }
  }
  const olhar = (p, para) => { p.corpo.dataset.olha = para; };
  const GESTOS = ["digitando", "falando", "dormindo", "tomando", "lendo"];
  /** O gesto de quem chegou: digitando (e falando) na mesa, café na copa, livro no sofá, ou dormindo. */
  function pose(e) {
    const p = e.p, aqui = p.no;
    const trabalhando = aqui === e.b.mesa && e.sit === "rodando";
    const gestos = {
      digitando: trabalhando, falando: trabalhando,
      dormindo: aqui === e.b.sofa && e.sit === "desligada",
      tomando: livre(e) && /^copa_[12]$/.test(aqui),
      lendo: livre(e) && /^sofa_/.test(aqui),
    };
    for (const a of partesDe(p)) for (const c of GESTOS) a.classList.toggle(c, gestos[c]);
    mapa.mesas[e.b.fila].classList.toggle("sentada", trabalhando);
    olhar(p, aqui === "cafe" ? "costas" : "frente");
  }
  /** Terminou bem: um "feito" sobe da cabeça. Erro não aparece no mapa, só no card. */
  function comemorar(e) {
    clearTimeout(e.tFeito);
    e.p.rot.classList.add("feito");
    e.tFeito = setTimeout(() => e.p.rot.classList.remove("feito"), 3200);
  }
  /** Quem está livre (sem tarefa, com ou sem erro na última) circula pela copa e pelo sofá, trocando de lugar de tempos em tempos. */
  function passear(e, trocar) {
    if (!trocar && LAZER[e.p.destino]) return;           // já está passeando: deixa como está
    clearTimeout(e.tPasseio);
    const ocupados = new Set(Object.values(est).filter((x) => x !== e).map((x) => x.p.destino));
    const vagos = Object.keys(LAZER).filter((n) => !ocupados.has(n) && n !== e.p.destino);
    // no sofá, de preferência com um lugar vago no meio: senão os nomes se encostam
    const folgados = vagos.filter((n) => !/^sofa_/.test(n) || ![-1, 1].some((d) => ocupados.has("sofa_" + (+n.slice(5) + d))));
    const opcoes = folgados.length ? folgados : vagos;
    if (opcoes.length) mover(e, opcoes[Math.floor(Math.random() * opcoes.length)]);
    falar(e);
    if (!SEM_MOVIMENTO.matches) e.tPasseio = setTimeout(() => { if (livre(e)) passear(e, true); }, 12000 + Math.random() * 14000);
  }
  const livre = (e) => e.sit === "parada" || e.sit === "erro";
  /** Anda o próximo trecho da rota; no fim, toma a postura do lugar. */
  function proximo(e) {
    const p = e.p;
    if (p.indo) { p.no = p.indo; p.indo = null; }
    const n = p.rota.shift();
    if (!n) {
      for (const a of partesDe(p)) { a.classList.remove("andando"); a.style.transitionDuration = "0s"; }
      pose(e);
      return;
    }
    const [x0, y0] = NOS[p.no], [x1, y1] = NOS[n];
    const dur = Math.max(0.12, Math.hypot(x1 - x0, y1 - y0) / VELOCIDADE);
    p.indo = n;
    for (const a of partesDe(p)) { a.classList.remove(...GESTOS); a.classList.add("andando"); }
    mapa.mesas[e.b.fila].classList.remove("sentada");
    olhar(p, Math.abs(x1 - x0) >= Math.abs(y1 - y0) ? (x1 > x0 ? "direita" : "esquerda") : y1 < y0 ? "costas" : "frente");
    colocar(p, n, dur);
    p.timer = setTimeout(() => proximo(e), dur * 1000);
  }
  function mover(e, destino) {
    const p = e.p;
    if (p.destino === destino) return;
    p.destino = destino;
    // a primeira vez (ou sem animação): aparece direto no lugar
    if (!p.no || SEM_MOVIMENTO.matches) {
      clearTimeout(p.timer);
      p.indo = null; p.rota = []; p.no = destino;
      colocar(p, destino, 0);
      for (const a of partesDe(p)) a.classList.remove("andando");
      return;
    }
    // andando: termina o trecho de agora e segue a rota nova a partir dali
    p.rota = caminho(p.indo || p.no, destino).slice(1);
    if (!p.indo) proximo(e);
  }

  // ---------------------------------------------------------------- lista do lado
  const est = {};              // fila -> tudo da pessoa (lista, boneco, tarefa)
  let mapa = null;
  let quadroDetalhe = null, abertaAgora = null, seguindo = null;

  function montarItem(b) {
    const av = el("span", { class: "obs-avatar obs-cor", dataset: { fila: b.fila } });
    av.append(boneco(b.fila, true));
    const selo = el("span", { class: "status pendente", text: "…" });
    const tarefa = el("span", { class: "obs-tarefa", hidden: true });
    const passo = el("span", { class: "obs-passo", text: "Carregando…" });
    const barra = el("i");
    const barraCaixa = el("span", { class: "obs-barra", hidden: true }, barra);
    const pe = el("span", { class: "obs-pe", hidden: true });
    const item = el("button", { class: "obs-item", type: "button", "aria-pressed": "false", dataset: { fila: b.fila } },
      av, el("span", { class: "obs-item-txt" }, el("span", { class: "obs-item-cab" }, el("b", { text: b.nome }), selo), tarefa, passo, barraCaixa, pe));
    item.addEventListener("click", () => abrirDetalhe(b.fila));
    item.addEventListener("pointerenter", () => apontar(b.fila, true));
    item.addEventListener("pointerleave", () => apontar(b.fila, false));
    SMS.dica(item, b.faz);
    $("#obs-lista").append(el("li", {}, item));
    return { item, selo, tarefa, passo, barra, barraCaixa, pe };
  }

  // ---------------------------------------------------------------- estado que vem do banco
  let roboLigado = false, roboInfo = null, sistemaTxt = "…";
  // até a 1ª leitura das tarefas E do robô, ninguém aparece (senão todos nasceriam no lugar errado e sairiam andando)
  let carregado = false, roboLido = false, lidoEm = null;
  const porId = new Map();     // id da tarefa -> tarefa
  const passos = new Map();    // id da tarefa -> { passo, contador }: o último passo que o robô escreveu
  let pendentes = [], hoje = [];

  async function carregar() {
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
    const [fila, doDia] = await Promise.all([
      sb.from("tarefas").select("*").in("status", ["pendente", "rodando"]).order("criado_em").limit(60),
      sb.from("tarefas").select("*").gte("criado_em", inicio.toISOString()).order("criado_em", { ascending: false }).limit(250),
    ]);
    // sem resposta do banco, fica o que já estava na tela: "não sei" não pode virar "todos livres"
    const falhou = !!(fila.error || doDia.error);
    $("#obs-falha").hidden = !falhou;
    if (falhou) {
      $("#obs-falha").textContent = "Não consegui ler as tarefas agora. " + (lidoEm ? `O que aparece aqui é de ${horaMin(lidoEm)}. ` : "") + "Tento de novo sozinho a cada 15 segundos.";
      return;
    }
    lidoEm = new Date().toISOString();
    porId.clear();
    for (const t of [...(doDia.data || []), ...(fila.data || [])]) porId.set(t.id, t);
    pendentes = [...porId.values()].filter((t) => t.status === "pendente").sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    hoje = [...porId.values()].filter((t) => t.criado_em >= inicio.toISOString());
    carregado = true;
    pintar();
  }

  /** A tarefa que está em cada fila agora: o robô diz em robo_status.info.filas; sem isso, vale o status. */
  function tarefaDaFila(f) {
    const id = roboInfo && roboInfo.filas ? roboInfo.filas[f] : null;
    if (id && porId.has(id) && !SMS.terminou(porId.get(id))) return porId.get(id);
    return [...porId.values()].find((t) => t.status === "rodando" && filaDaTarefa(t) === f) || null;
  }
  /** A última que já terminou naquela fila hoje. */
  function ultimaDaFila(f) {
    return hoje.filter((t) => filaDaTarefa(t) === f && SMS.terminou(t))
      .sort((a, b) => String(b.terminado_em || b.criado_em).localeCompare(String(a.terminado_em || a.criado_em)))[0] || null;
  }

  const horaMin = (iso) => SMS.hora(iso).slice(0, 5);
  const semPonto = (s) => String(s).trim().replace(/\.+$/, "");
  /** Quanto já andou: "14 de 52" (do progresso da tarefa ou, sem ele, do contador do registro). */
  function andou(t) {
    const p = t.progresso;
    return p && p.total ? `${p.atual} de ${p.total}` : (passos.get(t.id) || {}).contador || "";
  }
  /** O que a pessoa "diz": no balão (só quem trabalha) e no card (sempre; erro e pendência aparecem só aqui). */
  function falar(e) {
    const t = e.tarefa, ult = e.ult, L = e.lista;
    const ultima = ult ? `Última: ${curto(ult)}, ${horaMin(ult.terminado_em || ult.criado_em)}` : "";
    const doDia = e.feitasHoje > 1 ? `${e.feitasHoje} tarefas hoje` : "";
    let tarefa = "", passo, pe;
    if (e.sit === "rodando") {
      tarefa = curto(t);
      passo = t.status === "pendente" ? "Pegou a tarefa, começando…" : (passos.get(t.id) || {}).passo || "Começando…";
      const conta = andou(t), p = t.progresso;
      pe = [conta && p && p.total ? `${conta} (${Math.round((100 * p.atual) / p.total)}%)` : conta,
        t.iniciado_em ? "começou " + SMS.haQuanto(t.iniciado_em) : ""];
      e.p.titulo.textContent = e.b.tag + (conta ? " · " + conta : "");
      if (e.p.fala.textContent !== passo) {          // passo novo: o texto entra de leve
        const novo = el("span", { text: passo });
        e.p.fala.replaceWith(novo);
        e.p.fala = novo;
      }
      e.p.anda.hidden = !(p && p.total);
      if (p && p.total) e.p.anda.style.transform = `scaleX(${Math.min(1, p.atual / p.total)})`;
    } else if (e.sit === "erro") {
      tarefa = curto(ult);
      passo = ult.status === "erro" ? `Parou com erro: ${semPonto(ult.erro || "veja as Tarefas de hoje")}.`
        : `Terminou, mas ${e.erros} ${e.erros === 1 ? "colaborador deu" : "colaboradores deram"} erro.`;
      pe = ["terminou às " + horaMin(ult.terminado_em || ult.criado_em), doDia];
    } else if (e.sit === "desligada") {
      passo = "Dormindo: o robô está desligado" + (roboInfo ? `, visto ${SMS.haQuanto(roboInfo.visto_em)}.` : ".");
      pe = [ultima, doDia];
    } else {
      passo = LAZER[e.p.destino] ? `Sem tarefa, ${LAZER[e.p.destino]}.` : "Sem tarefa agora.";
      pe = [ultima || "Nenhuma tarefa hoje", doDia];
    }
    L.tarefa.textContent = tarefa; L.tarefa.hidden = !tarefa;
    L.passo.textContent = passo;
    L.pe.textContent = pe.filter(Boolean).join(" · "); L.pe.hidden = !L.pe.textContent;
  }

  // ---------------------------------------------------------------- recepção: o robô separa os envelopes
  let levando = null;          // id da tarefa cujo envelope está na mão do robô (nulo: folha avulsa ou nada)
  let ultimo = null;           // id do último envelope que ele levou
  let viagem = 0;
  const cores = BANCADAS.map((b) => b.fila);   // da cor usada há mais tempo para a mais recente
  let pilhaAgora = null, jaNoBalcao = null;
  /** A próxima viagem: um envelope (tarefa de verdade), depois duas folhas para as cores que estão há mais tempo sem receber. */
  function novaViagem() {
    const t = pendentes[(pendentes.findIndex((x) => x.id === ultimo) + 1) % pendentes.length];
    let fila = filaDaTarefa(t);
    if (viagem++ % 3 === 0) levando = ultimo = t.id;
    else { levando = null; fila = cores.find((f) => f !== fila); }   // a cor do próximo envelope fica para ele
    cores.push(...cores.splice(cores.indexOf(fila), 1));
    mapa.naMao.setAttribute("data-fila", fila);
    mapa.naMao.classList.toggle("folha", !levando);
    const alvo = ESCANINHO_X + 3 + BANCADAS.findIndex((b) => b.fila === fila) * 6 - (ROBO_X + 7);
    for (const r of mapa.robo) r.style.setProperty("--alvo", alvo + "px");
  }
  /** Decide o que o robô faz. No meio de uma viagem não troca nada na mão (daria um pulo): espera ele voltar à pilha. */
  function pegar(voltou) {
    const andando = mapa.raiz.classList.contains("separando"), semAnimar = SEM_MOVIMENTO.matches;
    if (!roboLigado || (!pendentes.length && (voltou || semAnimar || !andando))) {
      levando = null; viagem = 0;
      mapa.raiz.classList.remove("separando");
    } else if (pendentes.length && (voltou || !andando || (semAnimar && !pendentes.some((t) => t.id === levando)))) {
      if (semAnimar) viagem = 0;            // sem animação, fica só com o envelope da vez na mão
      novaViagem();
      mapa.raiz.classList.add("separando");
    }
    // a pilha: quem é o próximo fica encostado no robô, e o que ele acabou de levar volta para o fim
    const i = pendentes.findIndex((t) => t.id === ultimo) + 1;
    const pilha = [...pendentes.slice(i), ...pendentes.slice(0, i)].filter((t) => t.id !== levando).slice(0, 6);
    const chave = pilha.map((t) => t.id).join("|");
    if (chave === pilhaAgora) return;
    pilhaAgora = chave;
    mapa.envelopes.replaceChildren(...pilha.map((t, k) => no("g", { "data-fila": filaDaTarefa(t),
      class: jaNoBalcao && !jaNoBalcao.has(t.id) ? "obs-chega" : "" }, ...envelope(95 - k * 5, 199))).reverse());
    jaNoBalcao = new Set(pendentes.map((t) => t.id));
  }

  function pintar() {
    if (!carregado || !roboLido) return;
    mapa.raiz.classList.toggle("apagada", !roboLigado);
    let trabalhando = 0;
    for (const b of BANCADAS) {
      const e = est[b.fila];
      const t = tarefaDaFila(b.fila), ult = ultimaDaFila(b.fila);
      const erros = ult ? (ult.resumo || {}).erros || 0 : 0;
      const antes = e.tarefa && (!t || t.id !== e.tarefa.id) ? porId.get(e.tarefa.id) : null;
      if (antes && antes.status === "concluida" && !(antes.resumo || {}).erros) comemorar(e);
      e.tarefa = t; e.ult = ult; e.erros = erros;
      if (t) trabalhando++;
      e.sit = !roboLigado ? "desligada" : t ? "rodando" : ult && (ult.status === "erro" || erros > 0) ? "erro" : "parada";
      e.feitasHoje = hoje.filter((x) => filaDaTarefa(x) === b.fila && SMS.terminou(x)).length;

      const L = e.lista;
      if (e.sit === "rodando") {
        L.selo.className = "status rodando"; L.selo.textContent = "Trabalhando";
        const p = t.progresso;
        L.barra.style.width = p && p.total ? Math.round((100 * p.atual) / p.total) + "%" : "6%";
      } else if (e.sit === "desligada") { L.selo.className = "status erro"; L.selo.textContent = "Desligado"; }
      else if (e.sit === "erro") { L.selo.className = "status " + (ult.status === "erro" ? "erro" : "cancelada"); L.selo.textContent = ult.status === "erro" ? "Erro" : "Com pendência"; }
      else { L.selo.className = "status concluida"; L.selo.textContent = "Livre"; }
      L.barraCaixa.hidden = e.sit !== "rodando";

      // no mapa só existem três jeitos: trabalhando na mesa, livre passeando, ou dormindo no sofá
      mapa.mesas[b.fila].setAttribute("class", "obs-mesa-g obs-cor " + (e.sit === "rodando" ? "rodando" : roboLigado ? "parada" : "desligada"));
      if (livre(e)) passear(e);
      else { clearTimeout(e.tPasseio); mover(e, e.sit === "desligada" ? b.sofa : b.mesa); }
      if (!e.p.indo) pose(e);
      falar(e);
    }
    // vizinhos de mesa falando ao mesmo tempo: um balão embaixo, o seguinte em cima, para nenhum tapar o outro
    let emBaixo = false;
    for (const b of BANCADAS) {
      const e = est[b.fila], fala = e.sit === "rodando";
      const alto = fala && emBaixo;
      e.p.rot.classList.toggle("alto", alto);
      emBaixo = fala && !alto;
    }

    // recepção: um envelope por tarefa esperando, com o lacre na cor da fila dela (o da vez está com o robô)
    const n = pendentes.length;
    pegar(false);
    mapa.conta.textContent = n ? `${n} esperando` : "Sem fila";
    mapa.conta.classList.toggle("tem", n > 0);
    const espera = n ? SMS.haQuanto(pendentes[0].criado_em) : "";
    $("#obs-entrada").replaceChildren(
      el("b", { text: "Mesa de entrada" }),
      el("span", { class: "obs-passo", text: !n ? "Nenhuma tarefa esperando."
        : `${n} ${n === 1 ? "tarefa espera" : "tarefas esperam"} a vez` + (espera === "agora" ? "." : `, a mais antiga ${espera}.`) }),
      n ? el("ul", { class: "obs-espera" }, ...pendentes.slice(0, 5).map((t) => el("li", { dataset: { fila: filaDaTarefa(t) }, text: curto(t) })),
        n > 5 ? el("li", { class: "mais", text: `e mais ${n - 5}` }) : null) : null);

    const feitas = hoje.filter((t) => t.status === "concluida").length;
    const comErro = hoje.filter((t) => t.status === "erro").length;
    // só mexe nos chips quando algum número muda (o leitor de tela lê de novo a cada troca)
    const chave = [sistemaTxt, trabalhando, n, feitas, comErro].join("|");
    if (chave !== chipsAgora) $("#obs-chips").replaceChildren(
      chip("Automático", sistemaTxt),
      chip("Trabalhando", trabalhando, trabalhando ? "ok" : ""),
      chip("Na fila", n, n ? "atencao" : ""),
      chip("Concluídas hoje", feitas),
      chip("Com erro hoje", comErro, comErro ? "erro" : ""),
    );
    chipsAgora = chave;
    // ninguém escolheu uma fila: mostra a que está trabalhando; quando termina, fica na tela até outra começar
    if (!escolheu && !(abertaAgora && est[abertaAgora].tarefa)) {
      const viva = BANCADAS.find((b) => est[b.fila].tarefa);
      if (viva) abertaAgora = viva.fila;
    }
    if (abertaAgora) abrirDetalhe(abertaAgora, true);
  }
  let chipsAgora = "";
  const chip = (k, v, c) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }));

  // ---------------------------------------------------------------- detalhe de uma fila
  let escolheu = false;        // a pessoa clicou numa fila (ou fechou o andamento): para de trocar sozinho
  function abrirDetalhe(fila, manter) {
    const b = BANCADAS.find((x) => x.fila === fila);
    const e = est[fila];
    if (abertaAgora === fila && !manter) return fecharDetalhe();
    if (!manter) escolheu = true;
    abertaAgora = fila;
    for (const x of BANCADAS) { est[x.fila].lista.item.setAttribute("aria-pressed", String(x.fila === fila)); marcar(est[x.fila]); }
    const t = e.tarefa || ultimaDaFila(fila);
    $("#obs-detalhe").hidden = false;
    $("#obs-detalhe-tit").textContent = "Fila " + b.nome;
    $("#obs-detalhe-faz").textContent = b.faz;
    $("#obs-ir").hidden = !t;
    if (t) $("#obs-ir").href = "#tarefa=" + encodeURIComponent(t.id);    // o acompanhamento.js abre o resultado
    $("#obs-detalhe-vazio").hidden = !!t;
    $("#obs-detalhe-vazio").textContent = "Nenhuma tarefa desta fila hoje.";
    $("#obs-detalhe-quadro").hidden = !t;
    if (t && seguindo !== t.id) { seguindo = t.id; quadroDetalhe.seguir(t); }
    if (!manter) $("#obs-detalhe").scrollIntoView({ behavior: SEM_MOVIMENTO.matches ? "auto" : "smooth", block: "nearest" });
  }
  function fecharDetalhe() {
    const era = est[abertaAgora];
    escolheu = true;
    abertaAgora = null;
    seguindo = null;
    quadroDetalhe.esconder();
    $("#obs-detalhe").hidden = true;
    for (const x of BANCADAS) { est[x.fila].lista.item.setAttribute("aria-pressed", "false"); marcar(est[x.fila]); }
    if (era) era.lista.item.focus({ preventScroll: true });   // o botão Fechar sumiu: o foco volta para o card
  }

  // ---------------------------------------------------------------- o registro ao vivo (o que cada pessoa diz)
  const vistos = new Set();
  const buscando = new Set();
  /** Uma linha do registro do robô: vira o balão e o card da pessoa. */
  function logDoRobo(l) {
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
          logDoRobo(l);
        });
      }
      return;
    }
    vistos.add(l.id);
    if (vistos.size > 3000) vistos.delete(vistos.values().next().value);   // esquece só a mais antiga
    const e = est[filaDaTarefa(t)];
    const p = SMS.traduzirLog(l.linha);
    if (!p || !p.texto) return;
    // guardado por tarefa: a 1ª linha pode chegar antes de a fila saber que a tarefa é dela
    // "[3/85] Fulano – curso": o número vira o contador, e o passo fica só com o nome
    const num = /^\[(\d+)\/(\d+)\]\s*/.exec(p.texto);
    passos.set(l.tarefa_id, p.tipo === "contador" ? { ...passos.get(l.tarefa_id), contador: p.texto }
      : { passo: num ? p.texto.slice(num[0].length) : p.texto, contador: num ? `${num[1]} de ${num[2]}` : "" });
    if (e && e.tarefa && e.tarefa.id === l.tarefa_id) falar(e);
  }
  /** Ao abrir a tela (ou voltar para a aba), pega as últimas linhas das tarefas rodando: os balões já nascem com conteúdo. */
  async function logsRecentes() {
    const ler = () => sb.from("tarefa_logs").select("id,tarefa_id,em,linha");
    // cada tarefa rodando tem a sua leitura: numa só, a que escreve mais ocuparia o limite e as outras ficariam sem passo
    const leituras = [...porId.values()].filter((t) => t.status === "rodando").map((t) => ler().eq("tarefa_id", t.id).order("id", { ascending: false }).limit(40));
    const linhas = (await Promise.all(leituras)).flatMap((r) => r.data || []);
    linhas.sort((a, b) => new Date(a.em) - new Date(b.em) || a.id - b.id);
    for (const l of linhas) logDoRobo(l);
  }

  // ---------------------------------------------------------------- início
  /** opcoes.resumo(tarefa): os números do resultado, os mesmos do detalhe da tarefa. */
  async function iniciar(opcoes) {
    mapa = montarMapa($("#obs-mapa"));
    for (const b of BANCADAS) est[b.fila] = { b, p: montarPessoa(b), lista: montarItem(b), tarefa: null };
    quadroDetalhe = SMS.QuadroTarefa($("#obs-detalhe-quadro"), opcoes);
    $("#obs-fechar").addEventListener("click", fecharDetalhe);

    SMS.vigiarRobo((info) => {
      roboLido = true;
      roboLigado = info.estado !== "desligado";
      roboInfo = info.r ? { visto_em: info.r.visto_em, filas: (info.r.info || {}).filas || {} } : null;
      pintar();
    });
    SMS.vigiarSistema((s) => {
      const estado = s.estado === "ligado" ? "ligado" : s.estado === "erro" ? "erro" : "desligado";
      mapa.tv.setAttribute("class", "c-tv " + estado);
      sistemaTxt = s.estado === "ligado" ? (s.v && s.v.so_conferir ? "só conferindo" : "ligado") : s.estado === "erro" ? "parou por erro" : "desligado";
      pintar();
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
      if (p.new) logDoRobo(p.new);
    }).subscribe();
    setInterval(carregar, 15000);
    // a aba ficou escondida (ou o computador dormiu): o que o tempo real perdeu entra na volta
    document.addEventListener("visibilitychange", async () => {
      if (document.hidden) return;
      await carregar();
      await logsRecentes();
    });
  }

  SMS.escritorio = { iniciar };
})();
