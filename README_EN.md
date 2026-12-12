# OpenZupu · 开元族谱

OpenZupu is a self-hosted genealogy archive. Contributors can record people and relationships, cite the sources behind individual facts, and review a family book together.

[User guide](docs/USER_GUIDE_EN.md) · [中文](README.md) · [Live demo](https://openzupu-demo-web.vercel.app/login)

## Explore a book

On the demo login page, choose **Explore as a guest**. Guest access is read-only and public registration is disabled. The service may take a moment to wake up. Open a sample book, filter **People** by generation and select **Tree** on a row to start from that person. Keep real family records out of the public demo.

| Task | Available tools |
| --- | --- |
| Find records | Grid and list layouts, book search, aliases, generation and living-status filters |
| Edit profiles | Portraits, historical names, original date expressions, places, relatives, occupations, custom fields and citations |
| Check lineage | Ancestor and descendant views, fan charts, vertical Chinese print layouts and generation checks |
| Review and exchange | Statistics with linked people, timeline, map, GEDCOM and JSON imports, CSV and GraphML exports |

[apps/web](apps/web) uses Next.js, React and Tailwind CSS. [apps/api](apps/api) runs NestJS. Development and production use PostgreSQL with a shared [Prisma schema](packages/database/prisma/schema.prisma).

## Local installation

### Docker Compose

Install Docker with Compose v2. For a new checkout, run the following commands. Keep any existing configuration.

```sh
git clone https://github.com/yuancafe/openZupu.git
cd openZupu
cp -n .env.example .env
```

Set `POSTGRES_PASSWORD` and `JWT_SECRET` to separate, strong random values in your local `.env`. Use URL-safe characters such as hex for the database password. Keep this file private. Compose builds the internal database connection string.

```sh
docker compose up --build -d
docker compose ps
```

Open [the local login page](http://localhost:3000/login) and choose **Create account**. A fresh installation defaults to `DEMO_MODE=false` with no predefined accounts. Ports 3000 and 3001 bind to loopback only. PostgreSQL uses the `pgdata` volume. Use `docker compose down` to stop the stack. Removing the volume deletes its data. The API container runs `prisma db push` on startup. Back up the database and review schema changes before upgrading an existing installation.

### Native development

Use Node.js 22, pnpm 9 and a separate PostgreSQL 16 development database. Copy the template as above, then supply `DATABASE_URL` and `JWT_SECRET`. The database address must be reachable from your host. Only source a local file you have reviewed. Export variables to the child processes and build the database package first.

```sh
set -a
. ./.env
set +a
pnpm install --frozen-lockfile
pnpm --filter @openzupu/database build
pnpm --filter @openzupu/database db:push
pnpm dev
```

Use an empty development database for the first run. `db:push` changes the target schema. Visit the [web app](http://localhost:3000/login), [API health check](http://localhost:3001/api) and [API reference](http://localhost:3001/api/docs). Avoid assigning the same `PORT` to both services.

```sh
pnpm --filter api exec jest --runInBand
pnpm build
```

## Deployment

- Source development uses [master](https://github.com/yuancafe/openZupu/tree/master). The demo uses [main in a separate repository](https://github.com/yuancafe/openzupu-demo/tree/main). Update the two repositories independently. GitHub Actions runs CI. Vercel and Render deploy from their Git integrations.
- The [Render Blueprint](render.yaml) is **for the demo**. It sets `DEMO_MODE=true` and binds a separate `DEMO_DATABASE_URL`. The startup script seeds only when the user, project and place tables are empty. Keep the demo isolated from real records. For a private instance use `DATABASE_URL`, an independent `JWT_SECRET` and `DEMO_MODE=false`. Set `NODE_ENV=production` and `CORS_ORIGINS` to the allowed web origins, separated by commas. Use HTTPS in production.
- Configure Vercel with `apps/web` as its project root and allow access to workspace dependencies. At build time set `API_URL` or the compatible fallback `NEXT_PUBLIC_API_URL` to the upstream URL including `/api` and no credentials. The former takes precedence. The local default is `http://localhost:3001/api`. Docker uses `http://api:3001/api`. Next.js proxies same-origin browser requests under `/backend/*` to the API. Browser sessions use HttpOnly cookies. Rebuild the frontend after changing the upstream.
- After a release, verify `/api` on the API host and `/backend/auth/mode` and `/login` on the web host. Open a book and profile after signing in, then confirm the guest view is read-only.

## Data scope

Single-book exports omit cross-book links. JSON supports merging records into the same book. Keep database backups for full recovery. Federation searches only match deceased people explicitly marked `Public`. Anonymous federation queries are possible when no peer keys are configured. For OCR, federation and MCP endpoints, see `/api/docs` on your instance. Read the [user guide](docs/USER_GUIDE_EN.md) before sharing or importing records.

[MIT license](LICENSE)
