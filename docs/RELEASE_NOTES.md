LazyTune 0.1.6 fixes Discord Rich Presence in the server member list. The compact status shows the current artist, and the profile card shows the track, artist, cover art, and playback progress.

Browse pages now reveal the heading and new cards as soon as the catalog responds. Artwork loads in place, and Discover opens while the library section loads separately. In Now Playing and the playback bar, the title and artist switch with the next track’s cover.

Set **YouTube Music language** under **Settings → Application**. The selected language is used for new browse and search requests. Reopen LazyTune to update the embedded player.

The corrected installers still report **0.1.6**. If you downloaded the earlier 0.1.6 build, download this build manually.

### Installation

Choose the file for your operating system. `arm64` is for Apple Silicon. `x64` is for Intel and AMD processors.

- **Windows 10/11 (x64):** run the EXE. Microsoft Edge WebView2 Runtime is required.
- **macOS 14+ (Apple Silicon or Intel):** open the DMG and drag LazyTune to Applications. These bundles are ad-hoc signed, not Apple notarized. macOS may block the first launch; use Privacy & Security → Open Anyway only after verifying the download and checksum.
- **Linux (x64):** DEB targets Ubuntu 22.04+ / compatible distributions; RPM needs WebKitGTK 4.1 and GStreamer codecs. For AppImage, make the file executable before launching. AppImage needs FUSE 2, or run with `--appimage-extract-and-run`. Playback depends on the desktop's available codecs and graphics drivers.

SHA-256 checksums are supplied per platform. Windows executables are not Authenticode signed and may trigger SmartScreen warnings. macOS notarization and Windows signing are pending.

If you use a version earlier than 0.1.2, download this update manually. Starting with 0.1.2, LazyTune shows a one-time notice per stable release with a link to the download. Settings, volume, themes, and account sessions are preserved.

YouTube Music availability, account restrictions, and subscription rules still apply. LazyTune is an independent client and is not affiliated with Google or YouTube.

### Verification and known limitations

Automated checks cover the Discord activity payload, page navigation, and artwork transitions. Live Discord rendering and native macOS and Linux behavior require runtime checks.
