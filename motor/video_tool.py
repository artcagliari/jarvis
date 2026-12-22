"""Ferramenta video do Jarvis: narração (Kokoro), legenda animada (Whisper + Pillow), quadros/PDF (render do app)
e montagem de vídeo sem pessoa a partir de um roteiro JSON. Tudo local; saídas só em ~/Documents/Jarvis/Marketing."""
import json, os, shutil, subprocess, sys, tempfile, urllib.request, urllib.error
from pathlib import Path

MOTOR = Path(__file__).resolve().parent
MKT = Path(os.path.expanduser(os.environ.get("JARVIS_HOME", "~/Documents/Jarvis"))) / "Marketing"
FF = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
FONTE = next((f for f in ("/System/Library/Fonts/Supplemental/Arial Black.ttf", "/System/Library/Fonts/Supplemental/Impact.ttf",
                          "/System/Library/Fonts/Supplemental/Arial Bold.ttf") if os.path.exists(f)), None)
FORMATOS = {"9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350), "16:9": (1920, 1080)}
VOZES = {"pf_dora": "feminina (Dora)", "pm_alex": "masculina (Alex)", "pm_santa": "masculina grave (Santa)"}
CORES = {"amarelo": (255, 214, 0), "verde": (60, 230, 120), "rosa": (255, 70, 160), "azul": (70, 170, 255), "branco": (255, 255, 255)}
FPS = 30
AJUDA = """Uso (todas as saídas ficam em ~/Documents/Jarvis/Marketing):
  video vozes
  video narrar --texto "texto" --saida pasta/fala.wav [--voz pf_dora|pm_alex|pm_santa] [--vel 1.0]
  video quadro --html pasta/cena.html --saida pasta/cena.png [--formato 9:16|1:1|4:5|16:9]
  video pdf --html pasta/ebook.html --saida pasta/ebook.pdf
  video legendar entrada.mp4 --saida pasta/legendado.mp4 [--cor amarelo|verde|rosa|azul|branco] [--posicao baixo|meio]
  video montar pasta/roteiro.json          (vídeo simples: telas/imagens + narração + legenda)
  video remotion pasta/roteiro.json        (vídeo ANIMADO no estilo Teaser/Átrio; veja _modelos/teaser-exemplo.json; "composicao": "Promo" usa o estilo antigo)
  video remotion-render Composicao --props pasta/props.json --saida pasta/x.mp4   (composição própria em ~/Documents/Jarvis/Remotion/src)"""


def erro(msg):
    sys.exit(msg)


def saida(p):
    out = Path(os.path.expanduser(p))
    out = (MKT / out) if not out.is_absolute() else out
    out.parent.mkdir(parents=True, exist_ok=True)
    if not str(out.parent.resolve()).startswith(str(MKT.resolve())):
        erro("A saída precisa ficar em ~/Documents/Jarvis/Marketing.")
    if out.exists():
        erro(f"Já existe {out}: escolha outro nome (eu não sobrescrevo).")
    return out


def entrada(p, base=None):
    f = Path(os.path.expanduser(p))
    if not f.is_absolute():
        f = (base or MKT) / f
    if not f.is_file():
        erro(f"Arquivo não existe: {f}")
    if not str(f.resolve()).startswith(str(Path.home().resolve())):
        erro("Só uso arquivos da pasta do Arthur.")
    return f


def ff(*args):
    r = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], capture_output=True, text=True)
    if r.returncode:
        erro("ffmpeg falhou: " + r.stderr.strip()[-800:])


def opt(a, nome, padrao=None):
    return a[a.index(nome) + 1] if nome in a and a.index(nome) + 1 < len(a) else padrao


# ---------------------------------------------------------------- voz
_k = None


def kokoro():
    global _k
    if _k is None:
        from kokoro_onnx import Kokoro
        _k = Kokoro(str(MOTOR / "models/kokoro-v1.0.int8.onnx"), str(MOTOR / "models/voices-v1.0.bin"))
    return _k


def falar(texto, voz="pf_dora", vel=1.0):
    if voz not in VOZES:
        erro(f"Voz desconhecida: {voz}. Use: {', '.join(VOZES)}")
    samples, sr = kokoro().create(texto, voice=voz, speed=float(vel), lang="pt-br")
    return samples, sr


# ---------------------------------------------------------------- render (app Jarvis)
def render(html, out, w, h, tipo="png"):
    try:
        tok = open(Path.home() / "Library/Application Support/Jarvis/whatsapp.token").read().strip()
    except OSError:
        erro("O Jarvis precisa estar aberto para desenhar quadros e PDFs.")
    req = urllib.request.Request("http://127.0.0.1:8767/render", method="POST",
                                 data=json.dumps({"html": str(html), "saida": str(out), "tipo": tipo, "largura": w, "altura": h}).encode(),
                                 headers={"x-jarvis-token": tok, "content-type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        erro(json.load(e).get("erro", str(e)))
    except urllib.error.URLError:
        erro("O Jarvis precisa estar aberto para desenhar quadros e PDFs.")


# ---------------------------------------------------------------- legenda
def palavras(audio):
    from faster_whisper import WhisperModel
    m = WhisperModel("small", device="cpu", compute_type="int8")
    segs, _ = m.transcribe(str(audio), language="pt", word_timestamps=True, vad_filter=True)
    out = []
    for s in segs:
        for w in s.words or []:
            t = w.word.strip()
            if t:
                out.append((t, w.start, w.end))
    return out


def alinhar(ws, texto):
    """Troca as palavras transcritas pelas do roteiro (nomes como Claude e Kokoro saem certos), mantendo os tempos."""
    import difflib, re
    ref = texto.replace("*", "").split()
    if not ref or not ws:
        return ws
    n = lambda w: re.sub(r"[^\w]", "", w.lower())
    out = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [n(t) for t, _, _ in ws], [n(t) for t in ref], autojunk=False).get_opcodes():
        if op == "equal" or (op == "replace" and i2 - i1 == j2 - j1):
            out += [(ref[j1 + k], ws[i1 + k][1], ws[i1 + k][2]) for k in range(i2 - i1)]
        elif op == "replace":
            a, b, q = ws[i1][1], ws[i2 - 1][2], j2 - j1
            out += [(ref[j1 + k], a + (b - a) * k / q, a + (b - a) * (k + 1) / q) for k in range(q)]
    return out


def blocos(ws, max_pal=3, max_chars=18):
    grupos, g = [], []
    for w in ws:
        if g and (len(g) >= max_pal or len(" ".join(x[0] for x in g + [w])) > max_chars or w[1] - g[-1][2] > 0.6):
            grupos.append(g); g = []
        g.append(w)
        if w[0][-1:] in ".!?,;:":
            grupos.append(g); g = []
    if g:
        grupos.append(g)
    return grupos


def quadro_legenda(grupo, ativa, W, H, cor, posicao, pasta, n):
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    tam = int(W * 0.085)
    fnt = ImageFont.truetype(FONTE, tam) if FONTE else ImageFont.load_default()
    textos = [w[0].upper().rstrip(",.;:") or w[0].upper() for w in grupo]
    esp = d.textlength(" ", font=fnt)
    larg = [d.textlength(t, font=fnt) for t in textos]
    # quebra em linhas que caibam em 88% da largura
    linhas, l, lw = [], [], 0
    for i, wd in enumerate(larg):
        if l and lw + esp + wd > W * 0.88:
            linhas.append(l); l, lw = [], 0
        lw += (esp if l else 0) + wd; l.append(i)
    if l:
        linhas.append(l)
    alt_l = int(tam * 1.18)
    y0 = int(H * (0.62 if posicao == "meio" else 0.78)) - alt_l * len(linhas) // 2
    for li, idx in enumerate(linhas):
        total = sum(larg[i] for i in idx) + esp * (len(idx) - 1)
        x = (W - total) / 2
        for i in idx:
            c = cor if i == ativa else (255, 255, 255)
            d.text((x, y0 + li * alt_l), textos[i], font=fnt, fill=c + (255,), stroke_width=max(6, tam // 11), stroke_fill=(0, 0, 0, 255))
            x += larg[i] + esp
    f = pasta / f"leg{n:05d}.png"
    img.save(f)
    return f


def faixa_legenda(audio, W, H, dur, cor="amarelo", posicao="baixo", texto=""):
    """Gera um vídeo transparente (mov/png) com a legenda palavra por palavra, do tamanho do vídeo.
    Com o texto do roteiro, a legenda usa as palavras dele (sem erro de transcrição) e só os tempos do áudio."""
    from PIL import Image
    ws = palavras(audio)
    if texto:
        ws = alinhar(ws, texto)
    tmp = Path(tempfile.mkdtemp(prefix="leg", dir=MKT / ".tmp"))
    vazio = tmp / "vazio.png"
    Image.new("RGBA", (W, H), (0, 0, 0, 0)).save(vazio)
    rgb = CORES.get(cor, CORES["amarelo"])
    lista, t, n = [], 0.0, 0
    for g in blocos(ws):
        for i, w in enumerate(g):
            ini = max(w[1], t)
            fim = g[i + 1][1] if i + 1 < len(g) else w[2] + 0.12
            if ini > t + 0.01:
                lista.append((vazio, ini - t))
            if fim - ini > 0.02:
                lista.append((quadro_legenda(g, i, W, H, rgb, posicao, tmp, n), fim - ini)); n += 1
                t = fim
            else:
                t = ini
    if dur > t:
        lista.append((vazio, dur - t))
    conc = tmp / "lista.txt"
    conc.write_text("".join(f"file '{f}'\nduration {d:.3f}\n" for f, d in lista) + f"file '{lista[-1][0]}'\n")
    out = tmp / "legenda.mov"
    ff("-f", "concat", "-safe", "0", "-i", conc, "-vf", f"fps={FPS},format=rgba", "-c:v", "png", "-t", f"{dur:.3f}", out)
    srt = "".join(f"{k+1}\n{ts(g[0][1])} --> {ts(g[-1][2])}\n{' '.join(w[0] for w in g)}\n\n" for k, g in enumerate(blocos(ws)))
    return out, srt, tmp


def ts(s):
    h, r = divmod(s, 3600); m, r = divmod(r, 60)
    return f"{int(h):02d}:{int(m):02d}:{int(r):02d},{int((r % 1) * 1000):03d}"


def duracao(f):
    r = subprocess.run([FF.replace("ffmpeg", "ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def tamanho(f):
    r = subprocess.run([FF.replace("ffmpeg", "ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(f)], capture_output=True, text=True)
    w, h = r.stdout.strip().split(",")[:2]
    return int(w), int(h)


def queimar(video, audio, out, cor, posicao, texto=""):
    W, H = tamanho(video)
    dur = duracao(video)
    faixa, srt, tmp = faixa_legenda(audio, W, H, dur, cor, posicao, texto)
    ff("-i", video, "-i", faixa, "-filter_complex", "[0:v][1:v]overlay=0:0:format=auto,format=yuv420p[v]", "-map", "[v]", "-map", "0:a?",
       "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out)
    trab = Path(out).parent / ".trabalho"  # a .srt é material de trabalho: fica escondida, fora do Estúdio
    trab.mkdir(exist_ok=True)
    (trab / (Path(out).stem + ".srt")).write_text(srt)
    shutil.rmtree(tmp, ignore_errors=True)


# ---------------------------------------------------------------- montagem
def cena_visual(c, base, W, H, dur, tmp, i):
    out = tmp / f"cena{i:03d}.mp4"
    frames = max(1, int(round(dur * FPS)))
    cover = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
    if c.get("html"):
        png = tmp / f"cena{i:03d}.png"
        render(entrada(c["html"], base), png, W, H)
        c = {**c, "imagem": str(png)}
    if c.get("video"):
        ff("-stream_loop", "-1", "-i", entrada(c["video"], base), "-t", f"{dur:.3f}", "-an", "-vf", f"{cover},fps={FPS},format=yuv420p",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out)
        return out
    if c.get("imagem"):
        img = Path(c["imagem"]) if Path(c["imagem"]).is_absolute() and Path(c["imagem"]).exists() else entrada(c["imagem"], base)
        mov = c.get("movimento", "zoom-in")
        z = 0.10 / frames
        zp = {
            "zoom-in": f"z='min(1+{z:.6f}*on,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
            "zoom-out": f"z='max(1.10-{z:.6f}*on,1)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
            "pan": f"z=1.10:x='(iw-iw/zoom)*on/{frames}':y='ih/2-(ih/zoom/2)'",
            "pan-cima": f"z=1.10:x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-on/{frames})'",
        }.get(mov)
        vf = f"scale={W*2}:{H*2}:force_original_aspect_ratio=increase,crop={W*2}:{H*2},zoompan={zp}:d={frames}:s={W}x{H}:fps={FPS}" if zp else f"{cover},loop={frames}:1:0,fps={FPS}"
        ff("-loop", "1", "-i", img, "-frames:v", frames, "-vf", vf + ",format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out)
        return out
    cor = c.get("fundo", "#111111")
    ff("-f", "lavfi", "-i", f"color=c={cor}:s={W}x{H}:r={FPS}", "-frames:v", frames, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", out)
    return out


def montar(roteiro):
    import numpy as np, soundfile as sf
    rp = entrada(roteiro)
    base = rp.parent
    R = json.loads(rp.read_text())
    W, H = FORMATOS.get(R.get("formato", "9:16"), FORMATOS["9:16"])
    out = saida(R.get("saida") or str(rp.with_suffix(".mp4")))
    if not str(out).startswith("/"):
        out = MKT / out
    (MKT / ".tmp").mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="montar", dir=MKT / ".tmp"))
    voz, vel = R.get("voz", "pf_dora"), R.get("velocidade", 1.0)
    sr, trilha, cenas = 24000, [], []
    print(f"Montando {len(R['cenas'])} cenas em {W}x{H}…", flush=True)
    for i, c in enumerate(R["cenas"]):
        if c.get("fala"):
            s, sr = falar(c["fala"], c.get("voz", voz), c.get("velocidade", vel))
            s = np.asarray(s, dtype=np.float32)
        else:
            s = np.zeros(0, dtype=np.float32)
        dur = max(len(s) / sr + float(c.get("pausa", 0.25)), float(c.get("duracao", 0)) or 0, 1.0)
        s = np.concatenate([s, np.zeros(int(dur * sr) - len(s), dtype=np.float32)])
        trilha.append(s)
        cenas.append(cena_visual(c, base, W, H, dur, tmp, i))
        print(f"  cena {i+1}: {dur:.1f}s", flush=True)
    voz_wav = tmp / "voz.wav"
    sf.write(voz_wav, np.concatenate(trilha), sr)
    lista = tmp / "cenas.txt"
    lista.write_text("".join(f"file '{c}'\n" for c in cenas))
    so_video = tmp / "video.mp4"
    ff("-f", "concat", "-safe", "0", "-i", lista, "-c", "copy", so_video)
    total = duracao(voz_wav)
    mix = tmp / "mix.mp4"
    if R.get("musica"):
        vol = float(R.get("volume_musica", 0.12))
        ff("-i", so_video, "-i", voz_wav, "-stream_loop", "-1", "-i", entrada(R["musica"], base), "-filter_complex",
           f"[2:a]volume={vol},afade=t=out:st={max(total-1.5,0):.2f}:d=1.5[m];[1:a][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5[a]",
           "-map", "0:v", "-map", "[a]", "-t", f"{total:.3f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", mix)
    else:
        ff("-i", so_video, "-i", voz_wav, "-filter_complex", "[1:a]loudnorm=I=-14:TP=-1.5[a]", "-map", "0:v", "-map", "[a]",
           "-t", f"{total:.3f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", mix)
    if R.get("legenda", True) and any(c.get("fala") for c in R["cenas"]):
        print("  legendando…", flush=True)
        queimar(mix, voz_wav, out, R.get("cor_legenda", "amarelo"), R.get("posicao_legenda", "baixo"), " ".join(c.get("fala", "") for c in R["cenas"] if c.get("fala")))
    else:
        shutil.copy(mix, out)
    shutil.rmtree(tmp, ignore_errors=True)
    print(f"Pronto: {out} ({total:.1f}s). Aparece na aba Estúdio do Jarvis.")


# ---------------------------------------------------------------- Remotion (vídeo animado)
REM = Path.home() / "Documents/Jarvis/Remotion"


def remotion_bin():
    b = REM / "node_modules/.bin/remotion"
    if not b.exists():
        erro("O projeto Remotion não está instalado em ~/Documents/Jarvis/Remotion (rode npm install lá).")
    return b


def remotion_render(comp, props_file, out):
    env = {**os.environ, "PATH": "/usr/local/bin:/opt/homebrew/bin:" + os.environ.get("PATH", "")}
    r = subprocess.run([str(remotion_bin()), "render", "src/index.ts", comp, str(out), f"--props={props_file}", "--log=error",
                        "--timeout=120000", "--concurrency=2", "--codec=h264", "--crf=18"], cwd=REM, capture_output=True, text=True, env=env)
    if r.returncode or not Path(out).exists():
        erro("O Remotion falhou: " + (r.stderr or r.stdout).strip()[-1500:])


def remotion(roteiro):
    import time, numpy as np, soundfile as sf
    rp = entrada(roteiro)
    base = rp.parent
    R = json.loads(rp.read_text())
    out = saida(R.get("saida") or str(rp.with_suffix(".mp4")))
    job = f"jobs/{int(time.time())}"
    jd = REM / "public" / job
    jd.mkdir(parents=True, exist_ok=True)
    try:
        try:
            cfg = json.loads((Path.home() / "Documents/Jarvis/config.json").read_text())
        except Exception:
            cfg = {}
        voz, vel, sr = R.get("voz") or cfg.get("voice") or "pf_dora", R.get("velocidade") or cfg.get("voice_speed") or 1.0, 24000
        textos = []
        cenas, trilha = [], []
        print(f"Narrando {len(R['cenas'])} cenas…", flush=True)
        for i, c in enumerate(R["cenas"]):
            c = dict(c)
            if c.get("imagem"):
                f = entrada(c["imagem"], base)
                shutil.copy(f, jd / f"img{i}{f.suffix.lower()}")
                c["imagem"] = f"{job}/img{i}{f.suffix.lower()}"
            if c.get("video"):
                f = entrada(c["video"], base)
                shutil.copy(f, jd / f"vid{i}{f.suffix.lower()}")
                c["video"] = f"{job}/vid{i}{f.suffix.lower()}"
                c["vw"], c["vh"] = tamanho(f)
            fala = c.pop("fala", None)
            if fala:
                textos.append(fala)
                s, sr = falar(fala, c.pop("voz", voz), c.pop("velocidade", vel))
                s = np.asarray(s, dtype=np.float32)
                sf.write(jd / f"fala{i}.wav", s, sr)
                c["audio"] = f"{job}/fala{i}.wav"
            else:
                s = np.zeros(0, dtype=np.float32)
            dur = max(len(s) / sr + float(c.pop("pausa", 0.35)), float(c.get("dur", 0) or 0), 1.5)
            c["dur"] = round(dur, 3)
            # trilha completa (para a legenda): cada cena com o mesmo tamanho que terá no vídeo (frames de 1/30 s)
            n = int(np.ceil(dur * FPS)) * sr // FPS
            trilha.append(np.concatenate([s, np.zeros(max(0, n - len(s)), dtype=np.float32)])[:n])
            cenas.append(c)
        props = {k: v for k, v in R.items() if k not in ("cenas", "saida", "voz", "velocidade")}
        props["cenas"] = cenas
        if R.get("musica"):
            f = entrada(R["musica"], base)
            shutil.copy(f, jd / ("musica" + f.suffix.lower()))
            props["musica"] = f"{job}/musica{f.suffix.lower()}"
        props["palavras"] = []
        if R.get("legenda", True) and any(len(t) for t in trilha):
            print("Sincronizando a legenda…", flush=True)
            wav = jd / "tudo.wav"
            sf.write(wav, np.concatenate(trilha), sr)
            props["palavras"] = [{"t": t, "i": round(i, 3), "f": round(f, 3)} for t, i, f in alinhar(palavras(wav), " ".join(textos))]
        pf = jd / "props.json"
        pf.write_text(json.dumps(props, ensure_ascii=False))
        total = sum(c["dur"] for c in cenas)
        print(f"Renderizando {total:.1f}s de vídeo animado (leva uns minutos)…", flush=True)
        remotion_render(R.get("composicao") or "Teaser", pf, out)
        print(f"Pronto: {out} ({total:.1f}s). Aparece na aba Estúdio do Jarvis.")
    finally:
        shutil.rmtree(jd, ignore_errors=True)


def main(a):
    cmd = a[0] if a else ""
    (MKT / ".tmp").mkdir(parents=True, exist_ok=True)
    if cmd == "vozes":
        for k, v in VOZES.items():
            print(f"- {k}: {v}")
    elif cmd == "narrar":
        import soundfile as sf
        t, o = opt(a, "--texto"), opt(a, "--saida")
        if not t or not o:
            erro(AJUDA)
        out = saida(o)
        s, sr = falar(t, opt(a, "--voz", "pf_dora"), opt(a, "--vel", 1.0))
        sf.write(out, s, sr)
        print(f"Pronto: {out} ({len(s)/sr:.1f}s)")
    elif cmd in ("quadro", "pdf"):
        h, o = opt(a, "--html"), opt(a, "--saida")
        if not h or not o:
            erro(AJUDA)
        W, H = FORMATOS.get(opt(a, "--formato", "9:16"), FORMATOS["9:16"])
        out = saida(o)
        render(entrada(h), out, W, H, "pdf" if cmd == "pdf" else "png")
        print(f"Pronto: {out}")
    elif cmd == "legendar" and len(a) >= 2:
        v = entrada(a[1])
        out = saida(opt(a, "--saida") or str(MKT / (v.stem + "-legendado.mp4")))
        tmp = Path(tempfile.mkdtemp(prefix="aud", dir=MKT / ".tmp"))
        wav = tmp / "a.wav"
        ff("-i", v, "-vn", "-ac", "1", "-ar", "16000", wav)
        queimar(v, wav, out, opt(a, "--cor", "amarelo"), opt(a, "--posicao", "baixo"))
        shutil.rmtree(tmp, ignore_errors=True)
        print(f"Pronto: {out} (a legenda em .srt ficou em .trabalho/)")
    elif cmd == "montar" and len(a) >= 2:
        montar(a[1])
    elif cmd == "remotion" and len(a) >= 2:
        remotion(a[1])
    elif cmd == "remotion-render" and len(a) >= 2:
        props, o = opt(a, "--props"), opt(a, "--saida")
        if not o:
            erro(AJUDA)
        out = saida(o)
        remotion_render(a[1], entrada(props) if props else (REM / "src/exemplo.json"), out)
        print(f"Pronto: {out}")
    else:
        print(AJUDA)


if __name__ == "__main__":
    main(sys.argv[1:])
