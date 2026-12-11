<div align="center">
  <img src="desktop/icons/lazytune-1024.png" width="88" height="88" alt="LazyTune icon">
  <h1>LazyTune</h1>
  <p>A lightweight desktop player for YouTube Music.</p>
  <p><strong><a href="https://github.com/LioK251/lazytune/releases/latest">Download LazyTune</a></strong> · <a href="#highlights">Highlights</a> · <a href="#build-from-source">Build from source</a></p>
  <img src="docs/now-playing.jpg" alt="LazyTune Now Playing with album artwork, synced lyrics, and glassy playback controls">
</div>

<sub>Now Playing with sample music. Cover photograph from the <a href="https://npgallery.nps.gov/AssetDetail/0D18DAD7-1DD8-B71B-0BA2394F5A8D3FF8">U.S. National Park Service</a>.</sub>

## Highlights

| | |
| --- | --- |
| **Now Playing** | Follow synchronized LRCLIB lyrics, switch to fullscreen, or watch the music video in the same window. |
| **Your music** | Browse recommendations, Library, Liked Music, and artist pages. Play an artist’s top songs, start an album or playlist, and rearrange the queue. |
| **Appearance** | Use the current album as a backdrop, bring its colors into the app, and customize the playback bar, sidebar, and player layout. |
| **Integrations** | Show your current artist on Discord. Track listens with Last.fm or ListenBrainz, and enable built-in ad filtering or SponsorBlock. |
| **Desktop controls** | Use native media keys, scroll to adjust volume, or keep listening from the system tray. |

LazyTune uses Rust, Leptos, and the system webview. A bundled adapter connects the app to the YouTube Music player.

## Install

Get the package for your platform from [GitHub Releases](https://github.com/LioK251/lazytune/releases/latest).

| Platform | Package | Requirements |
| --- | --- | --- |
| **Windows x64** | Portable EXE | Windows 10 or 11 and Microsoft Edge WebView2 Runtime |
| **macOS** | Apple Silicon or Intel DMG | macOS 14 or newer |
| **Linux x64** | AppImage, DEB, or RPM | WebKitGTK 4.1, GStreamer codecs, a D-Bus session, and a Secret Service provider for account tokens |

Open **Account → Sign in with Google** to access your YouTube Music library. Google runs the sign-in page in an embedded view, and your session stays in LazyTune’s local app profile. Sign-in availability depends on the account and platform.

LazyTune checks for newer stable releases once per launch and shows one notice per version. Select **View release** to download the update manually.
Versions earlier than 0.1.2 need a manual download to upgrade.

## Make it yours

The default Monochrome theme enables album backgrounds, colors from artwork, and the glassy playback bar. The fullscreen button is enabled under **Settings → Appearance**. Saved choices take priority, and motion follows your system’s reduced-motion setting.

Collapse the sidebar to icons, reorder player blocks, or import a theme and preview it before applying. Theme files contain appearance settings and can embed one static PNG or JPEG. See the [theme schema](themes/schema.json) for the supported fields and [the Monochrome theme](themes/monochrome.lazytune-theme) for an example.

Theme imports use strict JSON and reject executable content, URLs, and file paths. Embedded images are limited to 10 MiB and 4096 × 4096 pixels. They are re-encoded before display.

Discord Rich Presence and ad filtering start enabled. Toggle integrations independently in **Settings → Integrations**. Automatic music-video selection starts off and can be enabled under **Application**.

Choose a language under **Settings → Application → YouTube Music language** to change new browse and search results. Reopen LazyTune to update the embedded player.

<details>
<summary>Scrobbling and app credentials</summary>

For Last.fm, enable the integration, select **Authorize**, and approve access in your browser. Return to LazyTune and select **Finish connection**. For ListenBrainz, save your user token under **Integrations**. User credentials use the operating system’s credential store. Unsent listens stay in a local retry queue for up to seven days and remain associated with the account that created them.

The default Discord application ID is set in [the integrations code](desktop/src/plugins.rs). Override it with `LAZYTUNE_DISCORD_ID` at build time.

For your own Last.fm build, set `LAZYTUNE_LASTFM_KEY` and `LAZYTUNE_LASTFM_SECRET`. The build script also accepts a local, Git-ignored `.env_lastfm` with tab-separated `API key` and `Shared secret` lines. Desktop executables contain any application secret compiled into them. User session tokens live in the OS credential store.

</details>

## Build from source

Install Rust 1.91.1 or newer, Python 3.11 or newer, and your platform’s native build tools. Use MSVC and Visual Studio C++ Build Tools on Windows, or Xcode Command Line Tools on macOS.

```sh
rustup target add wasm32-unknown-unknown
cargo install trunk --version 0.21.14 --locked
python scripts/build.py --release
```

The binary is `target/release/lazytune.exe` on Windows and `target/release/lazytune` on macOS and Linux. The frontend is embedded in the executable.

<details>
<summary>Linux build dependencies</summary>

```sh
sudo apt-get install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev libsecret-1-dev libasound2-dev patchelf
```

For playback, also install `gstreamer1.0-plugins-good`, `gstreamer1.0-plugins-bad`, and `gstreamer1.0-libav`. Codec availability varies by distribution.

</details>

<details>
<summary>Checks and packaging</summary>

Build the frontend before checking the desktop crate on a clean checkout.

```sh
cargo fmt --all --check
node --test scripts/player.test.cjs
python scripts/package_test.py
cargo test -p lazytune-model -p lazytune --locked
cargo clippy -p lazytune-model -p lazytune --locked -- -D warnings
cargo clippy -p lazytune-ui --target wasm32-unknown-unknown --locked -- -D warnings
```

For browser tests, install Playwright with `npm install --prefix .tools/qa playwright`, then run `node --test scripts/ui.test.cjs`. The tests use the built frontend and a simulated desktop bridge. They use Microsoft Edge by default. Set `PLAYWRIGHT_CHANNEL=chrome` to use Chrome.

Set `LAZYTUNE_INSPECT=1` before starting a Windows **debug** build to inspect the UI and player locally on ports 9222 and 9223.

[Build and package](.github/workflows/build.yml) checks Windows x64, Linux x64, Apple Silicon, and Intel Macs. It also audits dependencies and bundles license notices. For a release, synchronize the Cargo and Tauri versions, update the [release notes](docs/RELEASE_NOTES.md), and run the workflow with `draft_release` enabled. Review the packages and their SHA-256 checksums before publishing.

To package locally, install Tauri CLI `2.12.4` and use `tauri bundle --bundles dmg` on macOS or `tauri bundle --bundles deb,rpm,appimage` on Linux from `desktop/`. On Windows the standalone executable is the release asset. Use `cargo-about` 0.9.3 with [the license template](docs/licenses.hbs) to generate `artifacts/THIRD_PARTY_LICENSES.html`, then run `python scripts/package.py`.

Before distributing, exercise sign-in, playback, media keys, suspend and resume, and an extended tray playback session on the target platforms. For signed distribution, use Authenticode on Windows and a Developer ID signature with notarization on macOS. The repository includes neither signing credentials nor signing certificates.

</details>

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [App icon master](desktop/icons/lazytune-1024.png)

Run [`scripts/icons.py`](scripts/icons.py) with Pillow to regenerate the platform icons from the master PNG.

LazyTune is an independent client. YouTube Music availability, account restrictions, subscription rules, and platform codecs still apply.
