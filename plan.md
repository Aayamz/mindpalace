# Phase B + C Implementation Plan

## Overview
All pending UI/UX enhancements will be delivered sequentially, one feature at a time.

### Features to Implement
1. **Unread‑count badge** on the Activity page – shows how many pending drafts/tasks remain.
2. **Keyboard accessibility** – ensure all interactive elements are reachable via keyboard and have appropriate ARIA roles.
3. **Pipeline “Move to…” menu** on pipeline cards – context menu to change card column.
4. **Empty‑state UI for approvals** – friendly placeholder with a “Create draft” CTA.
5. **Linked draft → approval status** – visual indicator and navigation between draft and approval views.
6. **Overview KPI strip** – agent status cards + approvals‑pending badge that jumps to the approvals queue.
7. **Search command palette** – quick‑search overlay to filter memory, prospects, approvals, tasks.
8. **Responsive mobile layout** – larger tap targets, compact agent cards, adjusted spacing for narrow screens.

### Execution Approach
- Work sequentially; each feature gets its own branch/commit.
- Write unit tests for new UI components.
- Validate with visual regression and accessibility audits.
- Update documentation (`README`, `CONNECT-AGENT.md`) as needed.

### Success Criteria
- All features pass visual QA and accessibility checks.
- No regression in existing functionality.
- Code adheres to project style (Prettier, ESLint) and passes lint.
- Token file (`hub-tokens.txt`) remains untouched and secure.