/**
 * ReleaseGate AI — Pure Deterministic Release Readiness & Dependency Graph Engine
 * Shared by Forge Rovo Agent actions, Jira Issue Panel resolver, and local standalone demo/tests.
 */

const DONE_CATEGORIES = new Set(['done', 'closed', 'resolved', 'released']);
const CRITICAL_PRIORITIES = new Set(['highest', 'blocker', 'critical', 'p0', 'p1']);
const HIGH_PRIORITIES = new Set(['high', 'p2']);

export function normalizeIssue(raw) {
  const fields = raw.fields || raw;
  const statusName = fields.status?.name || fields.status || 'To Do';
  const statusCategory = (fields.status?.statusCategory?.key || fields.statusCategory || statusName).toLowerCase();
  const priority = (fields.priority?.name || fields.priority || 'Medium').toLowerCase();
  const labels = (fields.labels || []).map(l => String(l).toLowerCase());
  const issueType = (fields.issuetype?.name || fields.issueType || 'Task').toLowerCase();
  const blockedBy = [];

  if (Array.isArray(fields.issuelinks)) {
    for (const link of fields.issuelinks) {
      const inwardName = (link.type?.inward || '').toLowerCase();
      if (link.inwardIssue && inwardName.includes('blocked')) {
        blockedBy.push(link.inwardIssue.key);
      }
    }
  } else if (Array.isArray(fields.blockedBy)) {
    blockedBy.push(...fields.blockedBy);
  }

  return {
    key: raw.key,
    summary: fields.summary || '(No summary)',
    status: statusName,
    isDone: DONE_CATEGORIES.has(statusCategory) || DONE_CATEGORIES.has(statusName.toLowerCase()),
    priority,
    isCritical: CRITICAL_PRIORITIES.has(priority),
    isHigh: HIGH_PRIORITIES.has(priority),
    issueType,
    isBug: issueType.includes('bug') || issueType.includes('incident') || labels.includes('regression'),
    assignee: fields.assignee?.displayName || fields.assignee || null,
    hasQaSignoff: labels.includes('qa-verified') || labels.includes('qa-passed') || Boolean(fields.qaVerified),
    hasRollbackPlan: labels.includes('rollback-ready') || Boolean(fields.rollbackReady) || /rollback/i.test(fields.description || ''),
    blockedBy: Array.from(new Set(blockedBy)),
    updatedDaysAgo: typeof fields.updatedDaysAgo === 'number' ? fields.updatedDaysAgo : 0
  };
}

/**
 * Traverses "is blocked by" links to detect active blocker chains and dependency cycles.
 */
export function analyzeBlockerGraph(normalizedIssues) {
  const byKey = new Map(normalizedIssues.map(i => [i.key, i]));
  const unresolvedBlockers = [];
  const cycles = [];

  for (const issue of normalizedIssues) {
    if (issue.isDone) continue;
    for (const blockerKey of issue.blockedBy) {
      const blocker = byKey.get(blockerKey);
      if (!blocker || !blocker.isDone) {
        unresolvedBlockers.push({
          blockedIssue: issue.key,
          blockedSummary: issue.summary,
          blockerKey,
          blockerStatus: blocker ? blocker.status : 'External / Unknown',
          blockerPriority: blocker ? blocker.priority : 'unknown'
        });
      }
    }
  }

  // DFS cycle detection across open dependency edges
  const visited = new Set();
  const stack = new Set();
  const seenCycleKeys = new Set();

  function dfs(key, path) {
    visited.add(key);
    stack.add(key);
    const node = byKey.get(key);
    for (const next of (node?.blockedBy || [])) {
      if (!byKey.has(next)) continue;
      if (!visited.has(next)) {
        dfs(next, [...path, next]);
      } else if (stack.has(next)) {
        const startIdx = path.indexOf(next);
        const cyclePath = [...path.slice(startIdx), next];
        const sig = [...cyclePath].slice(0, -1).sort().join('|');
        if (!seenCycleKeys.has(sig)) {
          seenCycleKeys.add(sig);
          cycles.push(cyclePath);
        }
      }
    }
    stack.delete(key);
  }

  for (const issue of normalizedIssues) {
    if (!visited.has(issue.key)) dfs(issue.key, [issue.key]);
  }

  // Compute longest unresolved dependency chain depth
  const memoDepth = new Map();
  function chainDepth(key, guard = new Set()) {
    if (memoDepth.has(key)) return memoDepth.get(key);
    if (guard.has(key)) return 0;
    const node = byKey.get(key);
    if (!node || node.isDone) return 0;
    guard.add(key);
    let maxChild = 0;
    for (const b of node.blockedBy) {
      const bn = byKey.get(b);
      if (!bn || !bn.isDone) {
        maxChild = Math.max(maxChild, 1 + chainDepth(b, guard));
      }
    }
    guard.delete(key);
    memoDepth.set(key, maxChild);
    return maxChild;
  }

  let maxChainDepth = 0;
  for (const issue of normalizedIssues) {
    maxChainDepth = Math.max(maxChainDepth, chainDepth(issue.key));
  }

  return {
    unresolvedBlockerCount: unresolvedBlockers.length,
    unresolvedBlockers,
    cycleCount: cycles.length,
    cycles,
    maxChainDepth
  };
}

/**
 * Computes deterministic 0-100 Release Readiness Score + Go / Conditional-Go / No-Go verdict.
 */
export function evaluateReleaseReadiness(rawIssues, releaseName = 'Current Release') {
  const issues = (rawIssues || []).map(normalizeIssue);
  if (issues.length === 0) {
    return {
      releaseName,
      score: 0,
      verdict: 'NO_GO',
      summary: 'No Jira issues matched the release scope JQL.',
      metrics: { total: 0, done: 0, completionPct: 0, openCriticalBugs: 0, qaCoveragePct: 0, unassignedOpen: 0 },
      blockers: { unresolvedBlockerCount: 0, unresolvedBlockers: [], cycleCount: 0, cycles: [], maxChainDepth: 0 },
      risks: [{ severity: 'CRITICAL', code: 'EMPTY_SCOPE', message: 'Release scope contains 0 issues. Verify JQL or fixVersion.' }],
      remediation: ['Confirm the release fixVersion or Epic parent key in Jira.']
    };
  }

  const total = issues.length;
  const doneIssues = issues.filter(i => i.isDone);
  const openIssues = issues.filter(i => !i.isDone);
  const completionPct = Math.round((doneIssues.length / total) * 100);

  const openCriticalBugs = openIssues.filter(i => i.isBug && i.isCritical);
  const openHighBugs = openIssues.filter(i => i.isBug && i.isHigh);
  const unassignedOpen = openIssues.filter(i => !i.assignee);
  const staleOpen = openIssues.filter(i => i.updatedDaysAgo >= 7);
  const qaVerifiedCount = issues.filter(i => i.hasQaSignoff).length;
  const qaCoveragePct = Math.round((qaVerifiedCount / total) * 100);
  const hasAnyRollbackPlan = issues.some(i => i.hasRollbackPlan);

  const blockers = analyzeBlockerGraph(issues);

  // Deterministic weighted scoring (starts at 100, deducts bounded penalties)
  let score = 100;
  const risks = [];
  const remediation = [];

  const incompletePenalty = Math.round(((100 - completionPct) / 100) * 35);
  score -= incompletePenalty;

  if (openCriticalBugs.length > 0) {
    score -= Math.min(40, openCriticalBugs.length * 25);
    risks.push({
      severity: 'CRITICAL',
      code: 'OPEN_CRITICAL_BUGS',
      message: `${openCriticalBugs.length} unresolved Critical/P0/P1 bug(s): ${openCriticalBugs.map(b => b.key).join(', ')}`
    });
    remediation.push(`Resolve or explicitly defer critical regression(s): ${openCriticalBugs.map(b => b.key).join(', ')}`);
  }

  if (blockers.cycleCount > 0) {
    score -= 20;
    risks.push({
      severity: 'CRITICAL',
      code: 'DEPENDENCY_CYCLE',
      message: `Circular blocker dependency detected: ${blockers.cycles.map(c => c.join(' -> ')).join('; ')}`
    });
    remediation.push(`Break circular Jira blocker link(s): ${blockers.cycles.map(c => c.join(' -> ')).join('; ')}`);
  }

  if (blockers.unresolvedBlockerCount > 0) {
    score -= Math.min(20, blockers.unresolvedBlockerCount * 8);
    risks.push({
      severity: 'HIGH',
      code: 'UNRESOLVED_BLOCKERS',
      message: `${blockers.unresolvedBlockerCount} open issue(s) are blocked upstream (max depth ${blockers.maxChainDepth}).`
    });
    remediation.push(`Clear upstream blocker tickets first: ${Array.from(new Set(blockers.unresolvedBlockers.map(b => b.blockerKey))).join(', ')}`);
  }

  if (openHighBugs.length > 0) {
    score -= Math.min(15, openHighBugs.length * 6);
    risks.push({
      severity: 'MEDIUM',
      code: 'OPEN_HIGH_BUGS',
      message: `${openHighBugs.length} open High-priority bug(s): ${openHighBugs.map(b => b.key).join(', ')}`
    });
  }

  if (qaCoveragePct < 70) {
    score -= 10;
    risks.push({
      severity: 'HIGH',
      code: 'LOW_QA_COVERAGE',
      message: `Only ${qaCoveragePct}% (${qaVerifiedCount}/${total}) of tickets carry a qa-verified label.`
    });
    remediation.push('Complete QA sign-off and apply `qa-verified` label to remaining release tickets.');
  }

  if (unassignedOpen.length > 0) {
    score -= Math.min(10, unassignedOpen.length * 4);
    risks.push({
      severity: 'MEDIUM',
      code: 'UNASSIGNED_WORK',
      message: `${unassignedOpen.length} open ticket(s) have no owner: ${unassignedOpen.map(u => u.key).join(', ')}`
    });
    remediation.push(`Assign owners for unowned open tickets: ${unassignedOpen.map(u => u.key).join(', ')}`);
  }

  if (!hasAnyRollbackPlan) {
    score -= 6;
    risks.push({
      severity: 'MEDIUM',
      code: 'MISSING_ROLLBACK',
      message: 'No release ticket documents a rollback plan or `rollback-ready` label.'
    });
    remediation.push('Attach a rollback runbook link or add `rollback-ready` verification to the release Epic.');
  }

  if (staleOpen.length > 0) {
    risks.push({
      severity: 'LOW',
      code: 'STALE_TICKETS',
      message: `${staleOpen.length} open ticket(s) untouched for 7+ days: ${staleOpen.map(s => s.key).join(', ')}`
    });
  }

  score = Math.max(0, Math.min(100, score));

  let verdict = 'GO';
  if (openCriticalBugs.length > 0 || blockers.cycleCount > 0 || score < 60) {
    verdict = 'NO_GO';
  } else if (blockers.unresolvedBlockerCount > 0 || qaCoveragePct < 80 || score < 85) {
    verdict = 'CONDITIONAL_GO';
  }

  if (remediation.length === 0) {
    remediation.push('All automated release gates passed. Ready for human release manager sign-off.');
  }

  return {
    releaseName,
    score,
    verdict,
    summary: `${releaseName}: ${verdict} (${score}/100) — ${doneIssues.length}/${total} done (${completionPct}%), ${openCriticalBugs.length} open critical bugs, ${blockers.unresolvedBlockerCount} unresolved blockers, ${qaCoveragePct}% QA verified.`,
    metrics: {
      total,
      done: doneIssues.length,
      open: openIssues.length,
      completionPct,
      openCriticalBugs: openCriticalBugs.length,
      qaCoveragePct,
      unassignedOpen: unassignedOpen.length,
      hasAnyRollbackPlan
    },
    blockers,
    risks,
    remediation
  };
}

/**
 * Formats an audit result into Atlassian Document Format (ADF) for Jira REST API v3 comments.
 */
export function buildJiraAdfComment(audit) {
  const riskBulletNodes = audit.risks.length
    ? audit.risks.map(r => ({
        type: 'listItem',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: `[${r.severity}] `, marks: [{ type: 'strong' }] },
              { type: 'text', text: r.message }
            ]
          }
        ]
      }))
    : [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'No release blockers or regressions detected.' }] }]
        }
      ];

  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: `ReleaseGate AI Audit — ${audit.verdict} (${audit.score}/100)` }]
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: audit.summary }]
      },
      {
        type: 'bulletList',
        content: riskBulletNodes
      }
    ]
  };
}
