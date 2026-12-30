# ResQksd Android development setup

This kit is a **synthetic-only development environment**. The Android app and
web app should use the same NestJS API; never connect Android directly to
PostgreSQL. No Android application is included. Windows/WSL 2 has not yet been
validated for this kit; the extracted stack was tested on macOS ARM64.

## Windows software and synthetic services

Install Git, Android Studio with the Android SDK, Android Emulator and Platform
Tools, and Docker Desktop configured for Linux containers with WSL 2. Install
WSL 2 and a supported distribution using Microsoft's instructions, reboot if
required, then enable Docker Desktop's WSL 2 integration. Verify `wsl --status`,
`docker version`, and `docker compose version`. Node.js 20+ is optional for the
included API verification script. See [Docker Desktop on Windows](https://docs.docker.com/desktop/setup/install/windows-install/).

Extract the ZIP into a private, user-owned directory. In PowerShell from the
extracted project root:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\start-testing.ps1
```

On first run the script generates random **synthetic** credentials locally in
`portable/private/`; it does not overwrite an existing set. Keep that folder
private and never send it to a teammate or commit it. Open `accounts.json`
locally for the synthetic role accounts. Wait for initialization and check:

- Web frontend: http://127.0.0.1:5174/
- Windows-host API base: `http://127.0.0.1:3001/api/v1/`
- Readiness: http://127.0.0.1:3001/api/v1/health/ready
- Swagger: http://127.0.0.1:3001/api/docs
- Database: isolated Docker network and named volume; **no published DB port**.

The backend port is **3001**, not the main environment's port. Stop with
`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\stop-testing.ps1`;
this preserves the synthetic volume and credentials. See
[synthetic setup](docs/teammate-testing-setup.md) for status and troubleshooting.
OSRM is optional: login, incidents, facilities and notifications work without
it. Routing and road-ranked recommendations require the separately prepared
graph and optional `routing` profile described there. No graph is in this ZIP.

## Android Studio and connectivity

Create or clone the future Android project in `mobile-android/` on the separate
branch described in [collaboration](docs/android-collaboration.md). Install a
recent stable Android Studio and its recommended SDK/emulator packages. Create
an Android Virtual Device and run the app in a debug build. On the standard
Android Emulator, use `http://10.0.2.2:3001/api/v1/`; `10.0.2.2` addresses the
development host's loopback, whereas emulator `127.0.0.1` is the emulator.
Docker Desktop forwarding and local firewall settings can affect connectivity;
verify readiness from the emulator. See [Android emulator networking](https://developer.android.com/studio/run/emulator-networking-address).

For a physical phone, enable Developer options and USB debugging, connect by
USB, accept the device authorization prompt, and run:

```powershell
adb devices
adb reverse tcp:3001 tcp:3001
```

Use `http://127.0.0.1:3001/api/v1/` in that device's debug build while the
reverse mapping and USB connection remain active. Remove the mapping with
`adb reverse --remove tcp:3001`. `adb` is in the SDK's `platform-tools`; use its
full path if it is not on PATH. Only synthetic credentials and records belong
in this HTTP development setup.

For a LAN alternative, the existing Compose port is loopback-only and is **not**
reachable directly from a phone at the PC's Wi-Fi address. A separate,
temporary HTTPS reverse proxy can be bound to a chosen private interface and
forwarded only to `127.0.0.1:3001`. Restrict inbound firewall access to the
test phone, authenticate access, use a certificate trusted by that test device,
and stop the proxy after testing. Do not forward router ports, use a public
tunnel, publish PostgreSQL, or point this proxy at the main backend. Network
isolation and a private IP do not encrypt HTTP.

Android requires `INTERNET` permission. Permit cleartext HTTP **only in the
debug source set** for this synthetic loopback/emulator setup; keep the release
manifest and network-security configuration HTTPS-only. For debug HTTPS with a
locally issued CA, install only the public CA certificate and configure debug-only
trust as appropriate—never distribute the CA private key. Production requires
proper HTTPS, a trusted certificate, secure token storage, a deployment-specific
API address and server-side authorization. See [Android network security
configuration](https://developer.android.com/privacy-and-security/security-config).

For example, add `<uses-permission android:name="android.permission.INTERNET" />`
to the main manifest, and use the following **only** as
`mobile-android/app/src/debug/AndroidManifest.xml` when the Android project is
created. This enables cleartext for the debug build, so point that build only
at the synthetic environment. If the main manifest explicitly sets the same
attribute, use the Android manifest merger's conflict resolution; a separate
network security configuration can override this setting on newer Android.

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:usesCleartextTraffic="true" />
</manifest>
```

Do not copy that setting to a release manifest. Verify the merged release
manifest and network security configuration before shipping.

If connection fails: check Docker readiness at port 3001 on Windows, confirm
the app uses the appropriate emulator or USB URL, check `adb devices` and
`adb reverse --list`, restart the mapping after reconnecting, inspect the debug
network-security settings, and verify firewall/VPN interference. A phone's
`localhost` without `adb reverse` is the phone, not the PC.

## Suggested implementation boundaries

Use Kotlin and Jetpack Compose with a UI layer, ViewModels exposing immutable UI
state, repositories for API access, coroutines/Flow, and an optional domain
layer for complex use cases. Keep DTOs distinct from UI state. Serialize refresh
attempts, handle token rotation and expiry, use device-backed secure storage as
appropriate, and never log passwords, JWTs or incident details. Use the API
contract in [Android API guide](docs/android-api-guide.md), then run the
[integration checklist](docs/android-integration-test.md). See Google's
[app architecture guide](https://developer.android.com/topic/architecture).
