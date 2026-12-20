# DEW Admin iOS — xtool build

This is a separate native SwiftUI iOS app project. It does not change the live storefront or the Cloudflare order API.

## Current first milestone

- Native SwiftUI application shell.
- Secure HTTPS WKWebView loading the existing DEW Admin page.
- Persistent website data store so the admin login/session can remain available between launches as supported by iOS.
- Native refresh, back, and admin-home controls.
- Foreground order watcher: while the admin app is open and signed in, it checks the existing orders API every 20 seconds and raises a local iOS notification for a newly detected order.
- The notification permission is requested when the bell button is tapped.

## Important notification limitation

This project uses local notifications, not APNs remote push. A free Apple ID does not provide the normal production APNs setup. The foreground watcher cannot guarantee delivery while the app is suspended, force-quit, or closed. iOS controls background execution, and a timer in a web view is not a background push service. Do not treat this version as reliable closed-app order alerting.

## xtool project

- Swift package: `Package.swift`
- xtool configuration: `xtool.yml`
- Bundle ID requested by the project: `com.dewskincare.admin` (xtool may add a free-account prefix).
- Minimum iOS deployment target: iOS 16.

## Build with xtool

Follow the official prerequisites first:
https://xtool.sh/documentation/xtool/installation-linux/

The project must be built from this directory:

```sh
cd ios-native
xtool setup
xtool dev build --ipa
```

For a free Apple ID, choose the password login option in xtool's interactive setup. xtool uses Apple's private authentication APIs for this mode. Keep Apple ID credentials on your own machine; never commit them or send them in chat. The free-account provisioning profile expires after seven days, so the app must be re-signed and reinstalled after expiry.

## Windows Server 2019 note

The current Windows Server 2019 host reported:
- Windows Server 2019 Essentials, version 1809 (build 17763).
- CPU virtualization and SLAT reported false.
- WSL feature disabled; WSL command unavailable.
- Approximately 1.03 GB free on C: and 24.65 GB free on D:.

xtool's documented Windows route uses WSL and USB device passthrough. This particular server is not currently a verified compatible build host. Do not enable features or install large SDK files on it until a supported Linux/WSL environment and sufficient system-drive space are available. Keep project/download/build data on D: wherever possible.

## Next engineering steps

1. Convert the existing DEW logo artwork to a 1024×1024 PNG and set `iconPath` in `xtool.yml`.
2. Add the supplied DEW order alert sound as a bundled CAF file and select it for local notifications.
3. Verify the order API response fields against live test orders.
4. Build and install on both iPhone 11 and iPhone 13.
5. Test login persistence, order refresh, foreground notification permission, sound, and seven-day re-sign/reinstall.
6. Investigate iOS background refresh as a best-effort enhancement only; it cannot replace APNs or guarantee notifications after force-quit.

## Safety

No production website, Worker, database, credentials, or customer records are changed by this project scaffold.
