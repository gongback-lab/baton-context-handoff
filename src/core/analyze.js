'use strict';

const jira = require('../data/jira');
const confluence = require('../data/confluence');
const twg = require('../data/twg');
const { extractDecisions, openQuestions } = require('./decisions');
const { contextFidelity } = require('./fidelity');
const { detectDrift } = require('./drift');
const { buildBrief } = require('./brief');
const { tokenise, uniq } = require('./text');

/** Terms that describe what an item is about, used to look for neighbours. */
function contextTerms(issue) {
  const fromSummary = tokenise(issue.summary).slice(0, 5);
  const components = (issue.components || []).map((name) => name.toLowerCase());
  const labels = (issue.labels || []).map((label) => label.toLowerCase());
  return uniq([...components, ...labels, ...fromSummary]).slice(0, 4);
}

/**
 * Build the whole brief for one work item.
 *
 * Each source is optional: a site without a Confluence scope or without
 * Teamwork Graph still gets a brief, and every failure is reported in
 * `diagnostics` instead of being hidden.
 */
async function analyseIssue(issueKey, options = {}) {
  const cloudId = options.cloudId;
  const siteUrl = options.siteUrl || (await jira.getBaseUrl().catch(() => ''));
  const diagnostics = [];

  const issue = await jira.getIssue(issueKey, { cloudId, url: siteUrl ? `${siteUrl}/browse/${issueKey}` : null });
  const comments = await jira.getComments(issueKey).catch((error) => {
    diagnostics.push({ step: 'comments', error: String(error.message || error) });
    return [];
  });

  const terms = contextTerms(issue);

  const [relatedIssuesResult, pagesResult] = await Promise.all([
    terms.length > 0
      ? jira
          .searchSimilar(terms, { excludeKey: issue.key, cloudId, max: 5 })
          .then((issues) => ({ issues }))
          .catch((error) => {
            diagnostics.push({ step: 'jira-search', error: String(error.message || error) });
            return { issues: [] };
          })
      : Promise.resolve({ issues: [] }),
    terms.length > 0
      ? confluence
          .searchPages(terms, { max: 5 })
          .then((pages) => ({ pages }))
          .catch((error) => {
            diagnostics.push({ step: 'confluence-search', error: String(error.message || error) });
            return { pages: [] };
          })
      : Promise.resolve({ pages: [] }),
  ]);

  const pages = (pagesResult.pages || []).map((page) => ({
    ...page,
    url: siteUrl && page.webui ? `${siteUrl}/wiki${page.webui.startsWith('/') ? '' : '/'}${page.webui}` : page.webui,
  }));
  const relatedIssues = (relatedIssuesResult.issues || []).map((item) => ({
    ...item,
    url: siteUrl ? `${siteUrl}/browse/${item.key}` : item.url,
  }));

  // Read the body of the two closest pages: decisions often live there rather
  // than in the issue itself.
  const pageBodies = await Promise.all(
    pages.slice(0, 2).map((page) =>
      confluence
        .getPageText(page.id)
        .then((content) => ({
          id: page.id,
          kind: 'page',
          title: page.title,
          text: content.text,
          created: content.lastModified,
          url: page.url || '',
        }))
        .catch((error) => {
          diagnostics.push({ step: 'confluence-page', error: String(error.message || error) });
          return null;
        })
    )
  );

  const descriptionSource = {
    id: `${issue.key}:description`,
    kind: 'description',
    title: issue.summary,
    text: issue.description,
    author: issue.reporter,
    created: issue.created,
    url: issue.url,
  };

  const sources = [descriptionSource, ...comments, ...pageBodies.filter(Boolean)];

  const decisions = extractDecisions(sources);
  const questions = openQuestions(comments);

  const fidelity = contextFidelity(
    {
      issue,
      comments,
      decisions,
      pages,
      openQuestions: questions,
    },
    options.now || new Date().toISOString()
  );

  // Decisions that were made in neighbouring work still govern this area, so
  // they take part in the drift check even though they were recorded elsewhere.
  const areaDecisions = await collectAreaDecisions(relatedIssues.slice(0, 2), diagnostics);

  // Only decisions recorded outside this item are compared against it: a
  // decision and the sentence that contradicts it usually live in the same
  // thread, and flagging an item against itself is noise.
  const externalDecisions = [
    ...decisions.filter((decision) => decision.sourceKind === 'page'),
    ...areaDecisions,
  ];
  const drift = detectDrift({ issue, decisions: externalDecisions, comments });

  const graph = await twg.getSignals(issue, cloudId).catch((error) => {
    diagnostics.push({ step: 'teamwork-graph', error: String(error.message || error) });
    return { available: false, signals: [], errors: [String(error.message || error)] };
  });
  if (graph.errors && graph.errors.length > 0) {
    diagnostics.push({ step: 'teamwork-graph', error: graph.errors.slice(0, 2).join('; ') });
  }

  const brief = buildBrief({
    issue,
    fidelity,
    decisions,
    areaDecisions,
    openQuestions: questions,
    related: {
      issues: relatedIssues,
      pages: pages.map((page) => ({
        id: page.id,
        title: page.title,
        url: page.url || '',
        lastModified: page.lastModified,
      })),
    },
    graph,
    drift,
  });

  brief.diagnostics = diagnostics;
  brief.terms = terms;
  return brief;
}

async function collectAreaDecisions(relatedIssues, diagnostics) {
  const out = [];
  for (const related of relatedIssues) {
    if (!related || !related.key) continue;
    try {
      const [neighbour, neighbourComments] = await Promise.all([
        jira.getIssue(related.key, {}),
        jira.getComments(related.key),
      ]);
      const found = extractDecisions(
        [
          { id: `${related.key}:description`, kind: 'description', title: neighbour.summary, text: neighbour.description, author: neighbour.reporter, created: neighbour.created, url: neighbour.url },
          ...neighbourComments,
        ],
        { max: 2 }
      );
      for (const decision of found) {
        out.push({
          ...decision,
          sourceKind: 'related-issue',
          sourceId: related.key,
          title: `${related.key} — ${neighbour.summary}`,
          url: neighbour.url,
        });
      }
    } catch (error) {
      diagnostics.push({ step: 'related-issue', error: String(error.message || error) });
    }
  }
  return out;
}


/** Topic search used by find-related-context, across Jira and Confluence. */
async function searchContext(query, options = {}) {
  const terms = tokenise(query).slice(0, 4);
  const diagnostics = [];

  const [issues, pages] = await Promise.all([
    jira
      .searchSimilar(terms, { cloudId: options.cloudId, max: options.max || 6 })
      .catch((error) => {
        diagnostics.push({ step: 'jira-search', error: String(error.message || error) });
        return [];
      }),
    confluence.searchPages(terms, { max: options.max || 6 }).catch((error) => {
      diagnostics.push({ step: 'confluence-search', error: String(error.message || error) });
      return [];
    }),
  ]);

  const pageDecisions = [];
  for (const page of pages.slice(0, 3)) {
    try {
      const content = await confluence.getPageText(page.id);
      const found = extractDecisions([
        { id: page.id, kind: 'page', title: page.title, text: content.text, created: content.lastModified },
      ], { max: 3 });
      if (found.length > 0) pageDecisions.push({ page: page.title, url: page.webui, decisions: found });
    } catch (error) {
      diagnostics.push({ step: 'confluence-page', error: String(error.message || error) });
    }
  }

  return {
    query,
    terms,
    issues,
    pages: pages.map((page) => ({
      id: page.id,
      title: page.title,
      url: page.webui || '',
      excerpt: page.excerpt,
      lastModified: page.lastModified,
    })),
    decisions: pageDecisions,
    diagnostics,
  };
}

module.exports = { analyseIssue, searchContext, contextTerms };
