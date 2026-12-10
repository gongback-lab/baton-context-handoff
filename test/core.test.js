'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { adfToText, tokenise, similarity, keyTerms, clampText } = require('../src/core/text');
const { extractDecisions, openQuestions } = require('../src/core/decisions');
const { contextFidelity } = require('../src/core/fidelity');
const { detectDrift } = require('../src/core/drift');
const { buildBrief, toPlainSummary } = require('../src/core/brief');

function adf(paragraphs) {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
}

test('adfToText flattens paragraphs, mentions and cards', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Hello ' }, { type: 'mention', attrs: { text: 'Ada' } }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Second line' }] },
    ],
  };
  const text = adfToText(doc);
  assert.match(text, /Hello @Ada/);
  assert.match(text, /Second line/);
});

test('tokenise drops stopwords and keeps identifiers', () => {
  const tokens = tokenise('We decided the OAuth2 flow is the way to go for the billing API');
  assert.ok(tokens.includes('oauth2'));
  assert.ok(tokens.includes('bill'), `expected stemmed billing, got ${tokens.join(',')}`);
  assert.ok(tokens.includes('api'));
  assert.ok(!tokens.includes('the'));
  assert.ok(!tokens.includes('we'));
});

test('similarity is high for restatements and low for unrelated text', () => {
  const a = 'We decided to move billing to the OAuth2 flow';
  const b = 'Decision: billing moves to OAuth2 flow';
  const c = 'The design review for the settings page is on Thursday';
  assert.ok(similarity(a, b) > 0.5);
  assert.ok(similarity(a, c) < 0.15);
});

test('keyTerms keeps acronyms and long words', () => {
  const terms = keyTerms('We decided to use OAuth2 instead of the legacy api-key approach');
  assert.ok(terms.includes('oauth2'));
  assert.ok(terms.includes('api-key'));
});

test('clampText cuts on a word boundary', () => {
  const text = 'alpha beta gamma delta epsilon';
  const clamped = clampText(text, 18);
  assert.ok(clamped.length <= 19);
  assert.ok(!clamped.endsWith('gam…'));
});

test('extractDecisions finds explicit decision markers with source metadata', () => {
  const sources = [
    {
      id: 'c1',
      kind: 'comment',
      author: 'Ada Lovelace',
      created: ' 2026-11-20T10:00:00.000Z',
      text: adf(['Decision: billing moves to the OAuth2 flow.']),
    },
    {
      id: 'c2',
      kind: 'comment',
      author: 'Grace Hopper',
      created: '2026-11-21T10:00:00.000Z',
      text: adf(['Should we keep the legacy token endpoint?']),
    },
  ];
  const decisions = extractDecisions(sources);
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].kind, 'explicit');
  assert.equal(decisions[0].author, 'Ada Lovelace');
  assert.match(decisions[0].statement, /OAuth2/);
});

test('extractDecisions ignores questions that sound like decisions', () => {
  const sources = [
    { id: 'c1', kind: 'comment', text: adf(['Should we go with OAuth2?']) },
    { id: 'c2', kind: 'comment', text: adf(['Do we use a cache here?']) },
  ];
  assert.equal(extractDecisions(sources).length, 0);
});

test('extractDecisions deduplicates restated decisions and keeps the earliest source', () => {
  const sources = [
    {
      id: 'c1',
      kind: 'comment',
      author: 'First',
      created: '2026-11-01T00:00:00.000Z',
      text: adf(['We decided to move billing to the OAuth2 flow.']),
    },
    {
      id: 'c2',
      kind: 'comment',
      author: 'Second',
      created: '2026-11-05T00:00:00.000Z',
      text: adf(['Decision: move billing to the OAuth2 flow']),
    },
  ];
  const decisions = extractDecisions(sources);
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].author, 'First');
});

test('openQuestions returns only questions nobody replied to', () => {
  const comments = [
    { id: '1', author: 'A', created: '2026-11-01T00:00:00.000Z', text: adf(['Which environment should this ship to first?']) },
    { id: '2', author: 'B', created: '2026-11-02T00:00:00.000Z', text: adf(['Which endpoint is used for the retry?']) },
    { id: '3', author: 'A', created: '2026-11-03T00:00:00.000Z', text: adf(['The retry uses the payments endpoint.']) },
  ];
  const open = openQuestions(comments);
  assert.equal(open.length, 1);
  assert.match(open[0].text, /environment/);
});

test('openQuestions flags TODO markers even without a question mark', () => {
  const comments = [
    { id: '1', author: 'A', created: '2026-11-01T00:00:00.000Z', text: adf(['TODO: confirm the rollback plan']) },
  ];
  const open = openQuestions(comments);
  assert.equal(open.length, 1);
  assert.equal(open[0].reason, 'flagged-open');
});

test('openQuestions finds a question in the middle of a comment', () => {
  const comments = [
    {
      id: '1',
      author: 'A',
      created: '2026-11-01T00:00:00.000Z',
      text: adf([
        'Should we keep the legacy endpoint for the top partners? Their release cycles are slower than ours.',
      ]),
    },
  ];
  const open = openQuestions(comments);
  assert.equal(open.length, 1);
  assert.match(open[0].text, /legacy endpoint/);
});

test('extractDecisions keeps one decision per comment', () => {
  const sources = [
    {
      id: 'c1',
      kind: 'comment',
      author: 'Ada',
      created: '2026-11-01T00:00:00.000Z',
      text: adf([
        'Decision: partner billing moves to OAuth2 client credentials, and the api-key header stays until 15 March.',
        'Security signed off on that window.',
      ]),
    },
  ];
  const decisions = extractDecisions(sources);
  assert.equal(decisions.length, 1);
  assert.match(decisions[0].statement, /OAuth2/);
});

test('detectDrift ignores a decision that lives in the same thread', () => {
  // The caller is responsible for passing only external decisions; the check
  // must stay quiet when those decisions talk about another subject.
  const result = detectDrift({
    issue: { summary: 'Partner billing: move to OAuth2', description: 'The api-key header stays until the deprecation date.' },
    decisions: [{ statement: 'We decided to use the settings page design system', sourceKind: 'page' }],
    comments: [],
  });
  assert.equal(result.flags.length, 0);
});

test('fidelity scores a well documented item higher than an empty one', () => {
  const now = '2026-12-01T00:00:00.000Z';
  const rich = contextFidelity(
    {
      issue: {
        description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x'.repeat(700) }] }] },
        assignee: 'Ada',
        priority: 'High',
        components: ['Billing'],
        updated: '2026-11-30T00:00:00.000Z',
      },
      comments: [{ created: '2026-11-30T00:00:00.000Z' }],
      decisions: [{ statement: 'a' }, { statement: 'b' }],
      pages: [{ title: 'a' }, { title: 'b' }],
      openQuestions: [],
    },
    now
  );

  const poor = contextFidelity(
    {
      issue: { description: null, updated: '2026-06-01T00:00:00.000Z' },
      comments: [],
      decisions: [],
      pages: [],
      openQuestions: [{ text: 'why?' }, { text: 'when?' }, { text: 'who?' }],
    },
    now
  );

  assert.ok(rich.score >= 85, `expected rich score >= 85, got ${rich.score}`);
  assert.equal(rich.grade, 'A');
  assert.ok(poor.score < 30, `expected poor score < 30, got ${poor.score}`);
  assert.equal(poor.grade, 'D');
});

test('fidelity explains where the points went', () => {
  const result = contextFidelity(
    { issue: { description: null }, comments: [], decisions: [], pages: [], openQuestions: [] },
    '2026-12-01T00:00:00.000Z'
  );
  const total = result.factors.reduce((sum, item) => sum + item.weight, 0);
  assert.equal(total, 100);
  assert.ok(result.gaps.some((gap) => gap.name === 'description'));
  assert.ok(result.gaps.some((gap) => gap.name === 'decisions'));
});

test('detectDrift flags a reversal of a recorded decision', () => {
  const decisions = [
    {
      statement: 'We decided to use OAuth2 for the billing API',
      sourceKind: 'comment',
      author: 'Ada',
      created: '2026-11-20T00:00:00.000Z',
    },
  ];
  const result = detectDrift({
    issue: {
      summary: 'Replace OAuth2 billing auth with api-key header',
      description: 'Switch to api-key authentication instead of OAuth2 for the billing calls.',
    },
    decisions,
    comments: [],
  });
  assert.equal(result.flags.length, 1);
  assert.match(result.flags[0].quote, /api-key/);
  assert.ok(result.flags[0].matchedTerms.includes('oauth2'));
});

test('detectDrift stays quiet when the work does not touch the decision', () => {
  const decisions = [{ statement: 'We decided to use OAuth2 for the billing API', sourceKind: 'comment' }];
  const result = detectDrift({
    issue: {
      summary: 'Update the settings page copy',
      description: 'Change the button label to Save changes.',
    },
    decisions,
    comments: [],
  });
  assert.equal(result.flags.length, 0);
});

test('buildBrief produces markdown that quotes sources and scores', () => {
  const issue = {
    key: 'PROJ-7',
    summary: 'Billing migration',
    status: 'In Progress',
    assignee: 'Ada',
    priority: 'High',
    updated: '2026-11-30T00:00:00.000Z',
    url: 'https://example.atlassian.net/browse/PROJ-7',
  };
  const fidelity = contextFidelity(
    { issue, comments: [], decisions: [{ statement: 'x' }], pages: [], openQuestions: [] },
    '2026-12-01T00:00:00.000Z'
  );
  const brief = buildBrief({
    issue,
    fidelity,
    decisions: [
      {
        statement: 'We decided to use OAuth2',
        sourceKind: 'comment',
        author: 'Ada',
        created: '2026-11-20T00:00:00.000Z',
        url: 'https://example.atlassian.net/browse/PROJ-7?focusedCommentId=1',
      },
    ],
    openQuestions: [],
    related: { issues: [], pages: [] },
    graph: { available: true, signals: [{ label: 'Goals', value: '1 goal linked' }] },
    drift: { checked: 1, flags: [] },
  });

  assert.match(brief.markdown, /## Handoff brief · PROJ-7/);
  assert.match(brief.markdown, /OAuth2/);
  assert.match(brief.markdown, /@Ada/);
  assert.match(brief.markdown, /Teamwork Graph/);
  assert.match(toPlainSummary(brief), /Fidelity/);
});
