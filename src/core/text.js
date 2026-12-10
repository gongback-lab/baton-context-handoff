'use strict';

/**
 * Text helpers shared by the Baton analysis modules.
 * Everything here is pure: it takes strings or plain objects and returns new
 * values, so it can be unit tested without Forge.
 */

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'had',
  'will', 'would', 'can', 'could', 'should', 'shall', 'was', 'were', 'are',
  'been', 'being', 'not', 'but', 'you', 'your', 'our', 'ours', 'their', 'them',
  'they', 'his', 'her', 'its', 'about', 'into', 'onto', 'than', 'then', 'when',
  'what', 'which', 'who', 'whom', 'how', 'why', 'all', 'any', 'each', 'more',
  'most', 'some', 'such', 'only', 'also', 'just', 'very', 'too', 'now', 'out',
  'over', 'under', 'again', 'once', 'here', 'there', 'where', 'while', 'because',
  'before', 'after', 'above', 'below', 'between', 'through', 'during', 'same',
  'other', 'both', 'few', 'own', 'off', 'per', 'via', 'etc', 'eg', 'ie',
  'issue', 'issues', 'ticket', 'jira', 'work', 'item', 'items', 'task', 'tasks',
  'need', 'needs', 'want', 'wants', 'make', 'made', 'get', 'got', 'use', 'used',
  'one', 'two', 'new', 'now', 'still', 'like', 'look', 'looks', 'think', 'know',
  'we', 'us', 'me', 'my', 'he', 'she', 'him', 'it', 'its', 'is', 'are', 'be',
  'do', 'does', 'did', 'to', 'of', 'in', 'on', 'at', 'by', 'or', 'an', 'as',
  'if', 'so', 'up', 'no', 'yes', 'let', 'also', 'much', 'many', 'may', 'might',
]);

/**
 * A very small stemmer, enough to keep "decided / decision", "moves / move"
 * and "settings / setting" together without pulling in a full NLP dependency.
 */
function stem(word) {
  let value = word;
  if (value.length > 4 && value.endsWith('ies')) return value.slice(0, -3) + 'y';
  if (value.length > 4 && value.endsWith('es')) value = value.slice(0, -2);
  else if (value.length > 3 && value.endsWith('s') && !value.endsWith('ss')) value = value.slice(0, -1);
  if (value.length > 5 && value.endsWith('ing')) value = value.slice(0, -3);
  else if (value.length > 4 && value.endsWith('ed')) value = value.slice(0, -2);
  if (value.length > 5 && value.endsWith('ly')) value = value.slice(0, -2);
  return value;
}

/** Recursively flatten an Atlassian Document Format node into plain text. */
function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');
  if (typeof node !== 'object') return '';

  const type = node.type;
  const children = () => (node.content || []).map(adfToText).join('');

  switch (type) {
    case 'text':
      return node.text || '';
    case 'hardBreak':
      return '\n';
    case 'mention':
      return '@' + (node.attrs && (node.attrs.text || node.attrs.displayName) || 'someone');
    case 'emoji':
      return (node.attrs && node.attrs.text) || '';
    case 'inlineCard':
    case 'blockCard':
      return (node.attrs && node.attrs.url) || '';
    case 'codeBlock':
      return '\n' + children() + '\n';
    case 'mediaSingle':
    case 'mediaGroup':
      return (node.attrs && node.attrs.url) || '';
    case 'rule':
      return '\n---\n';
    case 'paragraph':
    case 'heading':
    case 'listItem':
    case 'tableRow':
    case 'blockquote':
      return children() + '\n';
    case 'doc':
      return children();
    default:
      return children();
  }
}

/** Accept either an ADF document, a plain string, or null. */
function toPlainText(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return adfToText(value);
}

/** Normalise whitespace so comparisons and display stay stable. */
function normalise(text) {
  return String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Tokens used for similarity. Keeps identifiers such as OAuth2, SSO, v2,
 * api-key and Korean words, drops English stopwords and very short noise.
 */
function tokenise(text) {
  const words = String(text || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}_-]+/u)
    .map((word) => word.replace(/^[-_]+|[-_]+$/g, ''))
    .filter(Boolean);
  const out = [];
  for (const word of words) {
    if (word.length < 3) continue;
    if (/^\d+$/.test(word)) continue;
    if (STOPWORDS.has(word)) continue;
    out.push(stem(word));
  }
  return out;
}

function uniq(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/**
 * Similarity over stemmed token sets, 0..1. A blend of Jaccard (how alike the
 * two texts are overall) and overlap (how much of the shorter one is covered),
 * which is what restatements of the same decision look like.
 */
function similarity(a, b) {
  const setA = new Set(tokenise(a));
  const setB = new Set(tokenise(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const token of setA) if (setB.has(token)) shared += 1;
  const jaccard = shared / (setA.size + setB.size - shared);
  const overlap = shared / Math.min(setA.size, setB.size);
  return jaccard * 0.4 + overlap * 0.6;
}

/** True when two texts share at least one identifier-like term. */
function sharesTerm(a, b, minLength = 4) {
  const setB = new Set(tokenise(b).filter((token) => token.length >= minLength));
  return tokenise(a).some((token) => token.length >= minLength && setB.has(token));
}

/**
 * Terms that identify what a sentence is about: acronyms, identifiers,
 * numbers with units and rare words. Used by the drift check.
 */
function keyTerms(text) {
  const tokens = tokenise(text);
  const strong = tokens.filter((token) => {
    if (/^[a-z]{2,4}\d{1,3}$/.test(token)) return true; // oauth2, s3, v2
    if (/^\d+[a-z]{1,3}$/.test(token)) return true; // 2fa, 5xx
    if (token.length >= 4 && /-|_/.test(token)) return true; // api-key
    return false;
  });
  const long = tokens.filter((token) => token.length >= 6);
  return uniq([...strong, ...long]);
}

/** Split prose into sentences, keeping the original order. */
function sentences(text) {
  return normalise(text)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

/** First `max` characters of a string, cut on a word boundary, with ellipsis. */
function clampText(text, max = 240) {
  const clean = normalise(text).replace(/\s+/g, ' ');
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd() + '…';
}

module.exports = {
  STOPWORDS,
  stem,
  sharesTerm,
  adfToText,
  toPlainText,
  normalise,
  tokenise,
  uniq,
  similarity,
  keyTerms,
  sentences,
  clampText,
};
