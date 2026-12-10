'use strict';

const { normalise, sentences, similarity, sharesTerm, clampText, toPlainText } = require('./text');

/**
 * Patterns are ordered strongest first. The first match wins, so an explicit
 * "Decision:" marker is never downgraded to a soft "we will" statement.
 */
const DECISION_PATTERNS = [
  {
    kind: 'explicit',
    confidence: 0.95,
    re: /^\s*(?:\*\*)?(decision|resolution|outcome|결정|결론)(?:\*\*)?\s*[:\-–]/i,
  },
  {
    kind: 'recorded',
    confidence: 0.9,
    re: /(adr[-\s]?\d+|decision record|decided to|decided that|decision was|we decided|final decision|we agreed to|agreed to (?:use|go|keep|drop|move|ship|not)|settled on|signed off on|approved (?:the|our) (?:approach|design|plan))/i,
  },
  {
    kind: 'chosen',
    confidence: 0.78,
    re: /(we(?:'| a)?re going with|we(?:'| a)?ll go with|going with|we chose|we picked|we will use|we(?:'| a)?ll use|we(?:'| a)?re using|we use|we(?:'| a)?re sticking with|let(?:'| u)?s go with|instead of .{2,60} we)/i,
  },
  {
    kind: 'soft',
    confidence: 0.6,
    re: /(we will|we'll|we are going to|the plan is|the approach is|consensus is|conclusion|we(?:'| a)?re dropping|we(?:'| a)?re deprecating)/i,
  },
];

/** A sentence that asks something is a question, never a decision. */
function looksLikeQuestion(sentence) {
  if (/\?\s*$/.test(sentence)) return true;
  return /^(should|can|could|do|does|did|is|are|was|were|will|would|shall|how|what|when|where|why|who|which)\b/i.test(
    sentence.trim()
  );
}

/** Open items the team flagged but did not settle. */
const OPEN_FLAG_RE =
  /(tbd|to be (?:decided|determined|confirmed)|open question|still undecided|undecided|pending decision|need(?:s)? (?:a )?decision|blocked on|awaiting (?:decision|confirmation|approval)|todo|fixme|follow[- ]?up needed)/i;

function classifySentence(sentence) {
  for (const pattern of DECISION_PATTERNS) {
    if (pattern.re.test(sentence)) {
      return looksLikeQuestion(sentence) ? null : pattern;
    }
  }
  return null;
}

/**
 * Pull decision statements out of any number of text sources.
 *
 * @param {Array<{id?: string, kind: string, text: any, author?: string,
 *   created?: string, url?: string, title?: string}>} sources
 * @param {{max?: number, dedupeThreshold?: number}} [options]
 * @returns {Array<object>} decisions, newest source first
 */
function extractDecisions(sources, options = {}) {
  const max = options.max || 8;
  const dedupeThreshold = options.dedupeThreshold || 0.72;
  const found = [];

  for (const source of sources || []) {
    const body = toPlainText(source.text);
    if (!body) continue;
    for (const sentence of sentences(body)) {
      const hit = classifySentence(sentence);
      if (!hit) continue;
      found.push({
        statement: clampText(sentence, 320),
        confidence: hit.confidence,
        kind: hit.kind,
        sourceId: source.id || '',
        sourceKind: source.kind || 'unknown',
        author: source.author || '',
        created: source.created || '',
        url: source.url || '',
        title: source.title || '',
      });
    }
  }

  found.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return String(b.created).localeCompare(String(a.created));
  });

  // A comment that opens with "Decision:" often continues for a sentence or
  // two; those continuations are part of the same decision, not new ones.
  const seenSources = new Set();
  const kept = [];
  for (const candidate of found) {
    const sourceKey = `${candidate.sourceKind}:${candidate.sourceId}`;
    if (seenSources.has(sourceKey)) continue;
    const duplicate = kept.find(
      (existing) => similarity(existing.statement, candidate.statement) >= dedupeThreshold
    );
    if (duplicate) {
      // Keep the earliest source when the same decision was restated.
      if (candidate.created && duplicate.created && candidate.created < duplicate.created) {
        duplicate.created = candidate.created;
        duplicate.author = candidate.author || duplicate.author;
        duplicate.url = candidate.url || duplicate.url;
        duplicate.sourceKind = candidate.sourceKind;
        duplicate.sourceId = candidate.sourceId || duplicate.sourceId;
      }
      duplicate.restatements = (duplicate.restatements || 1) + 1;
      seenSources.add(sourceKey);
      continue;
    }
    kept.push(candidate);
    seenSources.add(sourceKey);
    if (kept.length >= max) break;
  }

  return kept;
}

/**
 * Questions and flagged open items that no one has replied to yet.
 * Comments arrive oldest first; a later comment from another author counts as
 * a reply, which is deliberately permissive - the point is to surface the
 * questions that nobody engaged with at all.
 */
function openQuestions(comments) {
  const list = (comments || []).filter((comment) => comment && comment.text);
  const out = [];

  list.forEach((comment, index) => {
    const body = normalise(toPlainText(comment.text));
    if (!body) return;
    const isQuestion = body.includes('?') && !/^\s*(?:@|https?:)/.test(body);
    const isFlagged = OPEN_FLAG_RE.test(body);
    if (!isQuestion && !isFlagged) return;

    // A later comment from someone else only counts as an answer when it talks
    // about the same thing; "+1" on another topic is not an answer.
    const answeredLater = list
      .slice(index + 1)
      .some(
        (later) =>
          later.author &&
          later.author !== comment.author &&
          sharesTerm(body, toPlainText(later.text))
      );

    if (answeredLater) return;

    const askedSentence =
      sentences(body).find((sentence) => /\?\s*$/.test(sentence) || OPEN_FLAG_RE.test(sentence)) ||
      body;

    out.push({
      text: clampText(askedSentence, 280),
      fullText: clampText(body, 900),
      author: comment.author || '',
      created: comment.created || '',
      url: comment.url || '',
      reason: isQuestion ? 'question' : 'flagged-open',
      ageDays: daysSince(comment.created),
    });
  });

  return out.sort((a, b) => (b.ageDays || 0) - (a.ageDays || 0));
}

function daysSince(dateString) {
  if (!dateString) return null;
  const then = Date.parse(dateString);
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.round((Date.now() - then) / 86400000));
}

/** Collect the "still open" markers anywhere in a source list. */
function openFlags(sources) {
  const out = [];
  for (const source of sources || []) {
    const body = normalise(toPlainText(source.text));
    if (!body || !OPEN_FLAG_RE.test(body)) continue;
    const sentence =
      sentences(body).find((candidate) => OPEN_FLAG_RE.test(candidate)) || body;
    out.push({
      text: clampText(sentence, 240),
      sourceKind: source.kind || 'unknown',
      author: source.author || '',
      created: source.created || '',
      url: source.url || '',
    });
  }
  return out;
}

module.exports = { extractDecisions, openQuestions, openFlags, classifySentence, daysSince };
