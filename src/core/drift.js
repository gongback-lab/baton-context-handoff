'use strict';

const { toPlainText, normalise, keyTerms, sentences, clampText } = require('./text');

/**
 * Phrases that suggest the current work moves away from what was agreed.
 * They are cues, not proof - the result always carries the quote so a person
 * can judge it.
 */
const CONFLICT_CUES = [
  { re: /\binstead of\b/i, label: 'instead of' },
  { re: /\brather than\b/i, label: 'rather than' },
  { re: /\b(switch|switching|switched) (to|from)\b/i, label: 'switch to/from' },
  { re: /\b(replace|replacing|replaced) (with|by)\b/i, label: 'replace with' },
  { re: /\b(revert|reverting|rolled? back)\b/i, label: 'revert' },
  { re: /\bno longer\b/i, label: 'no longer' },
  { re: /\b(stop using|stop sending|turn (it )?off|disable|retire)/i, label: 'stop using' },
  { re: /\b(move|moving|migrat\w*) (off|away from)\b/i, label: 'migrate away' },
  { re: /\b(drop|dropping|remove|removing|kill)\b/i, label: 'remove' },
  { re: /\bchang(e|ing|ed) (from|to)\b/i, label: 'change from/to' },
  { re: /\bunlike\b/i, label: 'unlike' },
  { re: /\boverride|overriding\b/i, label: 'override' },
];

/**
 * Find places where a work item looks like it contradicts a recorded decision.
 *
 * @param {object} input
 * @param {object} input.issue   normalised issue (summary + description)
 * @param {Array}  input.decisions decisions recorded *outside* this issue
 * @param {Array}  [input.comments] newest comments are also scanned
 * @returns {{checked: number, flags: Array<object>}}
 */
function detectDrift(input) {
  const issue = input.issue || {};
  const decisions = input.decisions || [];
  const comments = (input.comments || []).slice(-5);

  const issueSentences = [
    ...sentences(toPlainText(issue.summary)),
    ...sentences(toPlainText(issue.description)),
    ...comments.flatMap((comment) => sentences(toPlainText(comment.text))),
  ];

  const flags = [];
  const seen = new Set();

  for (const decision of decisions) {
    const terms = keyTerms(decision.statement);
    if (terms.length === 0) continue;

    for (const sentence of issueSentences) {
      const cue = CONFLICT_CUES.find((item) => item.re.test(sentence));
      if (!cue) continue;

      const sentenceTokens = new Set(normalise(sentence).toLowerCase().split(/[^\p{L}\p{N}_-]+/u));
      const matched = terms.filter((term) => sentenceTokens.has(term));
      if (matched.length === 0) continue;

      const key = `${decision.statement.slice(0, 60)}|${sentence.slice(0, 60)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      flags.push({
        decision: decision.statement,
        decisionSource: {
          kind: decision.sourceKind,
          author: decision.author,
          created: decision.created,
          url: decision.url,
          title: decision.title,
        },
        quote: clampText(sentence, 300),
        cue: cue.label,
        matchedTerms: matched.slice(0, 5),
        confidence: matched.length >= 2 ? 'high' : 'medium',
        note:
          matched.length >= 2
            ? 'The current wording reverses a term the decision depends on.'
            : 'Same subject as a recorded decision; check whether the decision still holds.',
      });
    }
  }

  flags.sort((a, b) => (b.matchedTerms.length - a.matchedTerms.length));

  return {
    checked: decisions.length,
    flags: flags.slice(0, 6),
  };
}

module.exports = { detectDrift, CONFLICT_CUES };
