/* SMS Web – Observação: o escritório do robô, visto de cima, ao vivo.
 *
 * O robô trabalha em quatro filas ao mesmo tempo (robo_sms.py: REEF/Kemis, Automação, Portal: Vencidos e Faltando,
 * Portal: rotinas rápidas).
 * Cada fila é uma pessoa do escritório, cada uma com a sua cara, e o lugar onde ela está diz o que a fila faz:
 *   - na MESA, digitando  -> tem tarefa rodando (o balão mostra o passo, traduzido pelo comum.js);
 *   - PASSEANDO           -> livre: circula entre a copa e o sofá, trocando de lugar de tempos em tempos;
 *   - no SOFÁ, dormindo   -> o robô está desligado.
 * Erro e pendência da última tarefa não aparecem no mapa: ficam só no card da lista ao lado.
 * Quando a situação muda, a pessoa ANDA até o lugar novo pelos corredores e portas (um grafo de pontos, NOS/LIGA).
 * Na recepção, cada envelope no balcão é uma tarefa na fila de espera (tarefas.status = 'pendente').
 * Nada aqui pede nem cancela tarefa: a tela é só para olhar.
 *
 * O desenho: duas camadas <svg> do mesmo tamanho (fundo e frente) com as pessoas entre elas, para a mesa
 * ficar na frente das pernas de quem está sentado. Por cima, a camada dos balões e nomes, em HTML.
 */
(function () {
  "use strict";
  const { sb, el, $ } = SMS;
  const SVG = "http://www.w3.org/2000/svg";
  const W = 430, H = 300;          // tamanho do desenho (unidades = pixels da arte)
  const OX = 22, OY = 14;          // onde começa o prédio dentro do desenho (o resto é o jardim)
  const VELOCIDADE = 55;           // unidades por segundo quando alguém anda
  const SEM_MOVIMENTO = window.matchMedia("(prefers-reduced-motion: reduce)");

  // as mesmas filas do robô (robo_sms.py → Robo.FILAS e fila_da_tarefa)
  const ACOES_PENDENCIAS = new Set(["vencidos", "faltando"]);
  const ACOES_PORTAL = new Set(["a_vencer", "declaracoes", "sem_emissor", "sem_restricao"]);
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
      faz: "A vencer 30/90 dias, declarações, documentos sem emissor e sem restrição." },
  ];
  const NOME_FILA = Object.fromEntries(BANCADAS.map((b) => [b.fila, b.nome]));

  // nome curto da tarefa, para caber no balão e na lista (o nome inteiro fica no Acompanhamento)
  const CURTO = {
    "reef/buscar": "Busca da REEF no VLP", "reef/regerar": "Ajuste do formulário", "reef/enviar": "E-mail da REEF e lançamento",
    "reef/lancar": "Lançamento no VLP", "reef/kemis": "Normativas do Kemis", "reef/cobrar": "Prazo e mensagem no app",
    "automacao/ler_arquivos": "Leitura de PDFs (OCR)", "automacao/anexar": "Certificados para o VLP",
    "automacao/procurar_sp": "Busca no SharePoint", "automacao/executar": "Externos para o VLP",
    "automacao/ativos": "Ativos sem CBSP/T-HUET", "automacao/vencidos": "Vencidos do portal",
    "automacao/a_vencer": "A vencer 30/90 dias", "automacao/declaracoes": "Declarações para definitivo",
    "automacao/sem_restricao": "Documentos sem restrição", "automacao/faltando": "Faltando no cadastro",
    "automacao/sem_emissor": "Documentos sem emissor",
  };
  const curto = (t) => CURTO[`${t.sistema}/${t.acao}`] || SMS.nomeAcao(t);

  // ---------------------------------------------------------------- as pessoas, em pixel (de frente)
  // Um caractere por quadradinho; "." é vazio. H cabelo, S pele, s sombra da pele, E olho, T roupa, t sombra da roupa,
  // W gola, P calça, B sapato, G óculos, A fone, L/R mãos (separadas para digitarem).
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
      "...PPPPPPPP...",
      "...PPPPPPPP...",
      "...PPP..PPP...",
      "...PPP..PPP...",
      "...BBB..BBB...",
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
      "...PPPPPPPP...",
      "...PPPPPPPP...",
      "...PPP..PPP...",
      "...PPP..PPP...",
      "...BBB..BBB...",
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
      "...PPPPPPPP...",
      "...PPPPPPPP...",
      "...PPP..PPP...",
      "...PPP..PPP...",
      "...BBB..BBB...",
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
      "...PPPPPPPP...",
      "...PPPPPPPP...",
      "...PPP..PPP...",
      "...PPP..PPP...",
      "...BBB..BBB...",
    ],
  };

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
  const planta = (x, y) => [[x + 3, y + 10, 6, 6, "vaso"], [x + 3, y + 10, 6, 1, "vaso-2"], [x, y + 1, 12, 9, "planta"],
    [x + 4, y - 2, 4, 3, "planta"], [x + 2, y + 2, 4, 3, "planta-clara"], [x + 7, y + 5, 4, 3, "planta-2"]];
  const arvore = (x, y) => [[x + 2, y + 19, 12, 2, "sombra"], [x + 6, y + 12, 4, 7, "tronco"], [x, y + 2, 16, 11, "arvore"],
    [x + 2, y, 12, 2, "arvore"], [x + 9, y + 7, 5, 4, "arvore-2"], [x + 3, y + 3, 5, 3, "arvore-clara"]];
  const cadeira = (dx) => [[dx + 17, 98, 16, 14, "cadeira"], [dx + 18, 99, 14, 2, "cadeira-2"]];
  // mesa de trabalho: tampo, monitor (de costas, com a beirada da tela acesa), teclado, papéis e caneca
  const mesa = (dx) => [[dx, 118, 50, 15, "madeira-mesa"], [dx, 118, 50, 1, "madeira-clara"], [dx, 133, 50, 5, "madeira-mesa-2"],
    [dx + 4, 104, 13, 14, "monitor"], [dx + 5, 105, 11, 1, "monitor-2"], [dx + 9, 118, 3, 3, "monitor"], [dx + 6, 120, 9, 2, "monitor"],
    [dx + 16, 105, 1, 11, "tela"], [dx + 12, 115, 2, 1, "led"], [dx + 19, 120, 13, 3, "teclado"],
    [dx + 36, 121, 10, 8, "papel"], [dx + 37, 123, 7, 1, "papel-sombra"], [dx + 37, 125, 6, 1, "papel-sombra"], [dx + 40, 119, 4, 4, "caneca"]];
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
    // Operações: janelas, relógio, estante e cadeiras
    ...janela(30), ...janela(64), ...janela(156),
    [100, 23, 10, 10, "moldura-escura"], [101, 24, 8, 8, "branco"], [104, 25, 2, 4, "tinta"], [104, 28, 4, 1, "tinta"],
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
    // Recepção: placa do SMS, cadeira da recepção, cadeiras de espera e tapete da porta
    [96, 158, 56, 8, "marca"], [96, 165, 56, 1, "vermelho"],
    [112, 182, 14, 12, "cadeira"], [113, 183, 12, 2, "cadeira-2"],
    [204, 184, 16, 14, "sofa"], [218, 184, 2, 14, "sofa-2"], [204, 206, 16, 14, "sofa"], [218, 206, 2, 14, "sofa-2"],
    [100, 236, 36, 12, "tapete-porta"],
    // Descanso: quadro, sofá, tapete, mesinha e bebedouro
    [292, 158, 26, 8, "moldura"], [293, 159, 24, 6, "arte-2"],
    [246, 168, 96, 12, "sofa-2"], [250, 180, 88, 12, "sofa"], [279, 180, 1, 12, "sofa-2"], [308, 180, 1, 12, "sofa-2"],
    [244, 206, 120, 38, "tapete-borda"], [247, 209, 114, 32, "tapete"],
    [272, 216, 44, 12, "madeira-mesa"], [272, 228, 44, 3, "madeira-mesa-2"], [288, 219, 4, 4, "branco"], [300, 220, 8, 5, "livro-2"],
    [368, 204, 10, 8, "vidro"], [368, 212, 10, 12, "geladeira"], [370, 224, 6, 2, "sombra"],
  ];
  // tudo o que fica NA FRENTE das pessoas (fora as mesas de trabalho, que mudam de cor)
  const FRENTE = [
    // mesa da copa
    [290, 96, 60, 16, "madeira-mesa"], [290, 96, 60, 1, "madeira-clara"], [290, 112, 60, 4, "madeira-mesa-2"],
    [304, 100, 4, 4, "branco"], [332, 101, 4, 4, "caneca"], [316, 102, 8, 5, "papel"],
    // braços e frente do sofá
    [246, 174, 6, 24, "sofa-2"], [336, 174, 6, 24, "sofa-2"], [246, 192, 96, 6, "sofa-2"],
    // balcão da recepção, com o computador
    [150, 188, 12, 9, "monitor"], [154, 197, 4, 2, "monitor"],
    [70, 196, 100, 14, "balcao-recep"], [70, 196, 100, 1, "madeira-clara"], [70, 210, 100, 6, "madeira-mesa-2"],
    // plantas
    ...planta(236, 128), ...planta(24, 232), ...planta(186, 232),
  ];
  const ARVORES = [[3, 40], [2, 110], [4, 180], [2, 246], [411, 50], [412, 120], [410, 190], [412, 252],
    [24, 279], [64, 281], [176, 280], [230, 279], [290, 281], [350, 280], [396, 279]];
  const SALAS = [["Operações", 124, 19], ["Copa", 306, 19], ["Recepção", 124, 153], ["Descanso", 292, 153]];
  const pct = (x, y) => [((OX + x) / W) * 100 + "%", ((OY + y) / H) * 100 + "%"];

  function montarMapa(caixa) {
    const defs = no("defs", {},
      padrao("grama", 10, 10, [[0, 0, 10, 10, "grama"], [2, 3, 1, 1, "grama-2"], [7, 7, 1, 1, "grama-2"], [6, 1, 1, 1, "grama-3"]]),
      padrao("madeira", 24, 16, [[0, 0, 24, 16, "madeira"], [0, 7, 24, 1, "madeira-2"], [0, 15, 24, 1, "madeira-2"], [0, 0, 1, 7, "madeira-2"], [12, 8, 1, 7, "madeira-2"]]),
      padrao("azulejo", 16, 16, [[0, 0, 16, 16, "azulejo"], [0, 0, 8, 8, "azulejo-2"], [8, 8, 8, 8, "azulejo-2"]]),
      padrao("piso", 16, 16, [[0, 0, 16, 16, "piso"], [15, 0, 1, 16, "piso-2"], [0, 15, 16, 1, "piso-2"]]),
      padrao("carpete", 6, 6, [[0, 0, 6, 6, "carpete"], [2, 2, 1, 1, "carpete-2"]]),
      padrao("pedra", 12, 8, [[0, 0, 12, 8, "pedra"], [0, 7, 12, 1, "pedra-2"], [5, 0, 1, 7, "pedra-2"]]));
    const tv = q(116, 24, 32, 8, "c-tv");
    const fundo = camada("obs-fundo", defs,
      no("rect", { x: 0, y: 0, width: W, height: H, fill: "url(#obs-p-grama)" }),
      chao(OX + 100, OY + 266, 36, H - OY - 266, "pedra"),
      ...ARVORES.flatMap(([x, y]) => qs(arvore(x, y))),
      no("g", { transform: `translate(${OX} ${OY})` },
        chao(22, 34, 204, 116, "madeira"), chao(232, 34, 148, 116, "azulejo"), chao(22, 168, 204, 82, "piso"), chao(232, 168, 148, 82, "carpete"),
        chao(226, 52, 6, 28, "madeira"), chao(352, 150, 28, 18, "azulejo"), chao(100, 250, 36, 6, "piso"),
        ...qs(FUNDO), tv));

    const mesas = {};
    const envelopes = no("g", {});
    const frenteG = no("g", { transform: `translate(${OX} ${OY})` });
    for (const [fila, dx] of Object.entries(MESAS)) { mesas[fila] = no("g", { class: "obs-mesa-g" }, ...qs(mesa(dx))); frenteG.append(mesas[fila]); }
    frenteG.append(...qs(FRENTE), envelopes);
    const frente = camada("obs-frente", frenteG);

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
    caixa.append(fundo, gente, frente, el("div", { class: "obs-escuro" }), rotulos);
    return { raiz: caixa, tv, mesas, envelopes, gente, rotulos, conta };
  }

  // ---------------------------------------------------------------- uma pessoa
  /** O boneco em <svg>. avatar = só cabeça e ombros, para a lista do lado. */
  function boneco(fila, avatar) {
    const mapa = PESSOAS[fila];
    const partes = [];
    mapa.forEach((linha, y) => {
      let x = 0;
      while (x < linha.length) {
        const c = linha[x];
        if (c === ".") { x++; continue; }
        let n = 1;
        while (linha[x + n] === c && c !== "L" && c !== "R") n++;
        partes.push(q(x, y, n, 1, "p-" + c));
        x += n;
      }
    });
    // pálpebras por cima dos olhos: piscam, e ficam fechadas quando a pessoa dorme
    mapa.forEach((linha, y) => [...linha].forEach((c, x) => { if (c === "E") partes.push(q(x, y, 1, 1, "p-palpebra")); }));
    return no("svg", { class: avatar ? "obs-avatar-svg" : "obs-boneco", viewBox: avatar ? "0 0 14 12" : "0 0 14 19",
      "shape-rendering": "crispEdges", "aria-hidden": "true", focusable: "false" }, ...partes);
  }

  function montarPessoa(b) {
    const corpo = el("div", { class: "obs-pessoa obs-cor", dataset: { fila: b.fila } });
    corpo.append(boneco(b.fila));
    const balao = el("span", { class: "obs-fala" });
    const tag = el("span", { class: "obs-tag", text: b.tag });
    tag.addEventListener("click", () => abrirDetalhe(b.fila));
    const rot = el("div", { class: "obs-pessoa obs-pessoa-rot obs-cor", dataset: { fila: b.fila } },
      balao, el("span", { class: "obs-zz" }, el("i", { text: "z" }), el("i", { text: "z" }), el("i", { text: "Z" })), tag);
    mapa.gente.append(corpo);
    mapa.rotulos.append(rot);
    return { corpo, rot, balao, no: null, indo: null, destino: null, rota: [], timer: null };
  }
  const partesDe = (p) => [p.corpo, p.rot];

  function colocar(p, n, dur) {
    const [x, y] = NOS[n];
    const [l, t] = pct(x, y);
    for (const a of partesDe(p)) {
      a.style.transitionDuration = dur + "s";
      a.style.left = l; a.style.top = t;
      a.style.zIndex = String(Math.round(y));     // quem está mais embaixo fica na frente
    }
  }
  /** Postura de quem chegou: digitando (e falando) na mesa, dormindo no sofá, ou só à vontade. */
  function pose(e) {
    const p = e.p, aqui = p.no;
    const trabalhando = aqui === e.b.mesa && e.sit === "rodando";
    for (const a of partesDe(p)) {
      a.classList.toggle("digitando", trabalhando);
      a.classList.toggle("falando", trabalhando);
      a.classList.toggle("dormindo", aqui === e.b.sofa && e.sit === "desligada");
    }
  }
  /** Quem está livre (sem tarefa, com ou sem erro na última) circula pela copa e pelo sofá, trocando de lugar de tempos em tempos. */
  function passear(e, trocar) {
    if (!trocar && LAZER[e.p.destino]) return;           // já está passeando: deixa como está
    clearTimeout(e.tPasseio);
    const ocupados = new Set(Object.values(est).filter((x) => x !== e).map((x) => x.p.destino));
    const opcoes = Object.keys(LAZER).filter((n) => !ocupados.has(n) && n !== e.p.destino);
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
    if (!n) { for (const a of partesDe(p)) a.classList.remove("andando"); pose(e); return; }
    const [x0, y0] = NOS[p.no], [x1, y1] = NOS[n];
    const dur = Math.max(0.12, Math.hypot(x1 - x0, y1 - y0) / VELOCIDADE);
    p.indo = n;
    for (const a of partesDe(p)) { a.classList.remove("digitando", "falando", "dormindo"); a.classList.add("andando"); }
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
    const passo = el("span", { class: "obs-passo" });
    const barra = el("i");
    const barraCaixa = el("span", { class: "obs-barra", hidden: true }, barra);
    const item = el("button", { class: "obs-item", type: "button", "aria-pressed": "false" },
      av, el("span", { class: "obs-item-txt" }, el("span", { class: "obs-item-cab" }, el("b", { text: b.nome }), selo), passo, barraCaixa));
    item.addEventListener("click", () => abrirDetalhe(b.fila));
    SMS.dica(item, b.faz);
    $("#obs-lista").append(el("li", {}, item));
    return { item, selo, passo, barra, barraCaixa };
  }

  // ---------------------------------------------------------------- estado que vem do banco
  let roboLigado = false, roboInfo = null, sistemaTxt = "…";
  let carregado = false;       // até a 1ª leitura das tarefas, ninguém aparece (senão todos nasceriam na copa e andariam)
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

  /** O que a pessoa "diz": no balão (só quem trabalha) e na lista do lado (sempre; erro e pendência aparecem só aqui). */
  function falar(e) {
    const t = e.tarefa, ult = e.ult;
    let txt;
    if (e.sit === "desligada") txt = "No sofá: o robô está desligado" + (roboInfo ? `, visto ${SMS.haQuanto(roboInfo.visto_em)}.` : ".");
    else if (e.sit === "rodando") txt = t.status === "pendente" ? "Pegou a tarefa, começando…"
      : (e.passo || "Começando: " + curto(t) + "…") + (e.contador ? ` (${e.contador})` : "");
    else if (e.sit === "erro") txt = ult.status === "erro" ? `Parou com erro: ${ult.erro || "veja o Acompanhamento"}.`
      : `Terminou ${curto(ult)}, mas ${e.erros} ${e.erros === 1 ? "colaborador deu" : "colaboradores deram"} erro.`;
    else {
      const onde = LAZER[e.p.destino] ? "Livre, " + LAZER[e.p.destino] : "Livre";
      txt = ult ? `${onde}. Última: ${curto(ult)}, ${SMS.hora(ult.terminado_em || ult.criado_em)}.` : `${onde}, esperando tarefa.`;
    }
    e.lista.passo.textContent = txt;
    e.p.balao.replaceChildren(el("b", { text: e.b.tag }), txt);
  }

  function pintar() {
    if (!carregado) return;
    mapa.raiz.classList.toggle("apagada", !roboLigado);
    let trabalhando = 0;
    for (const b of BANCADAS) {
      const e = est[b.fila];
      const t = tarefaDaFila(b.fila), ult = ultimaDaFila(b.fila);
      const erros = ult ? (ult.resumo || {}).erros || 0 : 0;
      e.tarefa = t; e.ult = ult; e.erros = erros;
      if (t) trabalhando++;
      e.sit = !roboLigado ? "desligada" : t ? "rodando" : ult && (ult.status === "erro" || erros > 0) ? "erro" : "parada";
      if (!t) { e.passo = ""; e.contador = ""; }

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
      mapa.mesas[b.fila].setAttribute("class", "obs-mesa-g " + (e.sit === "rodando" ? "rodando" : roboLigado ? "parada" : "desligada"));
      if (livre(e)) passear(e);
      else { clearTimeout(e.tPasseio); mover(e, e.sit === "desligada" ? b.sofa : b.mesa); }
      if (!e.p.indo) pose(e);
      falar(e);
    }

    // recepção: um envelope por tarefa esperando
    const n = pendentes.length;
    mapa.envelopes.replaceChildren(...pendentes.slice(0, 7).flatMap((t, i) => {
      const x = 76 + i * 9;
      return qs([[x, 199, 8, 6, "papel"], [x, 199, 8, 1, "papel-sombra"], [x + 3, 201, 2, 2, "lacre"]]);
    }));
    mapa.conta.textContent = n ? `${n} esperando` : "Sem fila";
    mapa.conta.classList.toggle("tem", n > 0);
    $("#obs-entrada").replaceChildren(
      el("b", { text: "Mesa de entrada" }),
      el("span", { class: "obs-passo", text: n ? `${n} ${n === 1 ? "tarefa espera" : "tarefas esperam"} a vez da fila.` : "Nenhuma tarefa esperando." }),
      n ? el("ul", { class: "obs-espera" }, ...pendentes.slice(0, 5).map((t) => el("li", { dataset: { fila: filaDaTarefa(t) }, text: curto(t) }))) : null);

    const feitas = hoje.filter((t) => t.status === "concluida").length;
    const comErro = hoje.filter((t) => t.status === "erro").length;
    $("#obs-chips").replaceChildren(
      chip("Automático", sistemaTxt),
      chip("Trabalhando", trabalhando, trabalhando ? "ok" : ""),
      chip("Na fila", n, n ? "atencao" : ""),
      chip("Concluídas hoje", feitas),
      chip("Com erro hoje", comErro, comErro ? "erro" : ""),
    );
    if (abertaAgora) abrirDetalhe(abertaAgora, true);
  }
  const chip = (k, v, c) => el("span", { class: "chip " + (c || "") }, k + ": ", el("b", { text: String(v) }));

  // ---------------------------------------------------------------- detalhe de uma fila
  function abrirDetalhe(fila, manter) {
    const b = BANCADAS.find((x) => x.fila === fila);
    const e = est[fila];
    if (abertaAgora === fila && !manter) return fecharDetalhe();
    abertaAgora = fila;
    for (const x of BANCADAS) est[x.fila].lista.item.setAttribute("aria-pressed", String(x.fila === fila));
    const t = e.tarefa || ultimaDaFila(fila);
    $("#obs-detalhe").hidden = false;
    $("#obs-detalhe-tit").textContent = "Fila " + b.nome;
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
    for (const x of BANCADAS) est[x.fila].lista.item.setAttribute("aria-pressed", "false");
  }

  // ---------------------------------------------------------------- atividade (o registro ao vivo)
  const MAX_FEED = 80;
  const vistos = new Set();
  const buscando = new Set();
  function anotar(fila, texto, tipo, em, nova) {
    const caixa = $("#obs-feed");
    $("#obs-feed-vazio").hidden = true;
    caixa.prepend(el("div", { class: "obs-linha " + (tipo || "") + (nova ? " nova" : ""), dataset: { fila } },
      el("span", { class: "obs-h", text: SMS.hora(em) }),
      el("span", { class: "obs-quem", text: NOME_FILA[fila] || fila }),
      el("span", { class: "obs-txt", text: texto })));
    while (caixa.children.length > MAX_FEED) caixa.lastElementChild.remove();
  }
  /** Uma linha do registro do robô: vira o balão da pessoa e entra na Atividade. */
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
    if (e && e.tarefa && e.tarefa.id === l.tarefa_id) {
      if (p.tipo === "contador") e.contador = p.texto;
      else { e.passo = p.texto; e.contador = ""; }
      falar(e);
    }
    const tipo = p.tipo === "erro" || p.tipo === "fim-erro" ? "erro" : p.tipo === "ok" || p.tipo === "fim" ? "ok" : "";
    if (p.tipo !== "contador") anotar(fila, p.texto, tipo, l.em, nova);
  }
  /** Ao abrir a tela, pega as últimas linhas das tarefas de hoje para a Atividade já nascer com conteúdo. */
  async function logsRecentes() {
    const tarefas = [...porId.values()].filter((t) => t.status === "rodando" || SMS.terminou(t))
      .sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em))).slice(0, 12);
    if (!tarefas.length) return;
    const { data } = await sb.from("tarefa_logs").select("id,tarefa_id,em,linha").in("tarefa_id", tarefas.map((t) => t.id))
      .order("id", { ascending: false }).limit(120);
    for (const l of (data || []).slice().reverse()) logDoRobo(l, false);
  }

  // ---------------------------------------------------------------- início
  async function iniciar() {
    if (!(await SMS.iniciarPagina("observacao"))) return;
    mapa = montarMapa($("#obs-mapa"));
    for (const b of BANCADAS) est[b.fila] = { b, p: montarPessoa(b), lista: montarItem(b), tarefa: null, passo: "", contador: "" };
    quadroDetalhe = SMS.QuadroTarefa($("#obs-detalhe-quadro"));
    $("#obs-fechar").addEventListener("click", fecharDetalhe);

    SMS.vigiarRobo((info) => {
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
      if (p.new) logDoRobo(p.new, true);
    }).subscribe();
    setInterval(carregar, 15000);
  }

  iniciar();
})();
