# ChannelOps

Write once. Deliver everywhere. Track every response.

ChannelOps is a multi-tenant B2B platform for sending announcements and recurring reminders to
partners across messaging platforms (Slack, Teams, WhatsApp, Telegram, email, SMS and more),
then tracking who confirmed.

+--------------------+-----------------------------------------------------------------+
| Read this          | For                                                             |
+====================+=================================================================+
| `SAAS_PRD.md`      | the product spec                                                |
+--------------------+-----------------------------------------------------------------+
| `CLAUDE.md`        | the stack, naming rules, migration rules and definition of done |
+--------------------+-----------------------------------------------------------------+
| `CONTRIBUTING.md`  | how to make a change: branch, pull request, checks, release     |
+--------------------+-----------------------------------------------------------------+
| `deploy/README.md` | deploying to AWS, redeploying and tearing down                  |
+--------------------+-----------------------------------------------------------------+

The backlog (DEV-001 onwards) is in this repository's [Issues tab](https://github.com/obynonwane/channelops/issues) and on the
project board "Cloud Infrastructure and CI/CD".

## The four apps

Each app is self-contained, with its own `package.json` and `node_modules`.

+-----------+----------------------------------------+------+
| App       | What it is                             | Port |
+===========+========================================+======+
| `web/`    | Next.js customer app                   | 3000 |
+-----------+----------------------------------------+------+
| `api/`    | Hono REST API and webhook intake       | 3001 |
+-----------+----------------------------------------+------+
| `admin/`  | Next.js internal admin panel           | 3002 |
+-----------+----------------------------------------+------+
| `worker/` | BullMQ jobs: sends, reminders, polling | none |
+-----------+----------------------------------------+------+

## Run it locally

You need Node 22 and Docker.

**Everything in containers (no accounts needed).** This builds all four apps from source and starts a
local Postgres and Redis alongside them:

```bash
docker compose up --build
```

Open web http://localhost:3000, API http://localhost:3001, admin http://localhost:3002.

Stop it with `docker compose down`. Reset it to an empty database with `docker compose down -v` (this deletes the
project's two named volumes, `pgdata` and `redisdata`, never a hosted database). Check the services with `docker compose ps`.

Optional settings (OAuth keys, email) go in each app's own env file, copied from its `.env.example`.

**Apps on your machine.** Start Postgres and Redis yourself, copy `api/.env.example` to `api/.env`
and fill in `DATABASE_URL`, `REDIS_URL` and `BETTER_AUTH_SECRET`. Then, in a separate terminal each:

```bash
cd api    && npm install && npm run dev
cd worker && npm install && npm run dev
cd web    && npm install && npm run dev
cd admin  && npm install && npm run dev
```

The API applies database migrations when it starts.

> **Careful with `DATABASE_URL`.** The API's integration tests create and delete real users and
> organisations in whatever database it points to. Never run `npm test` in `api/` against a hosted
> or production database. Use a throwaway local one.

## Check your work

```bash
cd api    && npm run typecheck && npm test
cd worker && npm run typecheck && npm test
cd web    && npm run typecheck && npm test
cd admin  && npm run typecheck
```

## Releases

Pushing to `main` builds and publishes images. Tagging `vX.Y.Z` publishes a release to deploy.
See `CONTRIBUTING.md` for the workflow and `deploy/README.md` for how a release reaches the server.

## License

All rights reserved. The code is public so it can be read and reviewed, not reused. See `LICENSE`.
