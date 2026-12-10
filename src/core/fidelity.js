'use strict';

const { toPlainText, normalise } = require('./text');

const WEIGHTS = {
  description: 25,
  decisions: 25,
  documentation: 20,
  unanswered: 15,
  recency: 10,
  ownership: 5,
};

const ACCEPTANCE_RE = /(acceptance criteria|ac:|given[\s\S]{0,80}when[\s\S]{0,80}then|definition of done|done when|요구사항|인수 조건)/i;

function factor(name, weight, earned, detail) {
  return {
    name,
    weight,
    earned: Math.max(0, Math.min(weight, Math.round(earned))),
    detail,
  };
}

/**
 * Score how much of the context a newcomer needs is actually written down.
 * Deliberately rule-based: every point can be pointed at something in the item.
 *
 * @param {object} input
 * @param {object} input.issue  normalised issue summary (see data/jira.js)
 * @param {Array}  input.comments
 * @param {Array}  input.decisions
 * @param {Array}  input.pages   linked or discovered Confluence pages
 * @param {Array}  input.openQuestions
 * @param {string} [input.now]  ISO timestamp, injectable for tests
 */
function contextFidelity(input, now = new Date().toISOString()) {
  const issue = input.issue || {};
  const comments = input.comments || [];
  const decisions = input.decisions || [];
  const pages = input.pages || [];
  const questions = input.openQuestions || [];

  const description = normalise(toPlainText(issue.description));
  const descriptionLength = description.length;

  // 1. Is the work itself explainable?
  let descriptionScore = 0;
  let descriptionDetail = 'No description yet';
  if (descriptionLength >= 600) {
    descriptionScore = WEIGHTS.description;
    descriptionDetail = 'Detailed description';
  } else if (descriptionLength >= 250) {
    descriptionScore = WEIGHTS.description * 0.8;
    descriptionDetail = 'Description covers the basics';
  } else if (descriptionLength >= 80) {
    descriptionScore = WEIGHTS.description * 0.5;
    descriptionDetail = 'Short description';
  } else if (descriptionLength > 0) {
    descriptionScore = WEIGHTS.description * 0.2;
    descriptionDetail = 'One-liner description';
  }
  const hasAcceptance = ACCEPTANCE_RE.test(description);
  if (hasAcceptance && descriptionScore < WEIGHTS.description) {
    descriptionScore += 4;
    descriptionDetail += ' with acceptance criteria';
  }

  // 2. Were the decisions written down, or are they only in someone's head?
  const decisionScore = decisions.length === 0 ? 0 : decisions.length === 1 ? 15 : WEIGHTS.decisions;
  const decisionDetail =
    decisions.length === 0
      ? 'No decision recorded anywhere'
      : `${decisions.length} decision${decisions.length > 1 ? 's' : ''} on record`;

  // 3. Is there documentation to follow?
  const docScore = pages.length === 0 ? 0 : pages.length === 1 ? 12 : WEIGHTS.documentation;
  const docDetail =
    pages.length === 0
      ? 'No linked or related documentation'
      : `${pages.length} related page${pages.length > 1 ? 's' : ''}`;

  // 4. Questions nobody answered (deduction).
  const unansweredPenalty = Math.min(WEIGHTS.unanswered, questions.length * 5);
  const unansweredScore = WEIGHTS.unanswered - unansweredPenalty;

  // 5. Freshness: has anyone touched this recently?
  const lastActivity = latestDate([issue.updated, ...comments.map((c) => c.created)]);
  const ageDays = lastActivity ? Math.round((Date.parse(now) - Date.parse(lastActivity)) / 86400000) : null;
  let recencyScore;
  let recencyDetail;
  if (ageDays === null) {
    recencyScore = 0;
    recencyDetail = 'No activity recorded';
  } else if (ageDays <= 7) {
    recencyScore = WEIGHTS.recency;
    recencyDetail = 'Active this week';
  } else if (ageDays <= 21) {
    recencyScore = WEIGHTS.recency * 0.7;
    recencyDetail = `Last activity ${ageDays} days ago`;
  } else if (ageDays <= 60) {
    recencyScore = WEIGHTS.recency * 0.4;
    recencyDetail = `Last activity ${ageDays} days ago`;
  } else {
    recencyScore = 0;
    recencyDetail = `Stale - last activity ${ageDays} days ago`;
  }

  // 6. Does the item say who owns it?
  let ownershipScore = 0;
  let ownershipDetail = 'Unassigned';
  if (issue.assignee) {
    ownershipScore = 3;
    ownershipDetail = 'Has an assignee';
    if (issue.components && issue.components.length > 0) {
      ownershipScore = 4;
      ownershipDetail = 'Assignee and component set';
    }
    if (issue.priority) {
      ownershipScore = WEIGHTS.ownership;
      ownershipDetail = 'Assignee, component and priority set';
    }
  }

  const factors = [
    factor('description', WEIGHTS.description, descriptionScore, descriptionDetail),
    factor('decisions', WEIGHTS.decisions, decisionScore, decisionDetail),
    factor('documentation', WEIGHTS.documentation, docScore, docDetail),
    factor('unanswered', WEIGHTS.unanswered, unansweredScore, `${questions.length} unanswered`),
    factor('recency', WEIGHTS.recency, recencyScore, recencyDetail),
    factor('ownership', WEIGHTS.ownership, ownershipScore, ownershipDetail),
  ];

  const score = factors.reduce((sum, item) => sum + item.earned, 0);
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';

  const gaps = factors
    .filter((item) => item.earned < item.weight * 0.6)
    .map((item) => ({ name: item.name, detail: item.detail, lost: item.weight - item.earned }));

  return {
    score,
    grade,
    factors,
    gaps,
    summary:
      score >= 85
        ? 'Context travels with this item.'
        : score >= 70
          ? 'Mostly documented, a few gaps.'
          : score >= 50
            ? 'Half the context is missing.'
            : 'The context lives outside this item.',
  };
}

function latestDate(values) {
  let best = null;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (Number.isNaN(time)) continue;
    if (!best || time > Date.parse(best)) best = value;
  }
  return best;
}

module.exports = { contextFidelity, WEIGHTS };
