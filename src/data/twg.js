'use strict';

const api = require('@forge/api');

/**
 * Teamwork Graph access.
 *
 * Baton needs only a small part of the graph: which goals the work item rolls up
 * to, which pull requests and deployments it is linked to, and how much other
 * work is moving in the same space. Those are curated queries, so nothing has to
 * be registered per site and no Cypher is shipped.
 *
 * A scope the site did not grant comes back as an empty result rather than an
 * error, so "no data" and "not granted" look the same from here. When a query
 * fails outright the caller gets available:false and the brief is built from
 * Jira and Confluence alone.
 */

const DOC = 'Teamwork Graph';

function userAri(accountId) {
  return `ari:cloud:identity::user/${accountId}`;
}

function workItemAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

function spaceAri(cloudId, projectId) {
  return `ari:cloud:jira:${cloudId}:project/${projectId}`;
}

/* Values interpolated below are ARIs and ISO durations produced by this module,
   never free text, so they are safe to inline into the document. */
const q = (value) => JSON.stringify(String(value));

function spaceWorkItemsQuery(space, first = 25) {
  return `query baton_spaceWorkItems {
    jiraSpaceWorkItems(spaceAri: ${q(space)}, first: ${first}) {
      edges { node { __typename ... on JiraWorkItem { id key summary webUrl status { name } } } }
      pageInfo { hasNextPage }
    }
  }`;
}

function workItemCommentsQuery(id, since = 'P90D', first = 25) {
  return `query baton_comments {
    jiraWorkItemComments(id: ${q(id)}, since: ${q(since)}, first: ${first}) {
      edges { node { __typename ... on JiraWorkItemComment { id createdAt } } }
    }
  }`;
}

function workItemGoalsQuery(id) {
  return `query baton_goals {
    jiraWorkItemGoals(id: ${q(id)}) {
      edges { node { __typename ... on AtlassianGoal { id } } }
    }
  }`;
}

function workItemPullRequestsQuery(id) {
  return `query baton_pullRequests {
    jiraWorkItemLinkedExternalPullRequests(id: ${q(id)}) {
      edges { node { __typename ... on ExternalPullRequest { id } } }
    }
  }`;
}

function workItemDeploymentsQuery(id) {
  return `query baton_deployments {
    jiraWorkItemLinkedExternalDeployments(id: ${q(id)}) {
      edges { node { __typename ... on ExternalDeployment { id } } }
    }
  }`;
}

async function runGraph(query) {
  const response = await api.asUser().requestTeamworkGraph(query);
  let payload = null;
  try {
    payload = await response.json();
  } catch (error) {
    payload = null;
  }
  return { ok: response.status === 200 && payload && !payload.errors, status: response.status, payload };
}

function describe(result) {
  if (result.payload && Array.isArray(result.payload.errors) && result.payload.errors.length > 0) {
    return result.payload.errors.map((error) => error.message).join('; ').slice(0, 300);
  }
  return `HTTP ${result.status}`;
}

async function countConnection(query, errors) {
  try {
    const result = await runGraph(query);
    if (!result.ok) {
      errors.push(describe(result));
      return null;
    }
    const data = result.payload.data || {};
    const field = Object.keys(data)[0];
    const connection = field ? data[field] : null;
    const edges = (connection && connection.edges) || [];
    return { count: edges.length, items: edges.map((edge) => edge.node).filter(Boolean) };
  } catch (error) {
    errors.push(String((error && error.message) || error));
    return null;
  }
}

/**
 * Gather the cross-app signals for one work item.
 * @returns {Promise<{available: boolean, signals: Array, errors: Array}>}
 */
async function getSignals(issue, cloudId) {
  if (!cloudId || !issue || !issue.id) {
    return { available: false, signals: [], errors: ['No work item identity available'] };
  }

  const id = workItemAri(cloudId, issue.id);
  const space = issue.projectId ? spaceAri(cloudId, issue.projectId) : null;
  const errors = [];

  const [goals, pullRequests, deployments, spaceItems] = await Promise.all([
    countConnection(workItemGoalsQuery(id), errors),
    countConnection(workItemPullRequestsQuery(id), errors),
    countConnection(workItemDeploymentsQuery(id), errors),
    space ? countConnection(spaceWorkItemsQuery(space), errors) : Promise.resolve(null),
  ]);

  const signals = [];
  if (goals) {
    signals.push({
      source: DOC,
      label: 'Goals',
      value: goals.count === 0 ? 'Not linked to a goal' : `${goals.count} goal${goals.count > 1 ? 's' : ''} linked`,
      count: goals.count,
    });
  }
  if (pullRequests) {
    signals.push({
      source: DOC,
      label: 'Pull requests',
      value: `${pullRequests.count} linked pull request${pullRequests.count === 1 ? '' : 's'}`,
      count: pullRequests.count,
    });
  }
  if (deployments) {
    signals.push({
      source: DOC,
      label: 'Deployments',
      value: `${deployments.count} deployment${deployments.count === 1 ? '' : 's'} recorded`,
      count: deployments.count,
    });
  }
  if (spaceItems) {
    const others = spaceItems.items
      .filter((item) => item && item.key && item.key !== issue.key)
      .slice(0, 3)
      .map((item) => item.key);
    signals.push({
      source: DOC,
      label: 'Space activity',
      value:
        `${spaceItems.count} item${spaceItems.count === 1 ? '' : 's'} recently updated in this space` +
        (others.length > 0 ? ` (${others.join(', ')}…)` : ''),
      count: spaceItems.count,
      samples: others,
    });
  }

  return { available: signals.length > 0, signals, errors };
}

module.exports = {
  getSignals,
  runGraph,
  userAri,
  workItemAri,
  spaceAri,
  queries: {
    spaceWorkItemsQuery,
    workItemCommentsQuery,
    workItemGoalsQuery,
    workItemPullRequestsQuery,
    workItemDeploymentsQuery,
  },
};
