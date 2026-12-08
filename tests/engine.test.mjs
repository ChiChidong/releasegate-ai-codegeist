import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateReleaseReadiness, analyzeBlockerGraph, normalizeIssue, buildJiraAdfComment } from '../src/engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

console.log('Running ReleaseGate AI (Codegeist 2026 Forge App) Unit Tests...');

// Test 1: Forge manifest.yml structure verification
const manifestText = fs.readFileSync(path.join(root, 'manifest.yml'), 'utf8');
assert.match(manifestText, /rovo:agent:/, 'Must declare rovo:agent module');
assert.match(manifestText, /jira:issuePanel:/, 'Must declare jira:issuePanel module');
assert.match(manifestText, /scan-release-readiness/, 'Must declare scan-release-readiness action');
assert.match(manifestText, /detect-blocker-graph/, 'Must declare detect-blocker-graph action');
assert.match(manifestText, /read:jira-work/, 'Must declare read:jira-work scope');
console.log('  [PASS] Test 1: Forge manifest.yml modules & scopes valid');

// Test 2: Circular Blocker Dependency Detection + NO_GO verdict
const blockedRelease = [
  {
    key: 'PAY-104',
    fields: {
      summary: 'Checkout crash on USD',
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      priority: { name: 'Blocker' },
      issuetype: { name: 'Bug' },
      labels: ['regression'],
      assignee: { displayName: 'Jihun' },
      issuelinks: [{ type: { inward: 'is blocked by' }, inwardIssue: { key: 'PAY-108' } }]
    }
  },
  {
    key: 'PAY-108',
    fields: {
      summary: 'FX rounding dependency',
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      priority: { name: 'High' },
      issuetype: { name: 'Task' },
      labels: [],
      assignee: { displayName: 'Sora' },
      issuelinks: [{ type: { inward: 'is blocked by' }, inwardIssue: { key: 'PAY-104' } }]
    }
  }
];
const auditBlocked = evaluateReleaseReadiness(blockedRelease, 'v2.4.0');
assert.equal(auditBlocked.verdict, 'NO_GO', 'Open blocker bug + cycle must trigger NO_GO');
assert.equal(auditBlocked.blockers.cycleCount, 1, 'Must detect exact 1 dependency cycle');
assert.ok(auditBlocked.risks.some(r => r.code === 'OPEN_CRITICAL_BUGS'));
assert.ok(auditBlocked.risks.some(r => r.code === 'DEPENDENCY_CYCLE'));
console.log(`  [PASS] Test 2: Blocker cycle & critical bug NO_GO gate (score=${auditBlocked.score})`);

// Test 3: Transitive blocker chain depth (A -> B -> C)
const chainIssues = [
  { key: 'ENG-1', status: 'To Do', blockedBy: ['ENG-2'] },
  { key: 'ENG-2', status: 'In Progress', blockedBy: ['ENG-3'] },
  { key: 'ENG-3', status: 'To Do', blockedBy: [] }
].map(normalizeIssue);
const graph = analyzeBlockerGraph(chainIssues);
assert.equal(graph.cycleCount, 0);
assert.equal(graph.maxChainDepth, 2, 'ENG-1 -> ENG-2 -> ENG-3 has depth 2');
assert.equal(graph.unresolvedBlockerCount, 2);
console.log('  [PASS] Test 3: Transitive blocker chain depth calculation exact');

// Test 4: Conditional Go when tickets done but QA sign-off incomplete
const condIssues = [
  { key: 'APP-1', status: 'Done', priority: 'High', labels: ['qa-verified', 'rollback-ready'], assignee: 'Minji' },
  { key: 'APP-2', status: 'Done', priority: 'Medium', labels: [], assignee: 'Sora' },
  { key: 'APP-3', status: 'In Review', priority: 'Medium', labels: [], assignee: 'Jihun' }
];
const auditCond = evaluateReleaseReadiness(condIssues, 'v2.4.1');
assert.equal(auditCond.verdict, 'CONDITIONAL_GO', 'Incomplete QA coverage without critical bugs should be CONDITIONAL_GO');
console.log(`  [PASS] Test 4: Conditional Go verdict verified (score=${auditCond.score})`);

// Test 5: Clean GO release
const cleanIssues = [
  { key: 'REL-1', status: 'Done', priority: 'High', labels: ['qa-verified', 'rollback-ready'], assignee: 'Minji' },
  { key: 'REL-2', status: 'Done', priority: 'Critical', issueType: 'Bug', labels: ['qa-verified'], assignee: 'Sora' }
];
const auditGo = evaluateReleaseReadiness(cleanIssues, 'v2.5.0');
assert.equal(auditGo.verdict, 'GO');
assert.equal(auditGo.score, 100);
console.log('  [PASS] Test 5: Clean GO release scores 100/100');

// Test 6: Jira REST v3 Atlassian Document Format (ADF) comment generation
const adf = buildJiraAdfComment(auditBlocked);
assert.equal(adf.type, 'doc');
assert.equal(adf.version, 1);
assert.equal(adf.content[0].type, 'heading');
assert.match(adf.content[0].content[0].text, /NO_GO/);
console.log('  [PASS] Test 6: Jira v3 ADF audit comment schema valid');

console.log('\nALL 6 CODEGEIST 2026 RELEASEGATE AI UNIT TESTS PASSED!');
