LazyTune 0.1.5 adds fullscreen Now Playing with synchronized lyrics and controls that fade when idle.

- Enter fullscreen from the button beside the volume slider. Move the pointer or press a key to reveal the controls, and press Esc to return to your previous view.
- In **Settings → Appearance**, the fullscreen button, album artwork backgrounds, colors from artwork, and glassy playback bar are enabled by default. Saved preferences are preserved.
- The timed lyric panel lines up with the artwork. Fullscreen centers the cover and song details when synced lyrics are unavailable. Untimed lyrics remain readable in windowed Now Playing.
- Like, Video, Mute, and Fullscreen use the same hover and focus styling as the other icon buttons.

### Installation

Choose the file for your operating system. `arm64` is for Apple Silicon. `x64` is for Intel and AMD processors.

- **Windows 10/11 (x64):** run the EXE. Microsoft Edge WebView2 Runtime is required.
- **macOS 14+ (Apple Silicon or Intel):** open the DMG and drag LazyTune to Applications. These bundles are ad-hoc signed, not Apple notarized. macOS may block the first launch; use Privacy & Security → Open Anyway only after verifying the download and checksum.
- **Linux (x64):** DEB targets Ubuntu 22.04+ / compatible distributions; RPM needs WebKitGTK 4.1 and GStreamer codecs. For AppImage, make the file executable before launching. AppImage needs FUSE 2, or run with `--appimage-extract-and-run`. Playback depends on the desktop's available codecs and graphics drivers.

SHA-256 checksums are supplied per platform. Windows executables are not Authenticode signed and may trigger SmartScreen warnings. macOS notarization and Windows signing are pending.

If you use a version earlier than 0.1.2, download this update manually. Starting with 0.1.2, LazyTune shows a one-time notice per stable release with a link to the download. Settings, volume, themes, and account sessions are preserved.

YouTube Music availability, account restrictions, and subscription rules still apply. LazyTune is an independent client and is not affiliated with Google or YouTube.

### Verification and known limitations

Automated checks cover fullscreen controls, lyric layout and timing, artwork crossfades, and artist playback. Live lyric synchronization, native macOS window behavior, and Linux package upgrades require runtime checks.
