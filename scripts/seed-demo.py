#!/usr/bin/env python3
"""Seed a small, realistic scenario in the demo site for the Baton demo video.

Creates:
  PLAT-xxxx "Partner billing API: move to OAuth2 client credentials"
      with a description and a comment thread that contains two decisions,
      one unanswered question and one implementation note.
  PLAT-xxxx "Replace OAuth2 with api-key header for partner billing"
      a follow-up issue whose wording reverses the first decision.
  A Confluence page "Partner billing authentication - decision record".

Run:  ATLASSIAN_API_TOKEN=... python3 scripts/seed-demo.py --email you@example.com --site site.atlassian.net
"""
import argparse
import json
import os
import sys
import urllib.request
import urllib.error
import base64

def adf_text(*paragraphs):
    return {
        "type": "doc",
        "version": 1,
        "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": p}]}
            for p in paragraphs
        ],
    }

def adf_bullets(intro, items):
    content = [{"type": "paragraph", "content": [{"type": "text", "text": intro}]}] if intro else []
    content.append({
        "type": "bulletList",
        "content": [
            {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": item}]}]}
            for item in items
        ],
    })
    return {"type": "doc", "version": 1, "content": content}

class Client:
    def __init__(self, site, email, token):
        self.site = site
        self.auth = base64.b64encode(f"{email}:{token}".encode()).decode()

    def call(self, method, path, payload=None):
        url = f"https://{self.site}{path}"
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Authorization", f"Basic {self.auth}")
        req.add_header("Accept", "application/json")
        if data:
            req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=60) as response:
                body = response.read().decode()
                return json.loads(body) if body else {}
        except urllib.error.HTTPError as error:
            detail = error.read().decode()[:600]
            raise SystemExit(f"{method} {path} failed: {error.code} {detail}")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", default="one-atlas-edjs.atlassian.net")
    parser.add_argument("--email", required=True)
    parser.add_argument("--project", default="PLAT")
    args = parser.parse_args()

    token = os.environ.get("ATLASSIAN_API_TOKEN")
    if not token:
        raise SystemExit("ATLASSIAN_API_TOKEN is not set")

    client = Client(args.site, args.email, token)

    projects = client.call("GET", "/rest/api/3/project/search?maxResults=5&query=Platform")
    keys = [p["key"] for p in projects.get("values", [])]
    if args.project not in keys:
        print(f"warning: {args.project} not in {keys}")

    issue_type = client.call("GET", f"/rest/api/3/issue/createmeta/{args.project}/issuetypes")
    type_id = None
    for item in issue_type.get("issueTypes", []):
        if item["name"].lower() in ("story", "task"):
            type_id = item["id"]
            break
    if type_id is None and issue_type.get("issueTypes"):
        type_id = issue_type["issueTypes"][0]["id"]

    primary = client.call("POST", "/rest/api/3/issue", {
        "fields": {
            "project": {"key": args.project},
            "issuetype": {"id": type_id},
            "summary": "Partner billing API: move to OAuth2 client credentials",
            "description": adf_bullets(
                "Partner billing calls still authenticate with a shared api-key header. Security wants that gone before the next audit; the partner gateway already supports OAuth2 client credentials.",
                [
                    "All partner billing calls use OAuth2 client credentials tokens.",
                    "Tokens are cached for 10 minutes and refreshed 60 seconds before expiry.",
                    "A partner that sends the old api-key header still gets a successful response until the deprecation date.",
                    "Rollback: flip the partner-billing-auth feature flag to legacy.",
                ],
            ),
            "labels": ["billing", "auth"],
        },
    })
    primary_key = primary["key"]

    def comment(text):
        client.call("POST", f"/rest/api/3/issue/{primary_key}/comment", {"body": adf_text(text)})

    comment("Decision: partner billing moves to OAuth2 client credentials, and the legacy api-key header stays accepted until the 15 March deprecation date. Security signed off on that window.")
    comment("We agreed to keep the retry budget at 3 attempts with exponential backoff, same as the payments service. Token refresh failures count against that budget.")
    comment("Should we keep the legacy endpoint enabled for the top five partners past the deprecation date? Their release cycles are slower than ours.")
    comment("Implementation note: the token cache is Redis with a 10 minute TTL. Do not store client secrets in the config map, they go in the secret manager.")

    followup = client.call("POST", "/rest/api/3/issue", {
        "fields": {
            "project": {"key": args.project},
            "issuetype": {"id": type_id},
            "summary": "Replace OAuth2 with api-key header for partner billing calls",
            "description": adf_text(
                "Switch partner billing back to the api-key header instead of OAuth2 to simplify the gateway. Remove the token cache and the refresh job.",
                "This reverts the authentication change for partner billing and drops the client credentials flow.",
            ),
            "labels": ["billing", "auth"],
        },
    })

    spaces = client.call("GET", "/wiki/rest/api/space?limit=25")
    space_key = None
    for space in spaces.get("results", []):
        if not space.get("type") == "personal":
            space_key = space["key"]
            if "ENG" in space_key or "PLAT" in space_key:
                break
    if not space_key and spaces.get("results"):
        space_key = spaces["results"][0]["key"]

    page_body = (
        "<h1>Partner billing authentication</h1>"
        "<p>This page records why partner billing moved off the shared api-key header.</p>"
        "<h2>Decision</h2>"
        "<p>Decision: partner billing uses OAuth2 client credentials. The api-key header is accepted until 15 March, then disabled.</p>"
        "<h2>Why</h2>"
        "<p>The shared api-key could not be rotated per partner, so a single leak forced a full rotation for every integration.</p>"
    )
    page = client.call("POST", "/wiki/rest/api/content", {
        "type": "page",
        "title": f"Partner billing authentication - decision record ({primary_key})",
        "space": {"key": space_key},
        "body": {"storage": {"value": page_body, "representation": "storage"}},
    })

    print(json.dumps({
        "primary_issue": primary_key,
        "followup_issue": followup["key"],
        "confluence_page": {"id": page["id"], "title": page["title"], "space": space_key},
        "primary_url": f"https://{args.site}/browse/{primary_key}",
        "followup_url": f"https://{args.site}/browse/{followup['key']}",
    }, indent=2))

if __name__ == "__main__":
    main()
