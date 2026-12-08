/**
 * ReleaseGate AI — Atlassian Forge Backend Entrypoint
 * Exposes 3 Rovo Agent Actions + Jira Issue Panel Resolver.
 */

import api, { route } from '@forge/api';
import Resolver from '@forge/resolver';
import { evaluateReleaseReadiness, analyzeBlockerGraph, normalizeIssue, buildJiraAdfComment } from './engine.js';

async function fetchJiraIssuesByJql(jql) {
  const safeJql = (jql || '').trim();
  if (!safeJql) {
    throw new Error('JQL query is required to scan Jira issues.');
  }
  const fields = 'summary,status,priority,issuetype,labels,assignee,issuelinks,description,updated';
  const res = await api.asApp().requestJira(
    route`/rest/api/3/search/jql?jql=${safeJql}&fields=${fields}&maxResults=100`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Jira search API failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.issues || [];
}

/** Rovo Action 1: scan-release-readiness */
export async function scanReleaseReadinessAction(payload) {
  const jql = payload?.jql || payload?.inputs?.jql;
  const issues = await fetchJiraIssuesByJql(jql);
  return evaluateReleaseReadiness(issues, `JQL: ${jql}`);
}

/** Rovo Action 2: detect-blocker-graph */
export async function detectBlockerGraphAction(payload) {
  const jql = payload?.jql || payload?.inputs?.jql;
  const issues = await fetchJiraIssuesByJql(jql);
  const normalized = issues.map(normalizeIssue);
  return {
    jql,
    scannedCount: normalized.length,
    ...analyzeBlockerGraph(normalized)
  };
}

/** Rovo Action 3: draft-release-go-nogo-comment */
export async function postAuditCommentAction(payload) {
  const issueKey = payload?.issueKey || payload?.inputs?.issueKey;
  const jql = payload?.jql || payload?.inputs?.jql || `parent = "${issueKey}" OR key = "${issueKey}"`;
  if (!issueKey || !/^[A-Z][A-Z0-9]+-\d+$/.test(issueKey)) {
    throw new Error(`Invalid Jira issue key: ${issueKey}`);
  }
  const issues = await fetchJiraIssuesByJql(jql);
  const audit = evaluateReleaseReadiness(issues, issueKey);
  const adfBody = buildJiraAdfComment(audit);

  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfBody })
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to post Jira comment (${res.status}): ${err.slice(0, 200)}`);
  }
  const created = await res.json();
  return { ok: true, issueKey, commentId: created.id, verdict: audit.verdict, score: audit.score };
}

/** Jira Issue Panel Custom UI Resolver */
const resolver = new Resolver();

resolver.define('getIssueReadiness', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) {
    return { error: 'No Jira issue context found.' };
  }
  const jql = `parent = "${issueKey}" OR issue in linkedIssues("${issueKey}") OR key = "${issueKey}"`;
  const issues = await fetchJiraIssuesByJql(jql);
  return evaluateReleaseReadiness(issues, `Issue ${issueKey}`);
});

resolver.define('postAuditToIssue', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  return postAuditCommentAction({ issueKey });
});

export const panelResolver = resolver.getDefinitions();
