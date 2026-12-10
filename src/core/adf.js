'use strict';

/**
 * Turn a brief into Atlassian Document Format so the posted comment reads like
 * a document instead of a wall of markdown-as-text: real headings, bullets,
 * bold labels and clickable sources.
 *
 * The brief itself is already structured data, so this renders the structure
 * directly rather than parsing the markdown rendering of it.
 */

const LIMIT = 300;

function clip(value, max = LIMIT) {
  const s = String(value == null ? '' : value).trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
}

function text(value) {
  const s = String(value == null ? '' : value);
  return { type: 'text', text: s || ' ' };
}

function strong(value) {
  return { type: 'text', text: String(value), marks: [{ type: 'strong' }] };
}

function em(value) {
  return { type: 'text', text: String(value), marks: [{ type: 'em' }] };
}

function link(label, href) {
  return { type: 'text', text: String(label), marks: [{ type: 'link', attrs: { href: String(href) } }] };
}

function paragraph(nodes) {
  const content = (nodes || []).filter(Boolean);
  return { type: 'paragraph', content: content.length > 0 ? content : [text(' ')] };
}

function heading(level, value) {
  return { type: 'heading', attrs: { level }, content: [text(value)] };
}

function bulletList(items) {
  const content = (items || []).filter((item) => item && item.length > 0);
  if (content.length === 0) return null;
  return {
    type: 'bulletList',
    content: content.map((item) => ({ type: 'listItem', content: [paragraph(item)] })),
  };
}

function sourceLabel(source) {
  if (!source) return '';
  const kind =
    source.kind === 'comment'
      ? 'comment'
      : source.kind === 'page'
        ? 'Confluence page'
        : source.kind === 'description'
          ? 'description'
          : source.kind || 'source';
  const who = source.author ? `@${source.author}` : '';
  const when = source.created ? String(source.created).slice(0, 10) : '';
  const title = source.title ? ` · ${clip(source.title, 120)}` : '';
  return [kind, who, when].filter(Boolean).join(' · ') + title;
}

function sourceNodes(source) {
  const nodes = [];
  const label = sourceLabel(source);
  if (label) nodes.push(text(label));
  if (source && source.url) {
    if (label) nodes.push(text(' — '));
    nodes.push(link(clip(String(source.url), 160), source.url));
  }
  return nodes;
}

function decisionItem(decision) {
  const quote = `“${clip(decision.statement, 400)}”`;
  const content = [paragraph([text(quote)])];
  const source = sourceNodes(decision.source);
  if (source.length > 0) {
    content.push({
      type: 'bulletList',
      content: [{ type: 'listItem', content: [paragraph(source)] }],
    });
  }
  return { type: 'listItem', content };
}

function briefToAdf(brief) {
  const doc = { type: 'doc', version: 1, content: [] };
  if (!brief || !brief.issue) {
    doc.content.push(paragraph([text('Handoff brief')]));
    return doc;
  }
  const issue = brief.issue;
  const blocks = doc.content;

  blocks.push(heading(2, `Handoff brief · ${issue.key} — ${clip(issue.summary, 200)}`));
  blocks.push(
    paragraph([
      strong('Status: '),
      text(issue.status || 'unknown'),
      text(' · '),
      strong('Assignee: '),
      text(issue.assignee || 'unassigned'),
      text(' · '),
      strong('Priority: '),
      text(issue.priority || 'not set'),
      text(' · '),
      strong('Updated: '),
      text(issue.updated ? String(issue.updated).slice(0, 10) : 'unknown'),
    ])
  );

  const fidelity = brief.fidelity || {};
  blocks.push(
    paragraph([
      strong('Context fidelity: '),
      text(`${fidelity.score == null ? 'n/a' : fidelity.score}/100`),
      text(fidelity.grade ? ` (${fidelity.grade})` : ''),
      text(fidelity.summary ? ` — ${clip(fidelity.summary, 300)}` : ''),
    ])
  );

  const decisions = brief.decisions || [];
  blocks.push(heading(3, 'Decisions on record'));
  if (decisions.length > 0) {
    blocks.push({ type: 'orderedList', content: decisions.map(decisionItem) });
  } else {
    blocks.push(
      paragraph([
        text('None found in the description, comments or related pages. Treat the reasoning as undocumented.'),
      ])
    );
  }

  const areaDecisions = brief.areaDecisions || [];
  if (areaDecisions.length > 0) {
    blocks.push(heading(3, 'Decisions in related work'));
    blocks.push({
      type: 'bulletList',
      content: areaDecisions.map((decision) => {
        const content = [paragraph([text(`“${clip(decision.statement, 320)}”`)])];
        const source = sourceNodes(decision.source);
        if (source.length > 0) {
          content.push({ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(source)] }] });
        }
        return { type: 'listItem', content };
      }),
    });
  }

  const questions = brief.openQuestions || [];
  if (questions.length > 0) {
    blocks.push(heading(3, 'Still open'));
    const list = bulletList(
      questions.map((question) => {
        const age = question.ageDays == null ? '' : ` · ${question.ageDays} days`;
        const who = question.author ? ` — @${question.author}` : '';
        return [text(`“${clip(question.text, 300)}”`), text(`${who}${age}`)];
      })
    );
    if (list) blocks.push(list);
  }

  const related = brief.related || { issues: [], pages: [] };
  if ((related.issues || []).length > 0 || (related.pages || []).length > 0) {
    blocks.push(heading(3, 'Related work'));
    const items = [];
    (related.issues || []).forEach((item) => {
      items.push([
        text(`${item.key} (${item.status || 'unknown'}) ${clip(item.summary, 200)}`),
        item.url ? text(' — ') : null,
        item.url ? link('open', item.url) : null,
      ]);
    });
    (related.pages || []).forEach((page) => {
      items.push([
        text(clip(page.title, 200)),
        page.url ? text(' — ') : null,
        page.url ? link('open', page.url) : null,
      ]);
    });
    const list = bulletList(items);
    if (list) blocks.push(list);
  }

  const graph = brief.graph || {};
  if (graph.available && (graph.signals || []).length > 0) {
    blocks.push(heading(3, 'Across apps (Teamwork Graph)'));
    const list = bulletList(
      graph.signals.map((signal) => [strong(`${signal.label}: `), text(clip(signal.value, 220))])
    );
    if (list) blocks.push(list);
  }

  const flags = (brief.drift && brief.drift.flags) || [];
  if (flags.length > 0) {
    blocks.push(heading(3, 'Watch for'));
    const list = bulletList(
      flags.map((flag) => [
        text(`“${clip(flag.quote, 240)}” (${flag.cue}) contradicts a recorded decision: “${clip(flag.decision, 200)}”`),
      ])
    );
    if (list) blocks.push(list);
  }

  const gaps = (fidelity.gaps || []).slice(0, 4);
  if (gaps.length > 0) {
    blocks.push(heading(3, 'What to write down before handing this on'));
    const list = bulletList(gaps.map((gap) => [text(`${clip(gap.detail, 240)} (−${gap.lost} points)`)]));
    if (list) blocks.push(list);
  }

  const stamp = brief.generatedAt ? String(brief.generatedAt).slice(0, 16).replace('T', ' ') : '';
  blocks.push(paragraph([em(`Generated by Baton${stamp ? ` · ${stamp} UTC` : ''}`)]));

  return doc;
}

module.exports = { briefToAdf, clip, sourceLabel };
