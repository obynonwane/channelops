# Contributing

How a change gets from an idea to `main` to a running server. Product and code rules (stack,
naming, migrations, definition of done) are in `CLAUDE.md`. This file is the workflow.

## The rule

**Nothing goes straight to `main`.** Every change is a branch, then a pull request (PR), then a merge.
Pushing to `main` builds and publishes container images, so a direct push ships immediately.

GitHub can enforce this with branch protection, but this is a private repository on the free plan,
where that feature is not available. So it works by agreement. Follow it anyway.

## Step by step

1. **Pick the work.** Backlog issues live in `obynonwane/devops-cloud-project` (project board
   "Cloud Infrastructure and CI/CD"). Note the issue ID, for example DEV-046.
2. **Branch from an up-to-date `main`.**
   ```bash
   git checkout main && git pull
   git checkout -b fix/short-description
   ```
   Prefixes: `feat/`, `fix/`, `docs/`, `chore/`, `refactor/`, `test/`.
3. **Make the change.** Keep one purpose per branch. Follow `CLAUDE.md`: no `any`, Zod on external
   input, routes handle HTTP and services hold logic, and every new route, service or sender gets a test.
4. **Run the checks** for every app you touched (see below). They must pass before you open the PR.
5. **Commit** with the format in `CLAUDE.md`: `type: short summary`, then bullets that name the test files.
6. **Push the branch and open a PR into `main`.** Fill in the PR template. Link the backlog issue, for
   example `Refs obynonwane/devops-cloud-project#46`.
7. **Review.** Run `/code-review` on the PR in Claude Code and read the findings. Fix what is real, and say
   in the PR what you accepted or declined and why. Wait for the PR checks (image builds, secret scan).
8. **Merge it yourself** once checks are green and you have reviewed it. Delete the branch.
9. **Update the backlog issue.** Move it on the board and add the PR link as evidence.

## Checks before a PR

```bash
cd api    && npm run typecheck && npm test
cd worker && npm run typecheck && npm test
cd web    && npm run typecheck && npm test
cd admin  && npm run typecheck
```

- **Never run the API tests against a hosted or production database.** They create and delete real
  users and organisations in whatever `DATABASE_URL` points to. Use a throwaway local Postgres.
  (Moving this into CI with a disposable database is backlog item DEV-048.)
- If you changed a page, run it and check the golden path in a browser, in light and dark mode.
- If you added a migration, it needs a working DOWN, and it must replay on an empty database.

## Releasing

A merge to `main` publishes images tagged with the commit and `latest`. Deploying uses a version tag.

1. Make sure everything you want is merged and the `main` build is green.
2. Tag and push: `git tag v0.2.0 && git push origin v0.2.0`. Wait for that build to finish.
3. If the API contract changed, release api and web **together** (same tag), or old web images
   will call endpoints that moved.
4. Set `channelops_release.tag` in `deploy/ansible/group_vars/all/main.yml` and run the deploy.
   Steps are in `deploy/README.md` ("Deploy a new release", "Redeploy").

Rolling back the code means deploying the previous tag. The database does not roll back; see
`deploy/REFERENCE.md#migrations-and-rollback`.

## Secrets and files that never get committed

Real `.env` files, `terraform.tfvars`, `backend.hcl`, `hosts.ini`, the Ansible vault, Terraform state,
private keys and tokens. Each has a committed `.example`. If a secret is ever committed, treat it as
leaked: rotate it first, then clean the history.
