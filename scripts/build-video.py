#!/usr/bin/env python3
"""Compose the Baton demo video from real screenshots of the running app.

Each slide is a 1920x1080 frame: a title, the screenshot (or a text panel) and a
caption line. The screenshots are captures of the deployed app on a live Jira
site, not mockups.
"""
import os
import subprocess
from PIL import Image, ImageDraw, ImageFont

W, H = 1920, 1080
BG = (13, 17, 23)
CARD = (22, 27, 34)
INK = (240, 246, 252)
MUTED = (154, 165, 177)
ACCENT = (56, 139, 253)

FONT_DIR = "/usr/share/fonts/truetype/liberation"
BOLD = os.path.join(FONT_DIR, "LiberationSans-Bold.ttf")
REG = os.path.join(FONT_DIR, "LiberationSans-Regular.ttf")
MONO = os.path.join(FONT_DIR, "LiberationMono-Regular.ttf")

OUT = "/workspace/work/codegeist-2026/baton/docs/video"
BROWSER = "/workspace/browser"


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
            lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def base(title, caption):
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, W, 6], fill=ACCENT)
    draw.text((90, 58), title, font=font(BOLD, 40), fill=INK)
    if caption:
        draw.rectangle([0, H - 132, W, H], fill=(8, 11, 16))
        fnt = font(REG, 30)
        lines = wrap(draw, caption, fnt, W - 180)
        y = H - 116
        for line in lines[:2]:
            draw.text((90, y), line, font=fnt, fill=INK)
            y += 38
    return img, draw


def paste_shot(img, path, box_w, box_h, x, y):
    shot = Image.open(path).convert("RGB")
    ratio = min(box_w / shot.width, box_h / shot.height)
    shot = shot.resize((int(shot.width * ratio), int(shot.height * ratio)), Image.LANCZOS)
    frame = Image.new("RGB", (shot.width + 8, shot.height + 8), (48, 54, 61))
    frame.paste(shot, (4, 4))
    img.paste(frame, (x, y))
    return shot.width, shot.height


def slide_shot(path, title, caption, box=(1560, 780)):
    img, _ = base(title, caption)
    bw, bh = box
    paste_shot(img, path, bw, bh, (W - bw) // 2 + 20, 150)
    return img


def slide_text(title, lines, caption=None, mono=False):
    img, draw = base(title, caption)
    y = 220
    fnt = font(MONO if mono else REG, 34 if not mono else 30)
    for line in lines:
        if line.startswith("## "):
            draw.text((140, y), line[3:], font=font(BOLD, 40), fill=ACCENT)
            y += 70
            continue
        for wrapped in wrap(draw, line, fnt, W - 300):
            draw.text((140, y), wrapped, font=fnt, fill=INK)
            y += 46
        y += 14
    return img


def slide_title():
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    draw.rectangle([0, 0, W, 8], fill=ACCENT)
    draw.text((140, 330), "Baton", font=font(BOLD, 130), fill=INK)
    draw.text((146, 490), "context that travels with the work", font=font(REG, 52), fill=MUTED)
    draw.text((146, 610), "Codegeist 2026  ·  Atlassian Forge for Jira", font=font(REG, 34), fill=ACCENT)
    draw.text(
        (146, 700),
        "A handoff brief built from Jira, Confluence and Teamwork Graph —",
        font=font(REG, 28),
        fill=MUTED,
    )
    draw.text((146, 740), "in the issue, in Rovo, and over MCP.", font=font(REG, 28), fill=MUTED)
    return img


def slide_end():
    img, draw = base("Baton", None)
    draw.text((140, 200), "Try it", font=font(BOLD, 48), fill=INK)
    rows = [
        ("Repository", "github.com/gongback-lab/baton-context-handoff"),
        ("Install", "installation link in docs/INSTALL.md"),
        ("MCP endpoint", "mcp.atlassian.com/forge/8af4b44d-8907-4da1-a1ef-09e70e8d2aa1"),
        ("Surfaces", "Jira issue panel · Rovo agent + skill · MCP tools · Teamwork Graph"),
    ]
    y = 300
    for label, value in rows:
        draw.text((140, y), label, font=font(BOLD, 28), fill=ACCENT)
        draw.text((140, y + 42), value, font=font(REG, 32), fill=INK)
        y += 120
    draw.text((140, y + 30), "18 unit tests · Apache-2.0 · no data leaves Atlassian", font=font(REG, 26), fill=MUTED)
    return img


SLIDES = [
    (slide_title(), 7.0),
    (
        slide_text(
            "The problem",
            [
                "Work is handed over every day: a new assignee, a new joiner, a shift change.",
                "The reasons behind the work are somewhere else — in a comment from March,",
                "a Confluence page nobody links, a goal nobody connected.",
                "",
                "Rovo can answer a question you already know how to ask.",
                "Baton tells you what to ask, and shows what is missing from the record.",
            ],
            "Teams do not lose context because nobody wrote it down. They lose it because it is scattered.",
        ),
        9.0,
    ),
    (
        slide_shot(
            os.path.join(BROWSER, "jira-plat-33510-page-2026-12-10-173042.png"),
            "1 · Open the issue",
            "Baton renders wherever the work is: fidelity score, decisions with sources, open questions, related work.",
        ),
        9.0,
    ),
    (
        slide_shot(
            os.path.join(BROWSER, "baton-panel-plat-33510-2026-12-10-173038.png"),
            "2 · Decisions, quoted with their source",
            "Every decision is a sentence that exists, with the comment, author and link that produced it. Nothing is invented.",
        ),
        9.0,
    ),
    (
        slide_shot(
            os.path.join(BROWSER, "baton-panel-drift-33511-2026-12-10-173118.png"),
            "3 · Drift, before it ships",
            "A change that reverses an earlier decision is flagged with the exact sentence and the cue that matched it.",
        ),
        10.0,
    ),
    (
        slide_shot(
            os.path.join(BROWSER, "baton-rovo-agent-answer-2026-12-10-172756.png"),
            "4 · The same context, as a Rovo agent",
            "Ask “what do I need to know to take over?” — the agent calls Baton's actions and answers with citations.",
        ),
        10.0,
    ),
    (
        slide_text(
            "Teamwork Graph across apps",
            [
                "## What Baton reads from the graph",
                "Curated queries: jiraWorkItemGoals · jiraWorkItemLinkedExternalPullRequests",
                "jiraWorkItemLinkedExternalDeployments · jiraSpaceWorkItems",
                "",
                "## Why it matters",
                "An issue on its own is one row in Jira. The graph adds the goal it rolls up to,",
                "the deployments it is attached to, and the work moving around it —",
                "with per-object-type scopes the admin can withhold.",
            ],
            "The graph turns “this issue” into “this issue in its neighbourhood”.",
        ),
        9.0,
    ),
    (
        slide_text(
            "Same tools over MCP",
            [
                "## rovo:mcp",
                "build-handoff-brief · find-related-context · check-decision-drift · save-handoff-note",
                "",
                "## Endpoint",
                "https://mcp.atlassian.com/forge/8af4b44d-8907-4da1-a1ef-09e70e8d2aa1",
                "",
                "An admin enables the tools under Connected apps, then any MCP client can load a",
                "team's recorded context — and the skill file ships as a portable SKILL.md.",
            ],
            "The agent and the external client run the same handlers, so they cannot disagree.",
        ),
        9.0,
    ),
    (
        slide_text(
            "Built to be trusted",
            [
                "## Deterministic where it must be",
                "18 unit tests over ADF parsing, stemming, decision extraction, question detection,",
                "the fidelity model and drift matching. Same input, same score.",
                "",
                "## Honest where it cannot be",
                "A missing graph scope returns an empty signal, not a guess. Every gap shows its cost.",
                "The LLM writes the prose; the rules produce the evidence.",
            ],
            "The brief is evidence first, narrative second.",
        ),
        8.0,
    ),
    (slide_end(), 8.0),
]

os.makedirs(OUT, exist_ok=True)
paths = []
for index, (img, seconds) in enumerate(SLIDES):
    path = os.path.join(OUT, f"slide-{index:02d}.png")
    img.save(path)
    paths.append((path, seconds))

with open(os.path.join(OUT, "slides.txt"), "w") as handle:
    for path, seconds in paths:
        handle.write(f"file '{path}'\n")
        handle.write(f"duration {seconds}\n")
    handle.write(f"file '{paths[-1][0]}'\n")

total = sum(seconds for _, seconds in paths)
print(f"slides: {len(paths)}  duration: {total}s")
subprocess.run(
    [
        "ffmpeg", "-y", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", os.path.join(OUT, "slides.txt"),
        "-vf", "fps=30,format=yuv420p",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20",
        os.path.join(OUT, "baton-demo.mp4"),
    ],
    check=True,
)
print("video:", os.path.join(OUT, "baton-demo.mp4"))
