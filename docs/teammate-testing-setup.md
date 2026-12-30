# Teammate synthetic testing setup

> **Validation status:** The Compose stack has been built and tested with Docker Desktop on macOS ARM64, including migrations, role logins, browser and API workflows, restart persistence and a synthetic-volume reset. Windows/WSL 2 and an AMD64 build have not yet been run; the Windows instructions require verification on the teammate’s laptop.

This environment is for fictional training data only. It has its own Compose network, database container and named volume; no service is configured to connect to an existing ResQksd database. Database port 5432 is not published to the host. Frontend and backend ports bind to loopback only. Do not enter actual personal data or emergency reports.

## Windows prerequisites: Docker Desktop with WSL 2

The teammate does **not** need to install PostgreSQL, PostGIS, Node.js or Python on Windows. PostgreSQL/PostGIS and Node are installed in the Linux container images; Docker Desktop runs them using WSL 2. The prerequisites are:

1. A Windows version and hardware supported by [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/), including hardware virtualization enabled and enough memory. Consult Docker's current requirements before installation.
2. WSL 2 installed and updated. In an administrator PowerShell, use `wsl --install` if WSL is not installed; restart if Windows asks. Check `wsl --version` and `wsl --status`. Follow [Microsoft's WSL installation guidance](https://learn.microsoft.com/en-us/windows/wsl/install) for managed devices or troubleshooting.
3. Install and start Docker Desktop. In Settings → General, enable **Use the WSL 2 based engine**. Use Linux containers; see [Docker's WSL 2 backend guide](https://docs.docker.com/desktop/features/wsl/). Wait until Docker Desktop reports that it is running.
4. Git for Windows, access to the private repository, and a normal user-owned folder. Windows PowerShell 5.1 or newer is used by the scripts. Run the testing scripts as a normal user; administrator rights may be needed only for installing WSL/Docker or enabling virtualization.

In PowerShell, check:

```powershell
wsl --version
git --version
docker version
docker compose version
```

Keep the checkout and `portable/private/` in a folder accessible only to the tester's Windows account. Do not place it in a shared or synced folder. The scripts require a local Docker Desktop named-pipe context and reject a remote Docker host. If Docker's context is incorrect, select the local Docker Desktop context using Docker Desktop or `docker context use desktop-linux` where available.

## Windows first start

For the Android development kit ZIP, save it to Downloads, then extract it into a private folder and change into the project directory in PowerShell:

```powershell
Expand-Archive -LiteralPath "$HOME\Downloads\ResQksd_Android_Development_Kit.zip" -DestinationPath "$HOME\ResQksd-test"
Set-Location "$HOME\ResQksd-test\ResQksd"
```

Alternatively, if you have access to the private Git repository:

```powershell
git clone https://github.com/MinhaM386/ResQksd.git
cd ResQksd
```

Run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-testing.ps1
```

The execution-policy bypass applies to this process only. The script creates random test credentials under the ignored `portable/private/` directory if none exist, checks that Docker is using a local Windows named pipe and Linux containers, and starts the Compose project. It never prints the generated passwords. If credential files are partially present, it stops rather than overwriting them. The first image build requires internet access and may take several minutes. Container startup does not necessarily mean database initialization has finished: check the readiness URL below and the service status if needed.

To stop while preserving test data and credentials:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\stop-testing.ps1
```

To restart, run `start-testing.ps1` again. The scripts use their own location, so they work when the checkout path contains spaces. They do not modify the user's PostgreSQL installation. Windows permissions for files are controlled by inherited NTFS ACLs, not Unix mode bits; ensure your account's checkout directory is private. Inside the backend container the password file is copied to a private Linux file with mode `0600`.

## macOS first start

On the MacBook, install and start Docker Desktop. Git and Python 3 are also needed for these macOS commands. If `docker` is not on the shell PATH, run `export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"`. From the project root:

```sh
python3 portable/generate_secrets.py
docker compose --env-file portable/private/stack.env -f compose.synthetic.yml up --build -d
```

The Python command is one-time and refuses to overwrite credentials. Apple Silicon uses ARM64; Windows x86-64 uses AMD64. Published manifests for the selected [PostgreSQL](https://github.com/docker-library/official-images/blob/master/library/postgres) and [Node](https://github.com/docker-library/official-images/blob/master/library/node) base tags list both architectures. The PostGIS package is installed inside the PostgreSQL image. The base-image tags and apt packages are not pinned to immutable digests, so builds can pick up upstream updates and are not bit-for-bit reproducible. **The project images have been built and run on ARM64 only**; an AMD64 build and Windows runtime test remain outstanding.

## Check startup

The database has a separate Compose network and named volume; no service is configured to reach an existing ResQksd database. The database port is not published to the host, and the two application ports bind to loopback. No real source CSV, database dump or private export is included in this environment.

From the project root, in PowerShell or a macOS terminal:

```sh
docker compose --env-file portable/private/stack.env -f compose.synthetic.yml ps -a
```

The synthetic backend defaults to `http://127.0.0.1:5001` for OSRM. Its
localhost is inside the backend container, not the host Mac. To enable optional
synthetic routing, first prepare `data/osrm/kasaragod.osrm.*` using the
[routing guide](phase-7b-routing.md), then start the routing profile:

```sh
docker compose --env-file portable/private/stack.env -f compose.synthetic.yml --profile routing up -d
```

The routing sidecar shares the synthetic backend's network namespace and binds
to its loopback port 5001; it publishes no OSRM port to the host. The graph is
not included in the portable package. Without the sidecar, routing-dependent
recommendations are marked unavailable and the rest of the stack can still run.

The one-time `initialize-accounts` service is expected to exit successfully. If it fails:

```sh
docker compose --env-file portable/private/stack.env -f compose.synthetic.yml logs initialize-accounts
```

Do not publish `docker inspect` or resolved Compose configuration: the container environment contains test credentials. Initialization applies migrations `0001`–`0009` and creates fictional facilities, resources, accounts and scenarios. This initialization was verified on the macOS ARM64 test stack.

## URLs and test accounts

- Frontend: http://127.0.0.1:5174/
- Backend readiness: http://127.0.0.1:3001/api/v1/health/ready
- Swagger: http://127.0.0.1:3001/api/docs

Open `portable/private/accounts.json` **locally and privately** to see the generated emails and passwords. It includes accounts for administrator, citizen, DEOC coordinator, District Collector, Fire and Rescue, Police, Health and Local Authority. Passwords are test-only; never reuse them elsewhere or post the file in a bug report. Session tokens live in tab memory; reload requires another sign-in.

An optional automated API workflow is available if Node.js 20+ is installed locally:

```sh
node portable/verify.cjs
```

It creates synthetic incidents and assignments in this environment and verifies all role logins, a few authorization denials and a complete incident-to-resolution workflow. The login rate limit may make it take more than a minute. It checks the allowed test URL but should only be run against this Compose setup.

## Stop, restart and reset

Stop without deleting synthetic data:

```sh
docker compose --env-file portable/private/stack.env -f compose.synthetic.yml down
```

Restart with the same generated credentials and persisted data:

```sh
docker compose --env-file portable/private/stack.env -f compose.synthetic.yml up -d
```

To **delete only this Compose project's synthetic database volume** and start from its initial fixtures, first make sure you have no test work to keep:

```sh
docker compose --env-file portable/private/stack.env -f compose.synthetic.yml down -v
```

Then run `up --build -d` again. The current credentials are reused. To rotate all test credentials, stop and remove the synthetic volume, delete the local `portable/private/` directory manually, generate credentials again, and start. Do not regenerate credentials while retaining an existing volume: stored database/user passwords would no longer match the files.

## Manual testing checklist

1. Sign in as each role; check dashboard navigation, sign-out and session expiry. A citizen should not access staff reports or department messages.
2. As citizen, submit a clearly synthetic incident. As coordinator, verify it, classify it and set it active.
3. As Fire and Rescue or coordinator, report the synthetic vehicle available. As coordinator, assign it to the active incident.
4. As Fire and Rescue, accept, travel, submit a synthetic field update and release the assignment. As coordinator, resolve and close the incident. Check invalid transitions are rejected.
5. Check that a police account cannot act on a fire assignment. Check internal notifications, mark one read, and send a synthetic interdepartmental message.
6. Inspect stock, relief camp occupancy/capacity and report views. Unknown values should remain unknown. Check the map is an approximate coordinate plot, not routing.
7. Sign in as administrator and check audit history. Confirm citizen access to it is denied.

No real SMS or email is sent. Camp resource requests and field-report browsing are not yet exposed in the frontend. GIS basemaps, routing and AI are not implemented.

## Troubleshooting

- **Docker command unavailable:** install and start Docker Desktop; verify `docker compose version`.
- **Port already in use:** stop the conflicting process or adjust the localhost port mappings and URLs in a local Compose override.
- **First initialization failed:** check database and initializer logs. A partially initialized PostgreSQL volume will not automatically replay initialization. For this disposable environment only, reset the synthetic volume as described above, then retry.
- **Cannot authenticate after changing credentials:** do not silently change files against an existing volume. Reset the synthetic volume and generate a matching credential set.
- **Readiness fails:** check `ps -a`, database logs and the initializer exit status. Wait for initialization to finish.
- **Synthetic data disappeared:** named volumes survive a normal `down`, but not `down -v`, Docker data removal or a reset.
- **Windows line endings:** the repository includes `.gitattributes` to keep shell and SQL initialization files in LF format.

## Reporting a bug

Share the role, page, steps, expected result, actual result, timestamp and browser/OS. Include a screenshot or sanitized logs only after checking they contain no passwords, tokens, private files or personal information. Identify that the issue occurred in the synthetic environment. Do not send `accounts.json`, `stack.env`, password files, database dumps or `docker inspect` output.
