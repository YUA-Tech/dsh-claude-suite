<p align="center"><img src="https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/main/icon.svg" width="54" alt=""></p>
<h1 align="center">DSH Claude Suite</h1>

<p align="center">DeepSeek Harness 的 Claude 风味主题。搜索和整理会话，查看每日用量，按阅读习惯调节动效。</p>

<p align="center">
  <a href="https://github.com/YUA-Tech/dsh-claude-suite/actions/workflows/test.yml"><img alt="CI" src="https://github.com/YUA-Tech/dsh-claude-suite/actions/workflows/test.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-8a624e"></a>
  <a href="package.json"><img alt="Node.js 20+" src="https://img.shields.io/badge/Node.js-20%2B-56735b"></a>
</p>

<p align="center">
  简体中文 · <a href="README.en.md">English</a> ·
  <a href="https://github.com/YUA-Tech/dsh-claude-suite/releases/latest">下载</a> ·
  <a href="CHANGELOG.md">更新记录</a> ·
  <a href="https://github.com/YUA-Tech/dsh-claude-suite/issues">反馈问题</a>
</p>

![深色首页、消息输入区与快捷操作](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/main/docs/screenshots/01-home.png)

## 安装与启用

**Node.js 20+** · **DSH 0.2.2-rc.3 – rc.5** 或 **0.3.0-rc.1 – rc.5**

<details>
<summary>查看实测的 8 个桌面版本</summary>

`0.2.2-rc.3 || 0.2.2-rc.4 || 0.2.2-rc.5 || 0.3.0-rc.1 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.3.0-rc.4 || 0.3.0-rc.5`

</details>

### 安装插件包

在当前 DSH 配置的插件依赖目录打开终端，运行以下命令。

```sh
npm install https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.0.6/dsh-claude-suite-1.0.6.tgz
```

也可以[下载 .tgz 安装包](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.0.6/dsh-claude-suite-1.0.6.tgz)到同一目录，再运行 `npm install ./dsh-claude-suite-1.0.6.tgz`。[发布页](https://github.com/YUA-Tech/dsh-claude-suite/releases/tag/install-1.0.6)的 `RELEASE.txt` 中有 SHA-256 校验值。

也可把下载的 `.tgz` 拖给支持本机文件和命令执行的 AI，附上这句话。

> 请将附件安装到当前 DSH 配置的插件依赖目录，应用包内的 `cordis.patch.yml`，重载 DSH 并确认侧栏可用。

### 启用插件

1. 在 DSH 的补丁配置中应用 `node_modules/dsh-claude-suite/cordis.patch.yml`。如果已启用其他侧栏插件，先停用再应用补丁。
2. 重新加载 DSH，从侧栏打开会话。字体、外观和动效可在 **更多 → 设置 → Claude 个性化** 调整。

卸载时，先移除补丁并重新加载 DSH，恢复内置侧栏。然后在同一目录运行 `npm uninstall dsh-claude-suite`。

## 日常使用

| 会话侧栏 | 用量热力图 |
| :---: | :---: |
| ![工作区与会话列表](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/main/docs/screenshots/02-sidebar.png) | ![每日用量分布](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/main/docs/screenshots/03-heatmap.png) |
| 按工作区分组，搜索、置顶或归档会话。 | 拖动时间范围，查看每天的会话与 Token 用量。 |

### 动效工作室

先选「轻柔」「自然」或「利落」，再调节速度与强度。可单独关闭流式渐显等效果，或导入 JSON 配置。导入失败会保留当前设置。拖动选项条或开关时，松手确认，按 Esc 取消。

<details>
<summary>查看动效工作室实机截图</summary>

![预设、速度、强度与功能开关](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/main/docs/screenshots/04-motion-studio.png)

</details>

实机截图来自 Windows 版 DSH，灰色区域已遮挡个人信息。

[浅色设置预览](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/main/docs/screenshots/zh.png) · [深色设置预览](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/main/docs/screenshots/en.png)

### 长对话性能

推荐使用「自适应」。对话达到 80 行消息时，插件会优化屏幕外的旧消息。手动开启时门槛为 8 行。最近两轮始终保留，快速滚动、生成回复或重载时会暂停测量。若布局出现异常，可在「性能」中单独关闭这项优化。

## 数据与操作

**永久删除会移除会话日志。需要保留记录时，请选择归档。** 仅标准 JSONL 存储支持永久删除。SQLite 等其他后端可使用归档。

<details>
<summary>删除范围、批量操作与失败重试</summary>

- **会删除**：匹配规则的 JSONL／压缩日志、迁移临时文件、宿主能识别的旁支和子代理会话，以及清空后的会话目录（含遗留的 `session.lock`）。目录里无法识别的文件会保留。宿主跳过的损坏日志可能无法识别为后代，因此也可能保留。
- **不会删除**：会话中的图片和文件附件、宿主缓存。宿主的附件库按内容哈希存储、只读且没有删除接口，这些内容会一直保留在附件库中，插件无法清理。
- **失败时**：空闲会话只有在所有可预见的检查通过后才会被关闭。若仍在关闭后失败，界面会说明会话已关闭，并在它原本在屏幕上时自动重新打开。部分删除可点击“永久删除”重试，继续删除剩余部分。
- **批量删除**：多选后可批量删除。运行中和当前打开的会话会被跳过，逐个执行，每个会话都走与单个删除相同的检查。
- **限制**：仅支持标准 JSONL 存储布局；Windows 上杀毒软件或索引器占用文件时会重试数秒后才报“文件被占用”；检查与删除之间并非原子操作，存储根目录需由可信宿主管理。

</details>

### 用量与偏好

- 用量按本地自然日统计，排除空白草稿。逐日账本与删除标记保留近 400 天。「全部」会计入宿主仍可提供的历史会话。
- 默认删除会话时同步移除用量。若要保留统计，在「外观 → 用量热力图」中开启「删除会话时保留热力图用量」。单独清除热力图记录不会删除实际会话。
- 偏好保存在浏览器本地，侧栏滚动位置保存在会话存储中。若用量卡提示写入失败，请先释放空间并重试，以免关闭页面后丢失未保存的增量。

## 从源码构建

在项目根目录使用 Node.js 24 和 npm 11 运行以下命令。

```sh
npm ci
npm run gate
```

安装包位于 `dist/`。下载或自行构建后，可将安装包的 SHA-256 与 `RELEASE.txt` 末行比对。包内 `BUILD.json` 记录了构建标识与客户端摘要。

[运行逻辑](docs/RUNTIME.md) · [构建核验](docs/BUILD.md) · [测试](docs/TESTS.md) · [字体](docs/FONTS.md) · [文字动效](docs/TEXT-MOTION.md) · [贡献指南](CONTRIBUTING.md) · [安全政策](SECURITY.md)

本项目原创代码采用 [MIT 许可证](LICENSE)。GSAP、第三方图标和字体各自适用的条款见 [第三方声明](NOTICE.md) 和 [字体声明](fonts/NOTICE.md)。MIT 许可不授予 Claude 商标使用权。本项目与 DeepSeek、Anthropic 无隶属或背书关系。
