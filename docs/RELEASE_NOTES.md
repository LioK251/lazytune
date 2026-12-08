LazyTune 0.1.3 refines the desktop layout and improves browsing, account details, and lyrics.

- Centered search, a glass title bar that picks up artwork colors, and more consistent spacing across the sidebar, player, and pages.
- Scroll over the volume slider to adjust volume in 5% steps.
- Load More keeps the items you already loaded and filters out duplicates.
- The account page shows your YouTube Music profile name and photo when available.
- Untimed lyrics have more readable line spacing and preserve verse breaks.
- A new matte monochrome app icon stays clearer at taskbar sizes.

### Installation

Choose the file for your operating system. `arm64` is for Apple Silicon. `x64` is for Intel and AMD processors.

- **Windows 10/11 (x64):** run the EXE. Microsoft Edge WebView2 Runtime is required.
- **macOS 14+ (Apple Silicon or Intel):** open the DMG and drag lazytune to Applications. These bundles are ad-hoc signed, not Apple notarized. macOS may block the first launch; use Privacy & Security → Open Anyway only after verifying the download and checksum.
- **Linux (x64):** DEB targets Ubuntu 22.04+ / compatible distributions; RPM needs WebKitGTK 4.1 and GStreamer codecs. For AppImage, make the file executable before launching. AppImage needs FUSE 2, or run with `--appimage-extract-and-run`. Playback depends on the desktop's available codecs and graphics drivers.

SHA-256 checksums are supplied per platform. Windows executables are not Authenticode signed and may trigger SmartScreen warnings. macOS notarization and Windows signing are pending.

If you use a version earlier than 0.1.2, download this update manually. Starting with 0.1.2, LazyTune shows a one-time notice per stable release with a link to the download. Settings, volume, themes, and account sessions are preserved.

YouTube Music availability, account restrictions, and subscription rules still apply. lazytune is an independent client and is not affiliated with Google or YouTube.

### Verification and known limitations

The Windows executable was checked for startup, and automated tests cover the desktop layout, account display, lyrics, and playback controls.

Live sign-in, extended playback, media keys, suspend/resume, and scrobbling were outside this release's runtime checks.
