'use strict';

const api = require('@forge/api');
const { route } = api;

const ISSUE_FIELDS = [
  'summary',
  'description',
  'status',
  'assignee',
  'reporter',
  'priority',
  'components',
  'labels',
  'issuetype',
  'project',
  'created',
  'updated',
  'duedate',
];

let cachedBaseUrl = null;

/**
 * The site's own base URL, needed to build links that work outside the product
 * shell (agent answers, MCP tool results, posted comments). Cached per warm
 * function instance.
 */
async function getBaseUrl() {
  if (cachedBaseUrl) return cachedBaseUrl;
  try {
    const response = await api.asUser().requestJira(route`/rest/api/3/serverInfo`);
    if (response.ok) {
      const payload = await response.json();
      if (payload && payload.baseUrl) {
        cachedBaseUrl = String(payload.baseUrl).replace(/\/$/, '');
      }
    }
  } catch (error) {
    // Fall through: callers treat an empty base URL as "no absolute links".
  }
  return cachedBaseUrl || '';
}

function issueUrl(cloudId, key) {
  if (cloudId) return `https://${cloudId}.atlassian.net/browse/${key}`;
  return null;
}

/** Flatten a Jira issue REST payload into the shape the analysis modules use. */
function normaliseIssue(payload, opts = {}) {
  const fields = payload.fields || {};
  return {
    key: payload.key,
    id: payload.id,
    summary: fields.summary || '',
    description: fields.description || null,
    status: fields.status && fields.status.name,
    statusCategory: fields.status && fields.status.statusCategory && fields.status.statusCategory.key,
    assignee: fields.assignee && (fields.assignee.displayName || fields.assignee.accountId),
    assigneeAccountId: fields.assignee && fields.assignee.accountId,
    reporter: fields.reporter && (fields.reporter.displayName || fields.reporter.accountId),
    priority: fields.priority && fields.priority.name,
    components: (fields.components || []).map((component) => component.name),
    labels: fields.labels || [],
    issueType: fields.issuetype && fields.issuetype.name,
    projectKey: fields.project && fields.project.key,
    projectId: fields.project && fields.project.id,
    created: fields.created,
    updated: fields.updated,
    dueDate: fields.duedate,
    url: opts.url || null,
  };
}

async function getIssue(issueKey, opts = {}) {
  const response = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=${ISSUE_FIELDS.join(',')}`,
      { headers: { Accept: 'application/json' } }
    );
  if (!response.ok) {
    const body = await safeText(response);
    throw new Error(`Jira issue ${issueKey} could not be read (${response.status}): ${body}`);
  }
  const payload = await response.json();
  return normaliseIssue(payload, { url: opts.url || issueUrl(opts.cloudId, issueKey) });
}

/** Browsable link to one comment, so a source opens the words it quotes. */
function commentUrl(siteUrl, issueKey, commentId) {
  if (!siteUrl) return '';
  const base = String(siteUrl).replace(/\/$/, '');
  return `${base}/browse/${encodeURIComponent(issueKey)}?focusedCommentId=${encodeURIComponent(commentId)}`;
}

async function getComments(issueKey, opts = {}) {
  const response = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment?maxResults=100&orderBy=created`,
      { headers: { Accept: 'application/json' } }
    );
  if (!response.ok) {
    const body = await safeText(response);
    throw new Error(`Comments for ${issueKey} could not be read (${response.status}): ${body}`);
  }
  const payload = await response.json();
  return (payload.comments || []).map((comment) => ({
    id: comment.id,
    kind: 'comment',
    author: comment.author && (comment.author.displayName || comment.author.accountId),
    authorAccountId: comment.author && comment.author.accountId,
    created: comment.created,
    updated: comment.updated,
    text: comment.body,
    url: commentUrl(opts.siteUrl, issueKey, comment.id),
  }));
}

/**
 * Search for work that overlaps the given terms. Jira's text index handles the
 * relevance; we only need a handful of neighbours, so this stays one cheap
 * query instead of a full scan.
 */
async function searchSimilar(terms, opts = {}) {
  const cleaned = (terms || []).filter((term) => term && term.length >= 3).slice(0, 4);
  if (cleaned.length === 0) return [];
  // Jira's text index treats adjacent quoted terms as one phrase, which misses
  // neighbours that share only some of the words, so the terms are ORed.
  const textQuery = cleaned.map((term) => `text ~ "${term.replace(/"/g, '')}"`).join(' OR ');
  let jql = `(${textQuery})`;
  if (opts.excludeKey) jql += ` AND key != ${opts.excludeKey}`;
  jql += ' ORDER BY updated DESC';

  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql,
      maxResults: opts.max || 5,
      fields: ['summary', 'status', 'updated', 'assignee', 'issuetype', 'project'],
    }),
  });

  if (!response.ok) {
    const body = await safeText(response);
    throw new Error(`Jira search failed (${response.status}): ${body}`);
  }

  const payload = await response.json();
  return (payload.issues || []).map((issue) => ({
    key: issue.key,
    summary: issue.fields && issue.fields.summary,
    status: issue.fields && issue.fields.status && issue.fields.status.name,
    updated: issue.fields && issue.fields.updated,
    projectKey: issue.fields && issue.fields.project && issue.fields.project.key,
    url: opts.cloudId ? `https://${opts.cloudId}.atlassian.net/browse/${issue.key}` : null,
  }));
}

/** Post a prepared ADF document as an issue comment. */
async function postCommentDoc(issueKey, doc) {
  const body = { body: doc };
  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  if (!response.ok) {
    const detail = await safeText(response);
    throw new Error(`Comment could not be posted (${response.status}): ${detail}`);
  }
  return response.json();
}

/** Post a markdown-ish note as an issue comment (paragraphs kept, no markup). */
async function postComment(issueKey, text) {
  const paragraphs = String(text || '')
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => ({
      type: 'paragraph',
      content: chunk.split('\n').flatMap((line, index) => {
        const nodes = index === 0 ? [] : [{ type: 'hardBreak' }];
        if (!line.trim()) return nodes;
        return [...nodes, { type: 'text', text: line }];
      }),
    }));

  const body = {
    body: {
      type: 'doc',
      version: 1,
      content: paragraphs.length > 0 ? paragraphs : [{ type: 'paragraph', content: [{ type: 'text', text: ' ' }] }],
    },
  };

  const response = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  if (!response.ok) {
    const text = await safeText(response);
    throw new Error(`Comment could not be posted (${response.status}): ${text}`);
  }
  return response.json();
}

async function safeText(response) {
  try {
    return (await response.text()).slice(0, 400);
  } catch (error) {
    return '';
  }
}

module.exports = {
  getIssue,
  getComments,
  searchSimilar,
  postComment,
  postCommentDoc,
  normaliseIssue,
  getBaseUrl,
  issueUrl,
};
