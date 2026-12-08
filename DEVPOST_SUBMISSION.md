# Codegeist 2026 Submission Kit — `ReleaseGate AI` (\$120,000 USD Pool)

- **Hackathon:** Atlassian Codegeist 2026 (Devpost)
- **Deadline:** **December 22, 2026, 12:00 PM PT** (한국시간 2026-12-23 오전 05:00)
- **Target Main Category:** **Apps for Software Teams** (1st \$15,000 / 2nd \$8,000 / 3rd \$5,000)
- **Target Bonus Category:** **Best Rovo Agents / Assignable Agents** (\$1,500 USD × multiple winners!)
- **First 300 Eligible Submissions:** Official Atlassian Developer Swag Pack!

---

## 1. 3-Command Forge Deployment Guide (When Ready to Ship)
1. Create a free Atlassian Developer Jira Cloud site: https://developer.atlassian.com/platform/forge/getting-started/
2. Install Forge CLI & log in:
   ```powershell
   npm.cmd install -g @forge/cli
   forge login
   ```
3. Inside `codegeist-2026-forge-app/`, register, deploy, and install onto your Jira site:
   ```powershell
   npm.cmd install
   forge register
   forge deploy
   forge install --product jira
   ```
4. Share the generated Forge distribution/installation link on Devpost!

---

## 2. Copy-Paste Devpost Write-Up

### Project Name
`ReleaseGate AI — Autonomous Ship-Readiness & Blocker Graph Rovo Agent`

### Tagline
`Deterministic Jira release-readiness scoring, circular blocker detection & Rovo Go/No-Go auditing.`

### Inspiration
Before every software release, engineering managers manually inspect dozens of Jira tickets, nested "is blocked by" links, open P0/P1 regressions, and missing QA labels. One overlooked blocker cycle or unverified regression causes a broken production rollout. **ReleaseGate AI** puts an autonomous, strictly grounded **Atlassian Rovo Agent** plus a native **Jira Issue Panel** directly inside Jira Cloud.

### What it does
- **Deterministic Readiness Engine (`scan-release-readiness`):** Evaluates any release `fixVersion` or Epic JQL to compute a transparent 0–100 score and `GO` / `CONDITIONAL_GO` / `NO_GO` verdict across completion rate, open P0/P1 bugs, `qa-verified` coverage, unassigned open work, and rollback readiness.
- **Transitive Blocker & Cycle Detector (`detect-blocker-graph`):** Traverses Jira `issuelinks` using DFS to pinpoint upstream blockers, deepest critical-path chains, and circular deadlocks (`PAY-104 -> PAY-108 -> PAY-104`).
- **Auditable Sign-Off Commenting (`draft-release-go-nogo-comment`):** Posts a structured Atlassian Document Format (ADF) Go/No-Go report straight onto the release Epic only when requested by a human release owner.
- **Jira Issue Panel (`releasegate-issue-panel`):** Live visual dashboard showing verdict gates, risk severity breakdown, and Rovo action traces.

### Built With
Atlassian Forge (`nodejs22.x`), Atlassian Rovo (`rovo:agent` + 3 `action` modules), Jira REST API v3 (JQL search + ADF comments), Forge Custom UI, Node.js automated test suite (6/6 passing).
