# Devpost submission copy — Baton

Everything used in the Codegeist 2026 submission, kept here so the listing and the
repository quote the same words.

## Basics

- **Project name:** Baton
- **Tagline:** Context that travels with the work — a handoff brief built from Jira, Confluence and Teamwork Graph.
- **Category:** Apps for Software Teams
- **Demo video:** https://youtu.be/TlNQmxX_v84 (1:21, public — live screen recording of the deployed app)
- **Repository:** https://github.com/gongback-lab/baton-context-handoff (Apache-2.0)
- **Installation link:** see docs/INSTALL.md
- **Built with:** Atlassian Forge, Node.js 24, UI Kit 2 (`@forge/react`), Forge resolver, Forge storage, Jira REST API v3, Confluence REST API and CQL, Teamwork Graph curated queries, Rovo agent / Rovo skill / Rovo MCP modules, GitHub Actions-free plain `node:test`.

## Elevator pitch (under 200 characters)

Every handoff loses the reasoning behind the work. Baton rebuilds it inside the issue: the decisions on record with sources, what nobody answered, what is missing — and where new work contradicts an old decision.

## Inspiration

Everyone has picked up an issue that says three lines and hides three months. The information exists: a comment from March, a Confluence page nobody links, a decision someone remembers. It is just not where the new owner is looking. Rovo is excellent when you already know what to ask; the gap is at the moment of handoff, when you do not know what to ask. We wanted the tool to ask for you, and to be honest about what is not written down at all.

## What it does

Baton adds a panel to every Jira issue and four tools that a Rovo agent, or any MCP client, can call.

The panel shows:
- **Context fidelity (0–100)** with the exact factors that produced it: description substance, decisions recorded, related documentation, unanswered questions, recency, ownership. Each factor shows what it earned and why.
- **Decisions on record** — decision sentences pulled from the issue description, its comments and related Confluence pages, each quoted with its source, author, date and link.
- **Decisions in related work** — decisions recorded in neighbouring issues that still govern this area.
- **Still open** — questions and TBD/blocked markers that nobody replied to, with how long they have been waiting.
- **Related work** — similar issues and pages found by text similarity.
- **Across apps (Teamwork Graph)** — goals the item rolls up to, linked pull requests and deployments, and surrounding activity in the same Jira space.
- **Watch for** — possible conflicts between the current wording and a decision recorded elsewhere, quoting the sentence and the cue that matched it.
- **Write this down** — the gaps that cost the most points.

One button posts the whole brief as an issue comment, so the next person finds it without the app.

Over Rovo, "What do I need to know to take over PLAT-33510?" returns the same brief as prose with citations. Over MCP, the same four tools are available to an external client.

## How we built it

- **Forge app with four surfaces:** a Jira issue panel (UI Kit 2, `render: native`), `rovo:agent`, `rovo:skill`, and `rovo:mcp`, all backed by the same `action` modules.
- **Deterministic analysis in `src/core`:** ADF flattening, stemmed tokenising, decision extraction (markers such as "Decision:", "we agreed to", "we're going with", with question detection and one-decision-per-comment), unanswered-question detection (a later comment only counts as an answer if it shares a term), a weighted fidelity model, and drift matching (same subject terms plus a reversal cue such as "instead of", "revert", "switch to").
- **Evidence over vibes:** the LLM never produces the evidence. The Rovo agent's prompt forbids inventing a decision, owner or link; it turns the structured brief into prose and chooses what matters for the reader.
- **Teamwork Graph through curated queries:** `jiraWorkItemGoals`, `jiraWorkItemLinkedExternalPullRequests`, `jiraWorkItemLinkedExternalDeployments`, `jiraSpaceWorkItems`, with per-object-type scopes declared in the manifest.
- **Honest degradation:** a missing graph scope returns an empty signal, not a guess; every source failure lands in `diagnostics` and is visible in the panel.
- **26 unit tests** with `node:test` cover parsing, extraction, scoring boundaries, drift in both directions, and the comment renderer.

## Challenges we ran into

- **Forge's handler path format.** `handler: resolvers.index` reads as module "resolvers", export "index"; the working form for a file at `src/resolvers/index.js` is `resolvers/index.handler`. It cost a few deploys to isolate, and it is now documented in the repo.
- **Scope differences in Teamwork Graph.** A graph query for an object type you were not granted returns success with empty rows, so "no data" and "no permission" look identical. We made that a first-class state in the UI instead of silently showing zero.
- **JQL and CQL text search.** Adjacent quoted terms are treated as one phrase in Jira, which misses neighbours; ORing the terms and then filtering Confluence results by how many terms a page actually covers made the related work relevant instead of noisy.
- **Keeping drift quiet.** The first version flagged an issue against decisions written in its own thread. Restricting the comparison to decisions recorded outside the item is what makes the warning worth reading.

## Accomplishments we are proud of

- A brief that a person can read in two minutes and act on, with every claim traceable to a sentence that exists.
- The drift check catching a real reversal in the demo scenario, with the exact quote and the decision it contradicts.
- One codebase serving a panel, an agent, a skill and MCP tools, so the agent and an external client cannot disagree.
- A fidelity score that is explainable line by line, rather than a magic number.

## What we learned

Context is not missing; it is scattered, and it is scattered in places an LLM does not look unless you point at them. The useful work is the pointing: which sources count, which sentences are decisions, which questions were never answered. Once that is structured, an agent becomes genuinely useful instead of plausibly wrong. We also learned how much of a good handoff is negative information — the gap list gets read more carefully than the summary.

## What's next for Baton

- Persist the fidelity score over time so a team can see context decaying on an issue.
- Let a person mark a decision as superseded, which turns the drift check from a heuristic into a record.
- Extend the graph signals to Confluence page owners and team membership, and publish the skill file as a standalone package for third-party agents.
- Marketplace listing review, then a paid tier for cross-project decision search.

## How it meets the technology requirement

Baton is a Forge app deployed with `forge deploy` and installed on a Jira Cloud site. It uses Forge functions, Forge storage, the Forge resolver and UI Kit 2, and it integrates with Jira, Confluence, Rovo and Teamwork Graph. The `action` modules are shared by the Rovo agent, the `rovo:skill` playbook and the `rovo:mcp` tools.

## Bonus prize write-ups

### Best Agents
`rovo:agent` defines Baton with a prompt resource, four conversation starters, four actions and one `rovo:skill`. The skill (`skills/handoff-brief/SKILL.md`) is a playbook that tells the agent the order to present a brief in, how to cite decisions, how to frame drift flags, and how to handle empty or failed results. Actions are described for an agent to choose between them, with typed inputs.

### Best app with Atlassian MCP
`rovo:mcp` exposes `build-handoff-brief`, `find-related-context`, `check-decision-drift` and `save-handoff-note` as MCP tools at `https://mcp.atlassian.com/forge/8af4b44d-8907-4da1-a1ef-09e70e8d2aa1`. The module is deployed, and the tools are enabled for the site under Connected apps. What we verified end to end: the module deploys, the tools are listed and enabled, the endpoint answers `401 invalid_token` without a token, and OAuth 2.1 discovery (`/.well-known/oauth-authorization-server`) and dynamic client registration (`/v1/register`) both work. A full tool call from an external MCP client was not completed before the recording — the consent redirect failed against a localhost callback. The same handlers are exercised through the panel and the Rovo agent.

### Best Teamwork Graph integration
Baton consumes the graph through four curated queries and declares one scope per object type it reads (`read:graph:issue:jira`, `read:graph:issue-comment:jira`, `read:graph:project:jira`, `read:graph:user:atlassian`, `read:graph:goal:atlassian`, `read:graph:pull-request:external`, `read:graph:deployment:external`). The signals change what the brief says: an issue that is not linked to a goal, or that has three deployments recorded, is a different handoff.

### Best Marketplace published app
Marketplace-ready, not submitted during the judging period on purpose. Atlassian's documentation states that once a Forge app is submitted for listing it can no longer be shared via an installation link, and the hackathon requires a working installation link for judges. So the listing submission is a deliberate post-judging step; sharing is enabled and the listing details (support contact, privacy policy, terms) are already set in the developer console.
