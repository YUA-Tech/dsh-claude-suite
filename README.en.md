<p align="center"><img src="https://raw.githubusercontent.com/wang12-tech/dsh-claude-suite/main/icon.svg" width="54" alt=""></p>
<h1 align="center">DSH Claude Suite</h1>

<p align="center">A Claude-inspired theme, a session sidebar, a usage heatmap and adjustable motion for DeepSeek Harness.</p>

<p align="center">
  <a href="https://github.com/wang12-tech/dsh-claude-suite/actions/workflows/test.yml"><img alt="CI" src="https://github.com/wang12-tech/dsh-claude-suite/actions/workflows/test.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-8a624e"></a>
  <a href="package.json"><img alt="Node.js 20+" src="https://img.shields.io/badge/Node.js-20%2B-56735b"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · English ·
  <a href="https://github.com/wang12-tech/dsh-claude-suite/actions/workflows/test.yml?query=branch%3Amain">Downloads</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/wang12-tech/dsh-claude-suite/issues">Issues</a>
</p>

![Dark home screen, composer and shortcuts](https://raw.githubusercontent.com/wang12-tech/dsh-claude-suite/main/docs/screenshots/01-home.png)

## Install and enable

**Node.js 20+** · **DSH 0.2.2-rc.3 – rc.5** or **0.3.0-rc.1 – rc.5**

<details>
<summary>Show the eight tested desktop versions</summary>

`0.2.2-rc.3 || 0.2.2-rc.4 || 0.2.2-rc.5 || 0.3.0-rc.1 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.3.0-rc.4 || 0.3.0-rc.5`

</details>

Only the listed release candidates are supported. Stable versions 0.2.2, 0.2.3 and 0.3.0 have not been verified on desktop.

1. Sign in to GitHub and open the [builds on main](https://github.com/wang12-tech/dsh-claude-suite/actions/workflows/test.yml?query=branch%3Amain). Select the latest successful run and download **tested-package** under **Artifacts**. Extract the archive to get the installer and `RELEASE.txt`. If the artifact has expired, use the source build instructions below.
2. Place the `.tgz` file in the DSH plugin dependency directory. Run the following there, replacing VERSION with the downloaded version number.

   ```sh
   npm install ./dsh-claude-suite-VERSION.tgz
   ```

3. Apply the bundled `cordis.patch.yml` through DSH and reload. The patch disables the built-in sidebar. Enable only one sidebar replacement at a time.
4. Open a session from the sidebar. Choose fonts, themes and effects under **More → Settings → Claude personalization**.

**To uninstall**, revert the patch, restore the built-in sidebar and remove the package. Uninstalling cannot recover deleted sessions.

## Everyday use

| Session sidebar | Usage heatmap |
| :---: | :---: |
| ![Workspaces and sessions](https://raw.githubusercontent.com/wang12-tech/dsh-claude-suite/main/docs/screenshots/02-sidebar.png) | ![Daily activity](https://raw.githubusercontent.com/wang12-tech/dsh-claude-suite/main/docs/screenshots/03-heatmap.png) |
| Group, search, pin or archive sessions. | Drag the range selector to review sessions and token usage. |

### Motion Studio

Start with a preset and adjust speed and intensity. Toggle effects such as streaming text individually or import a JSON configuration. Failed imports keep your current settings. Release a switch or selector to confirm a drag, or press Escape to cancel.

<details>
<summary>View Motion Studio on desktop</summary>

![Presets, speed, intensity and switches](https://raw.githubusercontent.com/wang12-tech/dsh-claude-suite/main/docs/screenshots/04-motion-studio.png)

</details>

Desktop screenshots come from DSH on Windows. Gray blocks conceal personal details.

[Light settings preview](https://raw.githubusercontent.com/wang12-tech/dsh-claude-suite/main/docs/screenshots/zh.png) · [Dark settings preview](https://raw.githubusercontent.com/wang12-tech/dsh-claude-suite/main/docs/screenshots/en.png)

## Long conversations

Try Adaptive under Performance. It starts optimizing eligible off-screen history at 80 message rows, or 8 when explicitly enabled. The two latest turns stay visible. Measurements pause during rapid scrolling, generation and reloads. Disable this option if the host layout shifts unexpectedly.

## Sessions and local data

Search, group, pin or archive sessions in the sidebar. **Permanent deletion removes stored conversation logs.** Archive sessions to keep their history.

- Deletion supports trusted standard JSONL stores. It can remove compressed logs, migration files, recognized branches and child sessions. Unknown files, unrecognized damaged descendants, attachments and host caches can remain. SQLite stores support archiving only.
- Batch deletion skips running and open sessions. Checks precede closure, but filesystem operations are not atomic. On Windows, locked files may require a retry. If a partial deletion fails, retry Permanent delete for the remaining files. Refresh other windows if they still show old entries.
- Preferences use browser local storage. Sidebar scroll position uses session storage. The host serves fonts locally.
- The heatmap counts local calendar days and excludes empty drafts. Daily records and deletion markers are retained for up to 400 days. All includes available session history. The heatmap adapts its width to the available space.
- By default, deletion removes associated usage. Under Appearance → Usage heatmap, keep usage after deletion or clear the ledger after confirmation. Clearing usage leaves conversations intact. If storage fails, free space and retry before closing the page.

## Build from source

Run these commands from the project root with Node.js 24 and npm 11.

```sh
npm ci
npm run gate
```

Find the installer in `dist/`. Compare the SHA-256 of a downloaded or locally built package with the last line of `RELEASE.txt`. The bundled `BUILD.json` identifies the build and client hashes.

[Runtime](docs/RUNTIME.md) · [Build](docs/BUILD.md) · [Tests](docs/TESTS.md) · [Fonts](docs/FONTS.md) · [Text motion](docs/TEXT-MOTION.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Original code uses the [MIT license](LICENSE). See [third-party notices](NOTICE.md) and [font licenses](fonts/NOTICE.md) for GSAP, icons and fonts. The MIT license grants no rights to the Claude trademark. This project is independent of DeepSeek and Anthropic.
