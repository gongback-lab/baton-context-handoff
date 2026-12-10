#!/usr/bin/env python3
"""Compose the Baton live-demo video from real screen captures of the running app.

Every frame comes from a live browser session on one-atlas-edjs.atlassian.net
(Playwright capture of the deployed Forge app, scrolled and clicked the way a
person would). Nothing here draws UI; the only drawn elements are the caption
overlay and the closing card.
"""
import os
import subprocess

from PIL import Image, ImageDraw, ImageFont

W, H = 1920, 1080
SHOT_H = 945
BG = (13, 17, 23)
INK = (255, 255, 255)
MUTED = (176, 186, 197)
ACCENT = (56, 139, 253)

FONTS = "/usr/share/fonts/truetype/liberation"
BOLD = os.path.join(FONTS, "LiberationSans-Bold.ttf")
REG = os.path.join(FONTS, "LiberationSans-Regular.ttf")
MONO = os.path.join(FONTS, "LiberationMono-Regular.ttf")

SRC = "/workspace/browser"
OUT = "/workspace/work/codegeist-2026/baton/docs/video2"

SEGMENTS = [
    ("d01-2026-12-11-051351.png", 5.0,
     "Live capture: Baton, a Forge app running inside Jira Cloud."),
    ("d02-2026-12-11-051359.png", 1.6,
     "PLAT-33510 — a partner billing authentication change."),
    ("d03-2026-12-11-051406.png", 3.0,
     "Context fidelity 90/100 (A). Every decision is quoted with its source."),
    ("d04-2026-12-11-051414.png", 3.0,
     "Still-open questions, related work, and cross-app signals."),
    ("d05-2026-12-11-051424.png", 3.0,
     "One click posts the brief to the issue itself."),
    ("d10-2026-12-11-051548.png", 6.0,
     "A real document in Jira: decisions, sources, the open question — no app needed."),
    ("g01-2026-12-11-051706.png", 5.0,
     "The decisions also live in Confluence. Baton reads the page itself."),
    ("e01-2026-12-11-051622.png", 5.0,
     "Now a change that reverses a decision: 55/100, one conflict flagged."),
    ("e02-2026-12-11-051628.png", 2.0,
     "It quotes the sentence that contradicts the record…"),
    ("e03-2026-12-11-051635.png", 2.6,
     "…and shows the decision it contradicts, with where it lives."),
    ("e04-2026-12-11-051642.png", 3.2,
     "Plus what is missing, so the next owner knows what to write down."),
    ("c11-2026-12-11-050859.png", 3.0,
     "The same brief on demand: Baton also ships as a Rovo agent."),
    ("c12-2026-12-11-050910.png", 2.2, "Pick the agent from any chat."),
    ("c13-2026-12-11-050920.png", 2.2, "Baton is an app agent on this site."),
    ("c14-2026-12-11-050929.png", 2.6, "Its starters run on the same four tools as the panel."),
    ("c15-2026-12-11-050944.png", 2.6, "Ask what a new owner needs to know."),
    ("c16-2026-12-11-050952.png", 2.6, "It calls build-handoff-brief — the same code path."),
    ("c17-2026-12-11-050957.png", 2.6, "The answer streams with the decisions on record…"),
    ("c18-2026-12-11-051009.png", 4.2, "…each claim linked to the comment, issue or page behind it."),
    ("c19-2026-12-11-051020.png", 2.6, "Related work and cross-app signals from Teamwork Graph."),
    ("c20-2026-12-11-051028.png", 4.2, "And what is still missing."),
]


def font(path, size):
    return ImageFont.truetype(path, size)


def wrap(draw, text, fnt, max_width):
    words = text.split()
    lines, line = [], ""
    for word in words:
        candidate = (line + " " + word).strip()
        if draw.textlength(candidate, font=fnt) <= max_width:
            line = candidate
        else:
            if line:
                lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def overlay_gradient(height=190, top_alpha=0, bottom_alpha=205):
    grad = Image.new("L", (1, height))
    for y in range(height):
        ratio = y / max(1, height - 1)
        grad.putpixel((0, y), int(top_alpha + (bottom_alpha - top_alpha) * ratio))
    return grad.resize((W, height))


def compose(shot_path, caption):
    img = Image.new("RGB", (W, H), BG)
    shot = Image.open(shot_path).convert("RGB")
    if shot.size != (W, SHOT_H):
        shot = shot.resize((W, SHOT_H), Image.LANCZOS)
    img.paste(shot, (0, 0))

    alpha = overlay_gradient()
    bar = Image.new("RGB", (W, alpha.height), (4, 6, 10))
    img.paste(bar, (0, H - alpha.height), alpha)

    draw = ImageDraw.Draw(img)
    fnt = font(REG, 31)
    lines = wrap(draw, caption, fnt, W - 140)[:2]
    y = H - 30 - 40 * len(lines)
    for line in lines:
        draw.text((70, y), line, font=fnt, fill=INK)
        y += 40
    draw.rectangle([70, H - 22 + 6, 70 + 54, H - 22 + 9], fill=ACCENT)
    return img


def end_card():
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, W, 8], fill=ACCENT)
    draw.text((140, 300), "Baton", font=font(BOLD, 132), fill=(240, 246, 252))
    draw.text((146, 470), "context that travels with the work", font=font(REG, 50), fill=MUTED)
    draw.text((146, 590), "A handoff brief inside every Jira issue — and on demand in Rovo.",
              font=font(REG, 34), fill=(240, 246, 252))
    draw.text((146, 660), "Atlassian Forge · Codegeist 2026", font=font(REG, 30), fill=ACCENT)
    draw.text((146, 780), "github.com/gongback-lab/baton-context-handoff", font=font(MONO, 30), fill=MUTED)
    draw.text((146, 830), "Live capture on one-atlas-edjs.atlassian.net — no slides, no mockups.",
              font=font(REG, 28), fill=MUTED)
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    frames = []
    for index, (name, duration, caption) in enumerate(SEGMENTS):
        path = os.path.join(SRC, name)
        if not os.path.exists(path):
            raise SystemExit(f"missing frame: {path}")
        out = os.path.join(OUT, f"frame-{index:02d}.png")
        compose(path, caption).save(out)
        frames.append((out, duration))
        print(f"{out}  {duration}s  {caption[:60]}")

    card = os.path.join(OUT, "frame-end.png")
    end_card().save(card)
    frames.append((card, 6.0))

    listing = os.path.join(OUT, "concat.txt")
    with open(listing, "w") as handle:
        for path, duration in frames:
            handle.write(f"file '{path}'\nduration {duration}\n")
        handle.write(f"file '{frames[-1][0]}'\n")

    target = os.path.join(OUT, "baton-live-demo.mp4")
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", listing,
            "-vf", "fps=30,format=yuv420p",
            "-c:v", "libx264", "-preset", "slow", "-crf", "20",
            "-movflags", "+faststart", target,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    total = sum(d for _, d in frames)
    print(f"wrote {target} ({total:.1f}s planned)")


if __name__ == "__main__":
    main()
