## Summary

<!-- Summarize what this PR does and why. 1-3 sentences. For releases, note the version (e.g., Release v1.2.0). -->

---

## Type of Change

<!-- Mark relevant options with an [x] -->

- [ ] Feature
- [ ] Bug fix
- [ ] Breaking change (also fill in "Breaking Changes / Migrations" below)
- [ ] Chore / Tooling / Refactor
- [ ] Docs
- [ ] Release (`dev` → `master` production promotion)
- [ ] Hotfix

---

## Related Issues

<!-- e.g. Closes #123, Relates to #456. Write "None" if not applicable. -->

---

## Changes & Technical Impact

<!-- List key architectural updates, API/schema changes, or grouped changelog items for a release. Group by app or package if this is a monorepo. -->

-

---

## Verification & Testing

<!-- Check all that apply and note how changes were verified. -->

- [ ] Unit tests added/updated and passing locally
- [ ] Integration / E2E tests verified locally
- [ ] Manual testing performed (specify environment/device or `N/A`)

---

## Breaking Changes / Migrations

<!-- Config, env var, schema, or API changes that others must act on. Write "None" if not applicable. If anything is listed here, tick "Breaking change" above. -->

---

## Screenshots / UI Demos / Logs (Optional)

<!-- Screenshots, screen recordings, or API response payloads showing visual or contract changes. -->

---

## General Checklist

- [ ] Code builds and lints cleanly
- [ ] Docs, comments, or README updated where needed
- [ ] No secrets, credentials, or debug code committed
- [ ] Branch is up to date with the target branch

---

## Release Checklist (only for PRs targeting `master`)

<!-- Delete this entire section for PRs into `dev`. -->

**Release version:** <!-- e.g. v1.2.0 -->
**Previous stable tag:** <!-- e.g. v1.1.0 -->

- [ ] All included PRs have been merged and reviewed in `dev`
- [ ] Full test suite passes on `dev`
- [ ] Version number and changelog updated
- [ ] Production environment variables and secrets verified
- [ ] Database/data migrations (if any) are backward-compatible
- [ ] Deployment or migration steps documented (if any)
- [ ] Merged with a merge commit (not squash), so `git revert -m 1` works
- [ ] Release will be tagged with the version above after merge

### Rollback Plan

- **Trigger:** <!-- e.g. error rate threshold, failed health check, critical bug -->
- **Primary:** redeploy the previous stable tag (noted above)
- **Secondary (code revert):** `git revert -m 1 <merge-sha>` on `master`. After a revert, merge the fix before re-merging `dev`, or "revert the revert", otherwise git will skip the reverted commits
- **Data / migrations reversible?** <!-- yes / no / N/A. If no, describe the mitigation -->
- **Verification after rollback:** <!-- e.g. health check, smoke test -->
- **Owner:** <!-- who decides and executes -->
