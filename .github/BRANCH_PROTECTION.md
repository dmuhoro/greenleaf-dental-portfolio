# Branch Protection Checklist (main)

Configure this in GitHub:
Settings -> Branches -> Add branch protection rule for `main`

Required settings:
1. Require a pull request before merging
2. Require approvals: 1+
3. Dismiss stale approvals when new commits are pushed
4. Require status checks to pass before merging
5. Require branches to be up to date before merging
6. Restrict who can push to matching branches (optional for solo)
7. Include administrators
8. Disallow force pushes
9. Disallow branch deletion

Recommended required check name from CI:
- `quality`
