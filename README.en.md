# dsh-claude-suite

[简体中文](README.md) · English

A third-party interface plugin for DeepSeek Harness (DSH). Choose a light or dark paper theme, organize conversations in the sidebar, and review local usage in a heatmap. Motion Studio controls streaming text, scrolling and transitions.

![DSH home and composer](docs/screenshots/01-home.png)

## Desktop screenshots

| Session sidebar | Usage heatmap |
| :---: | :---: |
| ![Workspace and session list](docs/screenshots/02-sidebar.png) | ![Usage by day](docs/screenshots/03-heatmap.png) |

![Motion Studio presets, sliders and feature switches](docs/screenshots/04-motion-studio.png)

Captured in DeepSeek Harness on Windows. Gray blocks hide private information.

[Light appearance preview](docs/screenshots/zh.png) · [Dark appearance preview](docs/screenshots/en.png) · [Report an issue](https://github.com/wang12-tech/dsh-claude-suite/issues)

## Install and use

Requires Node.js 20 or later. The maintainer has tested the following DSH desktop releases, listed exactly as in `package.json`.

`0.2.2-rc.3 || 0.2.2-rc.4 || 0.2.2-rc.5 || 0.3.0-rc.1 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.3.0-rc.4 || 0.3.0-rc.5`

1. In the host's plugin dependency environment, run `npm install ./dsh-claude-suite-<version>.tgz` with the actual filename. Installation fetches two pinned font packages.
2. Apply the included `cordis.patch.yml` through DSH. It disables the built-in sidebar and registers the plugin. Use only one sidebar replacement at a time.
3. Reload DSH and open a conversation from the sidebar. In **Claude personalization**, choose your chat font and surface gradients. Drag the 38 × 22 px switches, segmented controls or heatmap range selector. Release to confirm or press Escape to cancel. Motion Studio offers three presets, speed and intensity controls, and JSON import. Invalid imports leave settings unchanged.

To uninstall, revert the patch, restore the host sidebar and remove the package. Uninstalling cannot recover deleted conversations.

## Long conversations

Try Adaptive under Performance. It starts optimizing eligible off-screen history at 80 message rows, or 8 when explicitly enabled. The two latest turns stay visible. Measurements pause during rapid scrolling, generation and reloads. Disable this option if the host layout shifts unexpectedly.

## Sessions and local data

Search, group, pin or archive sessions in the sidebar. **Permanent deletion removes stored conversation logs.** Archive sessions to keep their history.

- Deletion supports trusted standard JSONL stores. It can remove compressed logs, migration files, recognized branches and child sessions. Unknown files, unrecognized damaged descendants, attachments and host caches can remain. SQLite stores support archiving only.
- Batch deletion skips running and open sessions. Checks precede closure, but filesystem operations are not atomic. On Windows, locked files may require a retry. If a partial deletion fails, retry Permanent delete for the remaining files. Refresh other windows if they still show old entries.
- Preferences use browser local storage. Sidebar scroll position uses session storage. The host serves fonts locally.
- The heatmap counts local calendar days and excludes empty drafts. Daily records and deletion markers are retained for up to 400 days. All includes available session history. The heatmap adapts its width to the available space.
- By default, deletion removes associated usage. Under Appearance → Usage heatmap, keep usage after deletion or clear the ledger after confirmation. Clearing usage leaves conversations intact. If storage fails, free space and retry before closing the page.

## Build and verify

From the source archive, run `npm ci` followed by `npm run gate` on Node.js 24. The release package includes compiled clients and server code. Check `buildId` and `clientSha256` in `BUILD.json` to identify a build.

[Runtime](docs/RUNTIME.md) · [Build](docs/BUILD.md) · [Tests](docs/TESTS.md) · [Fonts](docs/FONTS.md) · [Text motion](docs/TEXT-MOTION.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

[MIT license](LICENSE). See [third-party notices](NOTICE.md) and [font licenses](fonts/NOTICE.md). This project is independent of DeepSeek and Anthropic.
