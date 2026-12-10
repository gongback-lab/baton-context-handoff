'use strict';

const api = require('@forge/api');
const { route } = api;

/**
 * Confluence CQL search. Used for two things: the free-text lookup behind
 * "find related context", and the documentation half of the fidelity score.
 */
async function searchPages(terms, opts = {}) {
  const cleaned = (terms || []).filter((term) => term && term.length >= 3).slice(0, 4);
  if (cleaned.length === 0) return [];
  const text = cleaned.map((term) => `text ~ "${term.replace(/"/g, '')}"`).join(' OR ');
  const cql = `type=page AND (${text})`;

  const response = await api.asUser().requestConfluence(
    route`/wiki/rest/api/search?cql=${cql}&limit=${opts.max || 5}&expand=content.history`,
    { headers: { Accept: 'application/json' } }
  );

  if (!response.ok) {
    const body = await safeText(response);
    throw new Error(`Confluence search failed (${response.status}): ${body}`);
  }

  const payload = await response.json();
  const pages = (payload.results || []).map((result) => {
    const content = result.content || {};
    const webui = (content._links && content._links.webui) || result.url || '';
    return {
      id: content.id || result.contentId || '',
      kind: 'page',
      title: result.title || content.title || 'Untitled page',
      excerpt: stripTags(result.excerpt || ''),
      space: (result.resultGlobalContainer && result.resultGlobalContainer.title) || '',
      lastModified: content.history && content.history.lastUpdated && content.history.lastUpdated.when,
      webui,
    };
  });

  // CQL ORs the terms, so a page can match on one common word. Keep the pages
  // that cover at least two of the terms when the query has two or more.
  if (cleaned.length < 2) return pages.slice(0, opts.max || 5);
  const scored = pages
    .map((page) => {
      const haystack = `${page.title} ${page.excerpt}`.toLowerCase();
      const score = cleaned.filter((term) => haystack.includes(term)).length;
      return { page, score };
    })
    .filter((item) => item.score >= 2)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, opts.max || 5).map((item) => item.page);
}

/** Room for pages whose body we need to read for decision extraction. */
async function getPageText(pageId) {
  const response = await api
    .asUser()
    .requestConfluence(route`/wiki/rest/api/content/${encodeURIComponent(pageId)}?expand=body.storage,history.lastUpdated`);
  if (!response.ok) {
    const body = await safeText(response);
    throw new Error(`Confluence page ${pageId} could not be read (${response.status}): ${body}`);
  }
  const payload = await response.json();
  return {
    id: payload.id,
    title: payload.title,
    text: stripTags(payload.body && payload.body.storage && payload.body.storage.value),
    lastModified: payload.history && payload.history.lastUpdated && payload.history.lastUpdated.when,
  };
}

function stripTags(html) {
  return String(html || '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function safeText(response) {
  try {
    return (await response.text()).slice(0, 400);
  } catch (error) {
    return '';
  }
}

module.exports = { searchPages, getPageText, stripTags };
