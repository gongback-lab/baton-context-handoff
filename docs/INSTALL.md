# Installing Baton (for judges)

Baton is a Forge app. You need:

- a Jira Cloud site where you are an admin,
- the app installed once (installation link below), and
- at least one issue with a comment or two, so the brief has something to read.

Teamwork Graph signals need the site to grant the graph scopes at install time. Everything else works without them.

## 1. Install from the link

Installation link:

```
https://developer.atlassian.com/console/install/8af4b44d-8907-4da1-a1ef-09e70e8d2aa1?signature=AYABeFthlleP5jh2im6csYAdk3UAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBSaUZhWEZhhAVWb%2BQOGfWOgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFW%2BbSO6zED08A6LzgIBEIA7TCtdpH%2FkBKPK030LFLES1YEr%2FF3tSiPIu%2FwBLRhKFAm6z75sVHgcM1E%2BQv%2BQ7MTcgbFeON7NMYuVJTYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE17GTUTMo2mdfABWF4J2%2F8AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM%2BGJfEMcRv5iMfMA4AgEQgDuFUec7VdfLTkubxY1Ba2A33JkRp0%2BnIWsvsNXJVQvEJumpVZrsZh%2BdS8EyG1eymWJMJ0d10gZO4vrxBwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAbfeHNbyUIYCOsmf7rp19R8AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx7ZiPfthBUvJfdgEoCARCAO779tbUrzJFPNG%2F4XxDiV4oTXxY2BnGOE2VwNw14ZZP2jg2Wq%2BsSsY2XmES2j6vZNoDx8zhfVdCCYfZLAgAAAAAMAAAQAAAAAAAAAAAAAAAAAADdxBONbV27%2B%2FCF1UCtvqj%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKpUFYS9az%2B0LfyMcl%2BIzcuAURxKMNOwc61eoHHx%2FNTnEAGQPMLpMsoI6%2FQxeW1I%2FQPPbTuUYFpnpAzQ%2Fkaf23Dt7g%3D&product=jira&product=confluence
```

1. Open the link while signed in as a site admin.
2. Choose the Jira site, review the scopes, and approve. The app asks for read access to Jira work items, comment posting, Confluence content search, Forge app storage, and read-only Teamwork Graph scopes.
3. Wait for the "installed" confirmation.

If your site admin restricts third-party app installs, ask them to allow this app, or install it on a free developer site (`forge site provision`).

## 2. Open the panel

1. Open any issue in Jira (for example an issue with two or three comments).
2. Above the description, open **Apps** (or the app row) and choose **Baton**.
3. The panel renders: fidelity score, decisions with sources, open questions, related work, cross-app signals.

First render takes a few seconds: it reads the issue, the comments, searches Jira and Confluence, and queries Teamwork Graph.

## 3. Try the Rovo agent

1. In Jira, open the chat (**Rovo**), and pick the **Baton** agent from the agent list (Agents → Baton). Baton is an app agent, so it only sees the site it is installed on.
2. Ask: *"What do I need to know to take over PROJ-123?"* (use a real issue key with some history).
3. Baton calls `build-handoff-brief`, then answers with the decisions on record, the open questions and the gaps — quoting each decision with its source.

## 4. Try the MCP tools

The app exposes its four actions as MCP tools:

```
https://mcp.atlassian.com/forge/8af4b44d-8907-4da1-a1ef-09e70e8d2aa1
```

1. As a site or org admin, go to **Atlassian Administration → Apps → Sites → your site → Connected apps**, open **Baton**, and turn on the tools you want to expose.
2. Add the URL above as a remote MCP server in your client (Claude Desktop, Cursor, or any MCP-compatible agent).
3. The client opens an OAuth consent screen; choose the site and approve.
4. Ask the client: *"Use Baton to build a handoff brief for PROJ-123"* — it will call `build-handoff-brief` and get the same JSON the Rovo agent gets.

## 5. Optional: seed the demo scenario

`scripts/seed-demo.py` creates the exact scenario from the video in your own site: a decision thread, an unanswered question, a Confluence decision record, and a follow-up issue that reverses a decision.

```bash
export ATLASSIAN_API_TOKEN=...     # an API token for your own account
python3 scripts/seed-demo.py --email you@example.com --site your-site.atlassian.net
```

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| Panel shows "Teamwork Graph returned no cross-app signals" | The graph scopes were not granted at install, or the site has no graph data yet. The rest of the brief still works. |
| "Related work" is empty | No other issue or page shares enough terms with this one. Try an item with a longer description or a component. |
| Posting the brief fails with 403 | The app is installed without `write:jira-work`, or the user cannot comment on that issue. |
