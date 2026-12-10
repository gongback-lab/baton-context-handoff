'use strict';

const api = require('@forge/api');
const { analyseIssue, searchContext } = require('../core/analyze');
const { toPlainSummary } = require('../core/brief');
const jira = require('../data/jira');

const { storage } = api;

/**
 * Module handlers for the four Rovo action modules. The same handlers back the
 * MCP tools, so a tool called from an external client runs exactly the code the
 * Rovo agent runs inside Jira.
 */

function cloudIdFrom(payload, context) {
  const fromPayload = payload && payload.context && payload.context.cloudId;
  if (fromPayload) return fromPayload;
  const installContext = context && context.installContext;
  if (installContext) {
    const match = String(installContext).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (match) return match[0];
  }
  return null;
}

function issueKeyFrom(payload) {
  if (!payload) return '';
  return payload.issueKey || payload.issue || (payload.context && payload.context.jira && payload.context.jira.issueKey) || '';
}

function noteKey(cloudId, issueKey) {
  return `handoff:${cloudId || 'unknown'}:${issueKey}`;
}

exports.buildHandoffBrief = async (payload, context) => {
  const issueKey = issueKeyFrom(payload);
  if (!issueKey) {
    return { ok: false, error: 'issueKey is required, for example PROJ-142.' };
  }

  try {
    const brief = await analyseIssue(issueKey, { cloudId: cloudIdFrom(payload, context) });
    return {
      ok: true,
      issue: brief.issue,
      fidelity: {
        score: brief.fidelity.score,
        grade: brief.fidelity.grade,
        summary: brief.fidelity.summary,
        gaps: brief.fidelity.gaps,
      },
      decisions: brief.decisions,
      areaDecisions: brief.areaDecisions,
      openQuestions: brief.openQuestions,
      related: brief.related,
      graph: brief.graph,
      drift: brief.drift,
      markdown: brief.markdown,
      summaryLine: toPlainSummary(brief),
      diagnostics: brief.diagnostics,
    };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
};

exports.findRelatedContext = async (payload, context) => {
  const query = (payload && payload.query) || '';
  if (!query.trim()) {
    return { ok: false, error: 'query is required, for example "billing migration".' };
  }
  try {
    const result = await searchContext(query, { cloudId: cloudIdFrom(payload, context) });
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
};

exports.checkDecisionDrift = async (payload, context) => {
  const issueKey = issueKeyFrom(payload);
  if (!issueKey) {
    return { ok: false, error: 'issueKey is required, for example PROJ-142.' };
  }
  try {
    const brief = await analyseIssue(issueKey, { cloudId: cloudIdFrom(payload, context) });
    return {
      ok: true,
      issue: brief.issue,
      checked: brief.drift.checked,
      flags: brief.drift.flags,
      decisions: brief.decisions,
      areaDecisions: brief.areaDecisions,
      markdown:
        brief.drift.flags.length === 0
          ? `No conflict found between ${issueKey} and the ${brief.drift.checked} decision(s) on record.`
          : `## Possible conflicts in ${issueKey}\n\n` +
            brief.drift.flags
              .map(
                (flag) =>
                  `- "${flag.quote}" (${flag.cue})\n  - Decision: "${flag.decision}"${flag.decisionSource && flag.decisionSource.author ? ` — @${flag.decisionSource.author}` : ''}`
              )
              .join('\n'),
    };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
};

exports.saveHandoffNote = async (payload, context) => {
  const issueKey = issueKeyFrom(payload);
  const note = (payload && payload.note) || '';
  if (!issueKey || !note.trim()) {
    return { ok: false, error: 'issueKey and note are required.' };
  }

  const cloudId = cloudIdFrom(payload, context);

  try {
    const key = noteKey(cloudId, issueKey);
    const existing = (await storage.get(key)) || [];
    const entry = {
      note: note.trim(),
      createdAt: new Date().toISOString(),
    };
    const notes = [entry, ...existing].slice(0, 25);
    await storage.set(key, notes);

    let comment = null;
    if (payload && payload.postComment) {
      const posted = await jira.postComment(issueKey, note.trim());
      comment = { id: posted.id };
    }

    return {
      ok: true,
      issueKey,
      savedNotes: notes.length,
      commented: Boolean(comment),
      commentId: comment && comment.id,
    };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
};
