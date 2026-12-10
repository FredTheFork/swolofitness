# SWOLO — Running the Backend in GitHub Codespaces

| | |
|---|---|
| Status | Implemented. The dev container builds and checks in hosted CI (run 48360210708), `pnpm check:devcontainer` passes, and the stack scripts pass in the hosted `backend.yml` local-stack job. No Codespace session has been run yet |
| Last reviewed | 2026-12-09 |
| Authority | The GitHub Codespaces path for the backend: create, start, ports, public origins, Appetize, limits |
| Companions | [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md), [`APPETIZE_TESTING.md`](APPETIZE_TESTING.md), [`DEPLOYMENT.md`](DEPLOYMENT.md) |

---

## 1. What this gives you

GitHub Codespaces runs the development environment in the cloud, in a browser
or in VS Code. This repository now includes:

- `.devcontainer/devcontainer.json` — Node.js 24, pnpm, Docker-in-Docker and the
  three forwarded ports.
- `.devcontainer/post-create.sh` — installs the workspace dependencies once.
- `./scripts/dev-codespace` — starts the real backend and makes only the API and
  realtime ports public.

The result is the same real stack as a laptop run: PostgreSQL/PostGIS, Redis,
Mailpit, the API, the realtime process and the worker. The app and the backend
are reachable over HTTPS and WSS from the public internet, so Appetize can use
them. You do not need `cloudflared`, a Mac or a paid service.

A Codespace is **environment A/B**, not production. Use test accounts only.

## 2. Create the codespace

1. Open the repository on GitHub: <https://github.com/FredTheFork/swolofitness>.
2. Press **Code** → **Codespaces** → **Create codespace on main**.
3. Keep the default 2-core machine. Press **Create codespace**.
4. Wait for the container build and the post-create command. The first start
   takes a few minutes. The last line is:

   ```text
   SWOLO dependencies are installed.
   Run ./scripts/dev-codespace to start the backend and share the two app ports.
   ```

If the build fails, open the creation log and read the first error. A common
cause is a repository policy that blocks the Docker feature; ask the repository
owner to allow Docker-in-Docker.

## 3. Start the backend

In the Codespace terminal, run one command:

```bash
./scripts/dev-codespace
```

It does five things:

1. Generates `.env.local` with throwaway local secrets.
2. Points `APP_ORIGIN` and `REALTIME_URL` at the Codespace public origins.
3. Starts PostgreSQL/PostGIS, Redis and Mailpit, applies the migrations and
   seeds the map fixtures.
4. Starts the API, realtime and worker processes and waits for readiness.
5. Makes ports 3000 and 3001 public with the `gh` command, then prints the two
   public origins.

The first run takes about 2–4 minutes. Later runs are faster.

Plain `./scripts/dev-up` also works. It does not change port visibility, so the
origins stay private and only you can open them.

## 4. The URLs

The command prints two origins like these:

```text
API       https://<codespace-name>-3000.app.github.dev
Realtime  wss://<codespace-name>-3001.app.github.dev
```

Use the exact printed values. Do not guess the codespace name or the domain.
The same values appear in the **Ports** panel:

| Port | Service | Visibility |
|---|---|---|
| 3000 | API (member API, health, map fixtures) | **Public** |
| 3001 | Realtime WebSocket | **Public** |
| 8025 | Mailpit inbox | Private |
| 3002 | Admin listener | Never forwarded |
| 5432 | PostgreSQL | Never forwarded |
| 6379 | Redis | Never forwarded |
| 1025 | Mailpit SMTP | Never forwarded |

Check the public API from the terminal:

```bash
curl -fsS "https://<codespace-name>-3000.app.github.dev/health/ready"
```

A `200` response proves the route through GitHub's proxy works. Check the whole
local stack with:

```bash
./scripts/dev-health
```

If `gh` could not change the visibility, do it by hand: open the **Ports** tab,
right-click port 3000, choose **Port Visibility** → **Public**, then do the same
for port 3001. A port can stay private when an organisation policy blocks public
ports. In that case use the Quick Tunnel path in
[`APPETIZE_TESTING.md`](APPETIZE_TESTING.md) instead.

## 5. Read the test email

Open the **Ports** panel and open the forwarded URL for port 8025. Mailpit runs
there. It is private to your GitHub account and is not part of the API port.

Registration and recovery emails appear in Mailpit. The verification link uses
the `swolo://auth/verify-email?token=...` form. To confirm the account, use the
`curl` step in [`APPETIZE_TESTING.md`](APPETIZE_TESTING.md) §6 against the
Codespace API origin.

## 6. Test in Appetize

Codespaces replaces the Cloudflare Quick Tunnel in the Appetize path:

1. Keep the codespace running and keep ports 3000 and 3001 public.
2. Open **Actions** → **appetize** → **Run workflow**.
3. Set:
   - `api_base_url` = the printed API origin (`https://...`)
   - `realtime_url` = the printed realtime origin (`wss://...`)
4. The workflow first calls `<api_base_url>/health/ready` from its runner. That
   call fails if the port is private, so a broken session is caught before the
   build.
   The workflow accepts the `wss://` origin as printed, the `https://` form shown
   in the Ports panel, or a bare host, so the shape of the paste cannot fail it.
5. Download the two files, or use the Appetize links if the token is set. See
   [`APPETIZE_TESTING.md`](APPETIZE_TESTING.md) §5.

A Codespace stops after a period of no activity, and its public ports close.
When that happens, the app in Appetize cannot reach the backend. Start the
codespace and run `./scripts/dev-codespace` again, then use the new URLs if the
name changed.

## 7. Stop and clean up

```bash
./scripts/dev-down
./scripts/dev-codespace private
```

Then stop the codespace from the Codespaces page. `dev-down` keeps the database
data. `./scripts/dev-reset --yes` deletes the local volumes and data, then
rebuilds the stack; use it only for test data.

A container rebuild can replace the Docker volume that holds the database. The
workspace, including `.env.local`, is kept. After a rebuild, run
`./scripts/dev-codespace` again; migrations and seed run as normal.

## 8. Security rules

- Only ports 3000 and 3001 become public. The admin listener and the data plane
  are marked `ignore` in the dev container, so Codespaces does not forward them.
  **Never make port 3002 public.** It is the staff/admin listener.
- A public Codespace port is open to anyone who has the URL. The API still
  enforces authentication and rate limits, but the URL is not a secret.
- Use test accounts only. Do not put real member data in a Codespace.
- Set the two ports back to private when the test ends.
- `.env.local` is generated at mode 600 and is gitignored. It never holds a real
  provider credential.
- The Appetize build is a Debug Simulator app, ad hoc signed when the runner permits it, and a debug APK. Neither is a release artifact.

## 9. Limits and cost

- GitHub gives personal accounts a monthly Codespaces allowance of core hours
  and storage. Check **Settings** → **Billing** for your current allowance. This
  guide uses the default 2-core machine and no paid feature.
- A codespace stops after the idle timeout, 30 minutes by default. Running
  processes and public ports stop with it.
- Storage and container builds count toward the allowance. Stop the codespace
  when you are not using it.
- This path is for development and functional testing only. It is not sized for
  load tests or a long-running closed test.

## 10. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `docker: command not found` or `Docker Engine is unavailable` | The Docker feature is still starting | Wait one minute, run `docker info`, then run `./scripts/dev-codespace` again. If it still fails, rebuild the container |
| `this command is for GitHub Codespaces` | `./scripts/dev-codespace` ran outside Codespaces | Use `./scripts/dev-up` |
| `gh could not change port 3000` | The token lacks the codespace scope, or a policy blocks public ports | Set **Port Visibility** in the **Ports** panel; if public is unavailable, use the tunnel path |
| App says it cannot reach the server | A port is private, or the codespace stopped | Open `<api>/health/ready` in a browser; check the **Ports** panel |
| Realtime does not connect | Port 3001 is private, or the URL is not `wss://` | Make port 3001 public and rebuild the app with the printed `wss://` URL |
| `address already in use` | An old process still runs | `./scripts/dev-down`, then start again |
| First start is slow | Images and dependencies are downloading | Wait; later starts use the cache |
| Appetize upload works but sign-in fails | The build points at `localhost`, or the Codespace URL changed | Rerun the workflow with the current origins |

## 11. Verification status

Checked on 2026-12-09:

- `pnpm check:devcontainer` — the dev container JSON is valid, Node 24 and
  Docker-in-Docker are declared, only 3000/3001/8025 are forwarded, the admin
  and data ports are ignored, the post-create file exists, and the Codespaces
  origin helpers and env-file rewrite pass.
- `devcontainer` workflow run
  [48360210708](https://github.com/FredTheFork/swolofitness/actions/runs/48360210708)
  built the container with the Dev Container CLI, ran the post-create install,
  and passed the Node 24, pnpm, Docker-in-Docker, Compose and
  `pnpm check:devcontainer` checks inside it.
- `bash -n` on `dev-up`, `dev-codespace`, `post-create.sh` and `common.sh`.
- Hosted `backend.yml` local-stack job
  [48338632440](https://github.com/FredTheFork/swolofitness/actions/runs/48338632440)
  ran `./scripts/dev-up`, `./scripts/dev-health` and the database integration
  suite successfully on Ubuntu 24.04 with Docker.
- Hosted `appetize.yml` run
  [48336638586](https://github.com/FredTheFork/swolofitness/actions/runs/48336638586)
  built and published both app files.

Not checked:

- A real Codespace: GitHub port forwarding and the WebSocket upgrade through
  the GitHub proxy. The image build and Docker-in-Docker startup are now checked
  in CI.
- An Appetize session against a Codespace origin.
- Public-port visibility under an organisation policy.

Tell the maintainer which step fails, with the first error line, so the record
can be corrected.
