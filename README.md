# ReleaseGate AI — Autonomous Jira Ship-Readiness & Blocker Graph Rovo Agent

Built for **Atlassian Codegeist 2026** (Apps for Software Teams + Best Rovo Agents).

## Overview
**ReleaseGate AI** combines an autonomous **Atlassian Rovo Agent** (`rovo:agent` + 3 typed `action` modules) with a native **Jira Issue Panel** (`jira:issuePanel`) inside Jira Cloud to eliminate broken production rollouts caused by overlooked P0/P1 regressions, missing QA sign-offs, and circular "is blocked by" deadlocks.

## Rovo Agent Actions & Capabilities
1. **`scan-release-readiness`:** Evaluates Jira release issues via REST API v3 JQL search to compute a transparent 0–100 score and `GO` / `CONDITIONAL_GO` / `NO_GO` verdict across completion rate, open P0/P1 bugs, `qa-verified` coverage, unassigned work, and rollback plans.
2. **`detect-blocker-graph`:** Performs DFS over Jira `issuelinks` to detect upstream blockers, deepest critical-path chains, and circular blocker deadlocks (`PAY-104 -> PAY-108 -> PAY-104`).
3. **`draft-release-go-nogo-comment`:** Generates and posts a structured Atlassian Document Format (ADF) Go/No-Go sign-off audit comment directly onto the release Epic upon human confirmation.
4. **Native Jira Issue Panel (`releasegate-issue-panel`):** Real-time visual gate status, risk breakdown, and Rovo trace panel.

## Local Tests & Forge Deployment
```bash
npm install
npm test          # 6/6 unit & manifest conformance tests
forge login
forge register
forge deploy
forge install --product jira
```
