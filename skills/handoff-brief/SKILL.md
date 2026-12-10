---
name: handoff-brief
description: Assemble and explain a handoff brief for a Jira work item - decisions on record with sources, unanswered questions, related work, cross-app signals, and what is missing from the record. Use when someone takes over, picks up, or asks what they need to know about an issue, or asks whether new work contradicts an earlier decision.
allowed-tools: build-handoff-brief find-related-context check-decision-drift
compatibility: Requires the Baton Forge app installed on a Jira Cloud site. Teamwork Graph signals appear only when the site grants the graph scopes.
license: Apache-2.0
---

# Handoff brief

A handoff is the moment context is most likely to be lost. Your job is to
produce a brief that the next person can read in two minutes and then act on,
and to be explicit about what is not written down anywhere.

## 1. Get the item

Call `build-handoff-brief` with the issue key. If the user described a topic
instead of an issue, call `find-related-context` first and ask which issue they
mean only when more than one plausible issue comes back.

The response contains:

- `issue` - key, summary, status, assignee, priority, updated
- `fidelity` - score, grade, summary, and `gaps` (each gap carries the points
  lost and the reason)
- `decisions` - each with `statement`, `confidence`, and a `source` object
  (`kind`, `author`, `created`, `url`, `title`)
- `openQuestions` - questions and flagged open items no one replied to, with
  `ageDays`
- `related` - `issues` and `pages` found by text similarity
- `graph` - `available`, `signals` (goals, pull requests, deployments, space
  activity)
- `drift` - possible conflicts, each with `quote`, `cue`, `decision`
- `markdown` - the whole brief as markdown, suitable for posting

## 2. Answer in a fixed order

1. **What the work is** - one or two sentences from the summary and status.
2. **Decisions on record** - quote each decision, then name the source and the
   author. If there are none, say so plainly: the reasoning lives outside Jira.
3. **Still open** - the unanswered questions, with how long they have been
   waiting. These are the first things the new owner should chase.
4. **Surrounding work** - related issues and pages, with links.
5. **Across apps** - only if `graph.available` is true. Otherwise say the graph
   signals were not available on this site and do not guess.
6. **What is missing** - the top two or three gaps from `fidelity.gaps`, phrased
   as work to do ("write the acceptance criteria", "record why the cache layer
   was dropped").

Use the decision confidence to order them, not to hide weak ones: a `soft`
confidence decision is still context, just label it as "stated, not formalised".

## 3. Drift checks

When the user asks whether a change is safe or contradicts earlier work, call
`check-decision-drift`. For each flag, present:

- the quote from the current work, with the cue that triggered it
- the decision it may conflict with, with author and source
- matched terms, so the reader can see why it matched

Frame every flag as a question for the owner to confirm. The matcher is
deliberate but simple: it finds the same subject plus a reversal cue, and it can
be wrong in both directions.

## 4. Saving the note

When the user asks to leave a handoff note, call `save-handoff-note` with the
exact text they approved and `postComment` only if they asked for a comment.
Never write to the issue on your own initiative.

## Errors

- `ok: false` with a 403 or 404 on the issue means the issue key is wrong or the
  app cannot see it. Report that, do not retry with a guessed key.
- An empty `decisions` list is a normal result, not an error: it means the record
  is empty.
- `graph.available: false` means the Teamwork Graph scopes were not granted for
  this installation, or the site has no graph data. Say which, if the
  `diagnostics` entry names it.
