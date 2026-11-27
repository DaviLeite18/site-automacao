"""
SMS Web – confere os tokens de design (web/assets/css/tokens.css e app.css).

Uso (na pasta SMS_Web):   python web\\ferramentas\\validar_tokens.py
                          python web\\ferramentas\\validar_tokens.py <pasta do css>

O que confere (regras em DESIGN.md):
  1. app.css sem valor cru: cor hex, rgb()/rgba(), px de 2+ dígitos logo após ":" ou rem (os @media são liberados).
  2. app.css não lê primitivo de cor (--marinho-*, --cinza-*...): só semânticos e de componente.
  3. tokens.css: primitivos não apontam para outros tokens; semânticos e componentes sem hex;
     componentes não leem primitivo de cor (exceto dentro de color-mix).
  4. Todo var(--x) usado está definido.
  Só avisa (não reprova): tokens definidos e nunca usados.

Sai com código 1 se achar problema (dá para usar antes de publicar).
"""
import pathlib
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

PASTA = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / "assets" / "css"
PRIM_COR = r"(marinho|nevoa|aco|cobalto|cinza|vermelho-\d|verde-\d|ambar)"
DEF = r"(--[\w-]+)\s*:"


def sem_comentarios(texto):
    return re.sub(r"/\*.*?\*/", "", texto, flags=re.S)


def main():
    tokens = (PASTA / "tokens.css").read_text(encoding="utf-8")
    app = (PASTA / "app.css").read_text(encoding="utf-8")
    t, a = sem_comentarios(tokens), sem_comentarios(app)
    problemas = []

    # 1 e 2. app.css
    for n, linha in enumerate(app.splitlines(), 1):
        l = re.sub(r"/\*.*?\*/", "", linha)
        if l.strip().startswith("@media"):
            continue
        for nome, rx in [("hex", r"#([0-9A-Fa-f]{3}){1,2}\b"), ("rgb", r"rgba?\s*\("),
                         ("px", r":\s*(\d{2,})px"), ("rem", r":\s*\d+\.?\d*rem")]:
            for m in re.finditer(rx, l):
                problemas.append(f"app.css:{n} valor cru ({nome}) {m.group(0)!r}: {l.strip()[:90]}")
        if re.search(r"var\(--" + PRIM_COR, l):
            problemas.append(f"app.css:{n} usa primitivo de cor: {l.strip()[:90]}")

    # 3. camadas do tokens.css (seções marcadas "/* ===... 1. / 2 / 3. ")
    for bloco in re.split(r"/\* =+ ", tokens)[1:]:
        titulo = bloco.split("*/")[0].strip()
        corpo = sem_comentarios(bloco)
        if titulo.startswith("1."):
            if re.search(r"var\(--", corpo):
                problemas.append(f"tokens.css [{titulo}] primitivo apontando para outro token")
        elif titulo.startswith("2") or titulo.startswith("3."):
            for m in re.finditer(r"#([0-9A-Fa-f]{3}){1,2}\b", corpo):
                problemas.append(f"tokens.css [{titulo}] cor crua {m.group(0)}")
            if titulo.startswith("3."):
                for linha in corpo.splitlines():
                    if re.search(r"var\(--" + PRIM_COR, linha) and "color-mix" not in linha:
                        problemas.append(f"tokens.css [{titulo}] componente lendo primitivo de cor: {linha.strip()}")

    # 4. tokens indefinidos
    definidos = set(re.findall(DEF, t)) | set(re.findall(DEF, a))
    for arq, txt in [("tokens.css", t), ("app.css", a)]:
        for v in sorted(set(re.findall(r"var\((--[\w-]+)", txt)) - definidos):
            problemas.append(f"{arq}: token indefinido {v}")

    usados = set(re.findall(r"var\((--[\w-]+)", t + a))
    nao_usados = sorted(set(re.findall(DEF, t)) - usados)

    print("\n".join(problemas) if problemas else "OK: nenhum valor cru, nenhuma quebra de camada, nenhum token indefinido.")
    print(f"\nTokens definidos: {len(set(re.findall(DEF, t)))}")
    if nao_usados:
        print(f"Definidos e não usados ({len(nao_usados)}): {' '.join(nao_usados)}")
    return 1 if problemas else 0


if __name__ == "__main__":
    sys.exit(main())
