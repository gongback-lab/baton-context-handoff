# Baton — context that travels with the work

Baton is a Forge app for Jira Cloud that answers one question at the moment it matters most:

> *"I am picking this up. What was already decided, what is still open, and what is missing?"*

Teams do not lose context because nobody wrote it down. They lose it because what was written down is scattered across issue comments, a Confluence page from six months ago, a goal nobody linked, and the memory of the person who left the project. Baton assembles that into a two-minute brief, inside the issue, and it tells you where the record is thin.

Built for **Codegeist 2026** (Apps for Software Teams).

- **Demo video:** https://youtu.be/TlNQmxX_v84 (live screen recording, public)
- **Installation link:** [docs/INSTALL.md](docs/INSTALL.md)
- **Rovo agent, Rovo skill, MCP tools, Teamwork Graph:** all four surfaces ship in this one app (see [Bonus prizes](#bonus-prizes)).

---

## What it does

Open any Jira issue and Baton renders a panel with:

| Section | What it shows |
| --- | --- |
| **Context fidelity** | A 0–100 score with the exact factors that produced it: description substance, decisions recorded, related documentation, unanswered questions, recency, ownership. |
| **Decisions on record** | Decision sentences found in the issue description, comments and related pages, each quoted with its source, author and link. |
| **Decisions in related work** | Decisions stored in neighbouring issues that still govern this area — the ones that are usually impossible to find. |
| **Still open** | Questions and `TBD` / `blocked on` markers that nobody replied to, with how long they have been waiting. |
| **Related work** | Similar issues and Confluence pages, found by text similarity, with links. |
| **Across apps** | Teamwork Graph signals: goals the item rolls up to, linked pull requests and deployments, and activity in the same Jira space. |
| **Watch for** | Possible conflicts between the current wording and a decision recorded elsewhere, quoting the exact sentence and the cue (`instead of`, `revert`, `switch to`, `remove`, …). |
| **Write this down** | The two or three gaps that cost the most points, phrased as work to do. |

Two buttons: **Refresh**, and **Post brief as comment**, which writes the brief into the issue so the next person finds it without the app.

## How it works

```
src/
  frontend/index.jsx    UI Kit 2 panel (Jira issue panel, render: native)
  resolvers/index.js    panel resolvers: getBrief, saveNote, getNotes
  actions/index.js      Rovo action handlers (also exposed as MCP tools)
  core/                 pure analysis, unit tested
    text.js             ADF flattening, stemming, tokenising, similarity
    decisions.js        decision extraction, unanswered questions
    fidelity.js         the scoring model, with per-factor explanations
    drift.js            conflict detection against recorded decisions
    brief.js            the brief object + markdown rendering
    analyze.js          orchestration of every source, with graceful degradation
  data/                 product access
    jira.js             issue, comments, JQL search, comment posting
    confluence.js       CQL search, page body, HTML → text
    twg.js              Teamwork Graph curated queries
skills/handoff-brief/   a rovo:skill the agent (and third-party agents) can load
```

### Why the analysis is rule-based and not an LLM call

The brief has to be trustworthy: a decision quote must exist, a gap must be explainable, and the same input must produce the same score. So the extraction, scoring and drift matching are deterministic and unit tested. The Rovo agent, which is an LLM, does the part only an LLM should do: turning the structured brief into prose, choosing what matters for this reader, and calling the right tool for the question. The prompt forbids it from inventing a decision, an owner or a link.

Every hard rule is visible in the UI: each score factor shows what it earned and why, and every decision shows its source.

### Degrading honestly

- Teamwork Graph queries are wrapped individually. If a scope was not granted, the graph returns empty results and Baton shows `Teamwork Graph returned no cross-app signals for this item` rather than guessing.
- If Confluence search fails or returns nothing, the documentation factor scores 0 with the reason displayed.
- Every source failure is recorded in `diagnostics` on the brief and surfaced in the panel, not swallowed.

## Bonus prizes

**Best Agents — Rovo.** `rovo:agent` defines *Baton*, a teammate inside Jira and Confluence chat with four actions (`build-handoff-brief`, `find-related-context`, `check-decision-drift`, `save-handoff-note`). `rovo:skill` packages the handoff playbook (`skills/handoff-brief/SKILL.md`) so the agent follows the same order and the same citation rules every time. The actions are reusable `action` modules with typed inputs and descriptions written for an agent to choose between.

**Best app with Atlassian MCP.** `rovo:mcp` exposes the same four actions as MCP tools at `https://mcp.atlassian.com/forge/<appId>`, so an external client (Claude, Cursor, any MCP-compatible agent) can read a team's recorded context and write a handoff note. The skill file in `skills/handoff-brief/` is also a portable `SKILL.md` a third-party agent can load directly.

**Best Teamwork Graph integration.** Baton consumes the graph through curated queries — `jiraWorkItemGoals`, `jiraWorkItemLinkedExternalPullRequests`, `jiraWorkItemLinkedExternalDeployments` and `jiraSpaceWorkItems` — with per-object-type scopes declared in the manifest (`read:graph:issue:jira`, `read:graph:issue-comment:jira`, `read:graph:project:jira`, `read:graph:user:atlassian`, `read:graph:goal:atlassian`, `read:graph:pull-request:external`, `read:graph:deployment:external`). The graph is what turns "this issue" into "this issue, its goal, its deployments and the work moving around it".

**Best Marketplace published app.** Marketplace-ready but deliberately not submitted until after judging: submitting a Forge app for listing disables the installation link that judges need, so listing is a one-click step after the judging period (sharing is enabled, and support contact, privacy policy and terms are set in the developer console).

## Tests

```bash
npm install
npm test          # 26 tests, node:test, no network
```

The tests cover ADF flattening, stemming and similarity, decision extraction (including the "a question is not a decision" and one-decision- per-comment rules), unanswered-question detection, the fidelity model's factor arithmetic and grade boundaries, drift detection in both directions, and markdown rendering with sources.

## Permissions

| Scope | Why |
| --- | --- |
| `read:jira-work` | Read the issue, its comments, similar issues |
| `write:jira-work` | Post the brief as a comment when the user asks |
| `read:confluence-content.all`, `search:confluence` | Find related pages and read their bodies for decisions |
| `storage:app` | Keep notes the user saved against an issue |
| `read:graph:*` | Teamwork Graph signals |

Baton stores only note text and a timestamp. It does not copy personal data to any external system, and it sends nothing outside Atlassian.

## Limits, stated plainly

- Decision extraction is pattern-based English; it recognises explicit markers ("Decision:", "we agreed to", "we're going with") and common reversal cues. It will miss decisions phrased unusually, and it will occasionally quote a sentence that is not a decision. The confidence value and the source let a reader check.
- Drift detection finds *the same subject plus a reversal cue*. It is a prompt to check, not a verdict, and the UI says so.
- Curated Teamwork Graph queries cap at 25 results and return nothing when a scope is missing.
- The panel reads up to the 100 most recent comments; older threads are summarised by the decisions found in the pages they link to.

## Development

```bash
npm install
forge deploy -e development
forge install --site your-site.atlassian.net --product Jira
npm test
```

`scripts/seed-demo.py` recreates the demo scenario used in the video (a decision thread, an unanswered question, a Confluence decision record and a follow-up issue that reverses a decision).

## License

Apache-2.0. See [LICENSE](LICENSE).
