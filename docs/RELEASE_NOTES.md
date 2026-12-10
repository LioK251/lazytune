LazyTune 0.1.4 brings animated lyrics, artwork backgrounds across the app, and quicker access to an artist's top songs.

- Timed lyrics brighten on cue, then ease into heavier type with a soft glow. The lyric list glides between lines and yields to manual scrolling. Playback updates more frequently, and Now Playing keeps the provider label out of the lyric view.
- The current album artwork can appear behind any page and crossfades when the song changes. Dedicated page artwork and custom Now Playing wallpaper take priority.
- **Play** sits beside **Follow** and starts the artist's top songs in order when YouTube Music supplies a top-songs playlist.
- Now Playing gives the cover more room and brings the lyrics closer. In narrow windows, the title and artist sit beside the cover.
- On macOS, the native window controls share one toolbar row with navigation and search.
- The desktop app appears as **LazyTune** in the title, tray, and application bundle.

### Installation

Choose the file for your operating system. `arm64` is for Apple Silicon. `x64` is for Intel and AMD processors.

- **Windows 10/11 (x64):** run the EXE. Microsoft Edge WebView2 Runtime is required.
- **macOS 14+ (Apple Silicon or Intel):** open the DMG and drag LazyTune to Applications. These bundles are ad-hoc signed, not Apple notarized. macOS may block the first launch; use Privacy & Security → Open Anyway only after verifying the download and checksum.
- **Linux (x64):** DEB targets Ubuntu 22.04+ / compatible distributions; RPM needs WebKitGTK 4.1 and GStreamer codecs. For AppImage, make the file executable before launching. AppImage needs FUSE 2, or run with `--appimage-extract-and-run`. Playback depends on the desktop's available codecs and graphics drivers.

SHA-256 checksums are supplied per platform. Windows executables are not Authenticode signed and may trigger SmartScreen warnings. macOS notarization and Windows signing are pending.

If you use a version earlier than 0.1.2, download this update manually. Starting with 0.1.2, LazyTune shows a one-time notice per stable release with a link to the download. Settings, volume, themes, and account sessions are preserved.

YouTube Music availability, account restrictions, and subscription rules still apply. LazyTune is an independent client and is not affiliated with Google or YouTube.

### Verification and known limitations

Windows startup was checked with an isolated app profile. Automated checks cover lyric timing, artwork crossfades, and artist playback. Live lyric synchronization, native macOS window behavior, and Linux package upgrades require runtime checks.
