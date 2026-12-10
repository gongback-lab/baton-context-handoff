import Resolver from '@forge/resolver';
import { storage } from '@forge/api';

import { analyseIssue } from '../core/analyze';
import { briefToAdf } from '../core/adf';
import jira from '../data/jira';

const resolver = new Resolver();

/** Brief for the issue the panel is rendered on. */
resolver.define('getBrief', async ({ payload, context }) => {
  const { issueKey, cloudId, siteUrl } = payload || {};
  if (!issueKey) {
    return { ok: false, error: 'No issue key in the panel context.' };
  }
  try {
    const brief = await analyseIssue(issueKey, { cloudId, siteUrl });
    return { ok: true, brief };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});

/** Save a note the person wrote or approved, optionally posting it as a comment. */
resolver.define('saveNote', async ({ payload, context }) => {
  const { issueKey, cloudId, note, postComment, brief } = payload || {};
  if (!issueKey || !note || !note.trim()) {
    return { ok: false, error: 'A note is required.' };
  }
  try {
    const key = `handoff:${cloudId || 'unknown'}:${issueKey}`;
    const existing = (await storage.get(key)) || [];
    const notes = [{ note: note.trim(), createdAt: new Date().toISOString() }, ...existing].slice(0, 25);
    await storage.set(key, notes);

    if (postComment) {
      if (brief && brief.issue) {
        await jira.postCommentDoc(issueKey, briefToAdf(brief));
      } else {
        await jira.postComment(issueKey, note.trim());
      }
    }
    return { ok: true, savedNotes: notes.length, commented: Boolean(postComment) };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});

/** Notes saved against this issue, newest first. */
resolver.define('getNotes', async ({ payload }) => {
  const { issueKey, cloudId } = payload || {};
  if (!issueKey) return { ok: false, error: 'No issue key.' };
  try {
    const notes = (await storage.get(`handoff:${cloudId || 'unknown'}:${issueKey}`)) || [];
    return { ok: true, notes };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});

export const handler = resolver.getDefinitions();
