<p align="center"><img src="https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/icon.svg" width="54" alt=""></p>
<h1 align="center">DSH Claude Suite</h1>

<p align="center">Claude-inspired themes for DeepSeek Harness, with a searchable session sidebar, a local usage heatmap and motion controls.</p>

<p align="center">
  <a href="https://github.com/YUA-Tech/dsh-claude-suite/actions/workflows/test.yml"><img alt="CI" src="https://github.com/YUA-Tech/dsh-claude-suite/actions/workflows/test.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-8a624e"></a>
  <a href="package.json"><img alt="Node.js 20+" src="https://img.shields.io/badge/Node.js-20%2B-56735b"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · English ·
  <a href="https://github.com/YUA-Tech/dsh-claude-suite/releases/latest">Downloads</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/YUA-Tech/dsh-claude-suite/issues">Issues</a>
</p>

**[Download dsh-claude-suite-1.2.0.tgz](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/dsh-claude-suite-1.2.0.tgz)** · [Release notes](https://github.com/YUA-Tech/dsh-claude-suite/releases/tag/install-1.2.0) · [SHA-256](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/RELEASE.txt) · [Source archive](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/dsh-claude-suite-src-1.2.0.tar.gz)

## Install or upgrade

**1.2.0 supports DSH 0.4.0 RC2** and the previously supported release candidates from the 0.2.2 and 0.3.0 series.

1. Download `dsh-claude-suite-1.2.0.tgz` above. Source archives require a build.
2. In DSH Desktop, go to **Plugins → Add plugin → Install third-party plugin** and paste the full path to the downloaded file. For upgrades from 1.0.6, 1.1.1 or another older build, use this new file in the same profile.
3. Enable the suite, disable competing sidebar plugins and restart DSH. Check that the plugin reports **1.2.0**, then open **View options** beside Workspaces. Find fonts, themes and motion under **More → Settings → Claude Personalization**.

<details>
<summary>Supported DSH versions, manual installation and removal</summary>

`0.2.2-rc.3 || 0.2.2-rc.4 || 0.2.2-rc.5 || 0.3.0-rc.1 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.3.0-rc.4 || 0.3.0-rc.5 || 0.4.0-rc.2`

For a manually managed profile, run this command in its plugin dependency directory with Node.js 20+. Skip this step if you installed through Desktop.

```sh
npm install https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/dsh-claude-suite-1.2.0.tgz
```

To use a local file, run `npm install ./dsh-claude-suite-1.2.0.tgz` in the same directory, adjusting the path to the downloaded file.

List `dsh-claude-suite` once in `dsh.profile.bundles`. Legacy configurations can apply `node_modules/dsh-claude-suite/cordis.patch.yml` instead. Keep the existing loading method on upgrade to avoid applying the patch twice.

To uninstall, disable the plugin and restart DSH to restore the built-in sidebar. For manual installs, remove the bundle or patch entry before running `npm uninstall dsh-claude-suite` in the original directory.

</details>

## View options

Change several settings without reopening the menu. The list updates immediately and preferences persist locally. Navigate with the arrow keys and press Esc to return focus to the button.

| Dark · Workspace | Light · Folder tree |
| :---: | :---: |
| ![Dark view options](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/view-options-dark.png) | ![Light view options](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/view-options-light.png) |

| Goal | Settings |
| --- | --- |
| Work with nested projects | Workspace separates projects. Folder tree groups them by root path. Workspaces sharing a directory keep their own sessions. |
| Catch up across projects | Choose Flat list and Recent, or use Timeline to browse by date. Switch to Manual to return to a custom order. |
| Find archived sessions | Choose Archived only or All sessions. Counts reflect the workspace filter, including collapsed groups. |
| Fit more sessions on screen | Choose Compact, Standard or Roomy. Select sessions lets you pin, archive or restore several items at once. |

**Reset** clears the workspace filter, expands groups and restores Workspace, Recent, hidden archives and Standard density. Manual and pinned order are preserved.

### Workspaces and search

Use the native workspace editor in RC2 to manage additional folders. Search checks titles, IDs, workspace names and paths locally, then merges content matches from the host index within the selected workspace and archive scope. The plugin does not save matching excerpts. Retry later if indexing is incomplete. Local search remains available on hosts without content search.

<details>
<summary>Earlier Windows previews of the home screen, sidebar and usage heatmap</summary>

![Home and composer](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/01-home.png)

| Session sidebar | Daily sessions and token usage |
| :---: | :---: |
| ![Workspaces and sessions](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/02-sidebar.png) | ![Daily activity](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/03-heatmap.png) |

</details>

### Motion Studio

Start with a preset and adjust speed and intensity. Toggle effects such as streaming text individually or import a JSON configuration. Failed imports keep your current settings. Release a switch or selector to confirm a drag, or press Escape to cancel.

<details>
<summary>View Motion Studio on desktop</summary>

![Presets, speed, intensity and switches](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/04-motion-studio.png)

</details>

View options screenshots use DSH 0.4.0 RC2 Web. Other previews show earlier Windows builds. Gray blocks conceal personal details.

[Light settings preview](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/zh.png) · [Dark settings preview](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/en.png)

## Long conversations

DSH handles scrolling, Markdown and Stop during streaming. Looping effects pause when the window is hidden or unfocused. Try Adaptive under Performance. It starts optimizing eligible off-screen history at 80 message rows, or 8 when explicitly enabled. The two latest turns stay visible. Measurements pause during rapid scrolling, generation and reloads. Disable this option if the host layout shifts unexpectedly.

## Sessions and local data

Search, group, pin or archive sessions in the sidebar. **Permanent deletion removes stored conversation logs.** Archive sessions to keep their history.

- Deletion supports trusted standard JSONL stores. It can remove compressed logs, migration files, recognized branches and child sessions. Unknown files, unrecognized damaged descendants, attachments and host caches can remain. SQLite stores support archiving only.
- Batch deletion skips running and open sessions. Checks precede closure, but filesystem operations are not atomic. On Windows, locked files may require a retry. If a partial deletion fails, retry Permanent delete for the remaining files. Refresh other windows if they still show old entries.
- Preferences use browser local storage. Sidebar scroll position uses session storage. The host serves fonts locally.
- The heatmap counts local calendar days and excludes empty drafts. Daily records and deletion markers are retained for up to 400 days. All includes available session history. The heatmap adapts its width to the available space.
- By default, deletion removes associated usage. Under Appearance → Usage heatmap, keep usage after deletion or clear the ledger after confirmation. Clearing usage leaves conversations intact. If storage fails, free space and retry before closing the page.

## Build from source

Run these commands from the project root with Node.js 24 and npm 11 or 12.

```sh
npm ci
npm run gate
```

Find the installer in `dist/`. Compare the SHA-256 of a downloaded or locally built package with the last line of `RELEASE.txt`. The bundled `BUILD.json` identifies the build and client hashes.

[Runtime](docs/RUNTIME.md) · [Build](docs/BUILD.md) · [Maintenance](docs/MAINTENANCE.md) · [Tests](docs/TESTS.md) · [Fonts](docs/FONTS.md) · [Text motion](docs/TEXT-MOTION.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Original code uses the [MIT license](LICENSE). See [third-party notices](NOTICE.md) and [font licenses](fonts/NOTICE.md) for GSAP, icons and fonts. The MIT license grants no rights to the Claude trademark. This project is independent of DeepSeek and Anthropic.
