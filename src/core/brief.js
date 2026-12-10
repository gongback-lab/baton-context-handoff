'use strict';

const { toPlainText, normalise, clampText } = require('./text');

/**
 * Turn the analysis of one work item into the object the panel, the Rovo agent
 * and the MCP tools all return, plus a markdown rendering for humans and for
 * issue comments.
 */
function buildBrief(input) {
  const issue = input.issue;
  const fidelity = input.fidelity;
  const decisions = input.decisions || [];
  const areaDecisions = input.areaDecisions || [];
  const questions = input.openQuestions || [];
  const related = input.related || { issues: [], pages: [] };
  const graph = input.graph || { available: false, signals: [] };
  const drift = input.drift || { checked: 0, flags: [] };

  const brief = {
    issue: {
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      assignee: issue.assignee,
      reporter: issue.reporter,
      priority: issue.priority,
      updated: issue.updated,
      url: issue.url,
    },
    fidelity,
    decisions: decisions.map((decision) => ({
      statement: decision.statement,
      source: {
        kind: decision.sourceKind,
        author: decision.author,
        created: decision.created,
        url: decision.url,
        title: decision.title,
      },
      confidence: decision.confidence,
    })),
    areaDecisions: areaDecisions.map((decision) => ({
      statement: decision.statement,
      source: {
        kind: decision.sourceKind,
        author: decision.author,
        created: decision.created,
        url: decision.url,
        title: decision.title,
      },
      confidence: decision.confidence,
    })),
    openQuestions: questions,
    related,
    graph,
    drift,
    generatedAt: new Date().toISOString(),
  };

  brief.markdown = toMarkdown(brief);
  return brief;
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
  return [kind, who, when].filter(Boolean).join(' · ');
}

function toMarkdown(brief) {
  const lines = [];
  const issue = brief.issue;

  lines.push(`## Handoff brief · ${issue.key} — ${issue.summary}`);
  lines.push('');
  lines.push(
    [
      `**Status:** ${issue.status || 'unknown'}`,
      `**Assignee:** ${issue.assignee || 'unassigned'}`,
      `**Priority:** ${issue.priority || 'not set'}`,
      `**Updated:** ${issue.updated ? String(issue.updated).slice(0, 10) : 'unknown'}`,
    ].join(' · ')
  );
  lines.push('');
  lines.push(
    `**Context fidelity:** ${brief.fidelity.score}/100 (${brief.fidelity.grade}) — ${brief.fidelity.summary}`
  );
  lines.push('');

  if (brief.decisions.length > 0) {
    lines.push('### Decisions on record');
    brief.decisions.forEach((decision, index) => {
      lines.push(`${index + 1}. "${clampText(decision.statement, 300)}"`);
      const label = sourceLabel(decision.source);
      if (label) {
        lines.push(`   - ${label}${decision.source.url ? ` — ${decision.source.url}` : ''}`);
      }
    });
    lines.push('');
  } else {
    lines.push('### Decisions on record');
    lines.push('None found in the description, comments or related pages. Treat the reasoning as undocumented.');
    lines.push('');
  }

  if (brief.areaDecisions && brief.areaDecisions.length > 0) {
    lines.push('### Decisions in related work');
    brief.areaDecisions.forEach((decision) => {
      lines.push(`- "${clampText(decision.statement, 260)}"`);
      const label = sourceLabel(decision.source);
      if (label) lines.push(`  - ${label}${decision.source.title ? ` · ${decision.source.title}` : ''}`);
    });
    lines.push('');
  }

  if (brief.openQuestions.length > 0) {
    lines.push('### Still open');
    brief.openQuestions.forEach((question) => {
      const age = question.ageDays === null ? '' : ` · ${question.ageDays} days`;
      lines.push(`- "${clampText(question.text, 240)}"${question.author ? ` — @${question.author}` : ''}${age}`);
    });
    lines.push('');
  }

  if (brief.related.issues.length > 0 || brief.related.pages.length > 0) {
    lines.push('### Related work');
    brief.related.issues.forEach((item) => {
      lines.push(`- ${item.key} (${item.status || 'unknown'}) ${item.summary}${item.url ? ` — ${item.url}` : ''}`);
    });
    brief.related.pages.forEach((page) => {
      lines.push(`- ${page.title}${page.url ? ` — ${page.url}` : ''}`);
    });
    lines.push('');
  }

  if (brief.graph && brief.graph.available && brief.graph.signals.length > 0) {
    lines.push('### Across apps (Teamwork Graph)');
    brief.graph.signals.forEach((signal) => {
      lines.push(`- **${signal.label}:** ${signal.value}`);
    });
    lines.push('');
  }

  if (brief.drift.flags.length > 0) {
    lines.push('### Watch for');
    brief.drift.flags.forEach((flag) => {
      lines.push(`- "${clampText(flag.quote, 220)}" (${flag.cue}) vs decision: "${clampText(flag.decision, 160)}"`);
    });
    lines.push('');
  }

  if (brief.fidelity.gaps.length > 0) {
    lines.push('### What to write down before handing this on');
    brief.fidelity.gaps
      .sort((a, b) => b.lost - a.lost)
      .slice(0, 4)
      .forEach((gap) => lines.push(`- ${gap.detail} (−${gap.lost} points)`));
    lines.push('');
  }

  lines.push(`_Generated by Baton · ${new Date(brief.generatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC_`);
  return lines.join('\n');
}

/** Short plain-text version for places where markdown is not rendered. */
function toPlainSummary(brief) {
  const parts = [
    `${brief.issue.key}: ${brief.issue.summary}`,
    `Fidelity ${brief.fidelity.score}/100 (${brief.fidelity.grade}).`,
    `${brief.decisions.length} decision(s) on record, ${brief.openQuestions.length} open question(s).`,
  ];
  if (brief.drift.flags.length > 0) {
    parts.push(`${brief.drift.flags.length} possible conflict(s) with earlier decisions.`);
  }
  return normalise(parts.join(' '));
}

module.exports = { buildBrief, toMarkdown, toPlainSummary, sourceLabel };
