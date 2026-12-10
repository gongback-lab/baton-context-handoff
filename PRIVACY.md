# Privacy and data handling

Baton is a Forge app. It runs on Atlassian's Forge platform, inside the site where it is installed.

## What Baton reads

On demand, when a person opens the panel or an agent calls a tool:

- the Jira issue the panel is open on: summary, description, status, assignee, reporter, priority, components, labels, dates;
- that issue's comments (up to the 100 most recent);
- Jira issues that share terms with it (summary, status, key);
- Confluence pages that share terms with it, and the body of up to three of those pages;
- from Teamwork Graph: goals linked to the issue, linked pull requests and deployments, and a count of recently updated work items in the same Jira space.

Everything is read with the permissions of the person using the app. Baton cannot see anything that person cannot see.

## What Baton stores

- Notes the user explicitly saves against an issue: the note text and a creation timestamp, in Forge app storage, scoped to the installation.
- No account IDs, no email addresses, no issue content is copied into that storage.

Forge app storage is hosted by Atlassian for the installation and is removed when the app is uninstalled.

## What Baton sends outside Atlassian

Nothing. Baton makes no calls to any endpoint outside the Atlassian site and the Forge runtime. It contains no analytics, no telemetry and no third-party SDK.

## What Baton writes

- A comment on an issue, only when a person presses **Post brief as comment** in the panel or an agent calls `save-handoff-note` with `postComment: true` after the user approved the text.

## Retention

- Saved notes: until overwritten (25 per issue), or until the app is uninstalled.
- Nothing else is retained between requests.

## Contact

Open an issue in this repository.
