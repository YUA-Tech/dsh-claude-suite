<p align="center"><img src="https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/icon.svg" width="54" alt=""></p>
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

**[下载安装包 dsh-claude-suite-1.2.0.tgz](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/dsh-claude-suite-1.2.0.tgz)** · [发布说明](https://github.com/YUA-Tech/dsh-claude-suite/releases/tag/install-1.2.0) · [SHA-256](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/RELEASE.txt) · [源码包](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/dsh-claude-suite-src-1.2.0.tar.gz)

## 安装与升级

**1.2.0 支持 DSH 0.4.0 RC2**，同时保留 0.2.2 和 0.3.0 系列中已适配的候选版本。

1. 下载上方的 `dsh-claude-suite-1.2.0.tgz`。GitHub 自动生成的 Source code 和源码包都需要先构建。
2. 在 DSH 桌面版打开 **插件 → 添加插件 → 安装第三方插件**，粘贴下载文件的完整路径。已有 1.0.6、1.1.1 或其他旧包时，也请用新文件更新当前配置。
3. 启用插件，停用其他接管侧栏的插件，重启 DSH。确认插件版本为 **1.2.0**，打开工作区旁的 **视图选项**。字体、主题和动效在 **更多 → 设置 → Claude 个性化** 中调整。

<details>
<summary>支持的 DSH 版本、手动安装和卸载</summary>

`0.2.2-rc.3 || 0.2.2-rc.4 || 0.2.2-rc.5 || 0.3.0-rc.1 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.3.0-rc.4 || 0.3.0-rc.5 || 0.4.0-rc.2`

手工管理配置时，使用 Node.js 20+，在当前 DSH 配置的插件依赖目录执行以下命令。已用桌面版安装的用户可跳过。

```sh
npm install https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/dsh-claude-suite-1.2.0.tgz
```

本地文件也可以直接安装，如 `npm install ./dsh-claude-suite-1.2.0.tgz`。请按实际下载位置调整路径。

将 `dsh-claude-suite` 加入 `dsh.profile.bundles` 一次。旧式配置可改用 `node_modules/dsh-claude-suite/cordis.patch.yml`。升级时沿用已有的加载方式，避免重复应用补丁。

卸载时先停用插件并重启，确认内置侧栏恢复。手工安装的用户先移除对应的组合包或补丁配置，再在原目录运行 `npm uninstall dsh-claude-suite`。

</details>

## 视图选项

打开一次菜单就能连续调整各项，结果立即显示，偏好保存在本机。可用方向键移动，按 Esc 收起并返回按钮。

| 深色 · 按工作区 | 浅色 · 工作区树 |
| :---: | :---: |
| ![深色视图选项](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/view-options-dark.png) | ![浅色视图选项](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/view-options-light.png) |

| 想做什么 | 建议设置 |
| --- | --- |
| 区分同一目录下的多个工作区 | 选「按工作区」。选「工作区树」可按主目录层级展开，重名或共用目录的工作区仍各自独立。 |
| 跨项目查看最近的对话 | 选「单列表」和「最近更新」，或用「时间线」按日期浏览。需要固定顺序时切到「手动排序」。 |
| 找回归档会话 | 选择「仅已归档」或「全部会话」。计数按当前工作区范围统计，折叠分组不影响数量。 |
| 调整一屏显示的会话数 | 选择「紧凑」「标准」或「舒展」。用「批量选择」可一次置顶、归档或恢复多条会话。 |

**恢复默认** 会清除工作区筛选，展开分组，恢复按工作区、最近更新、隐藏已归档和标准密度。手动排序记录和置顶顺序会保留。

### 工作区与搜索

RC2 可用原生工作区编辑器管理附加目录。搜索会先匹配标题、会话 ID、工作区和路径，再合并宿主索引返回的正文结果。结果遵循当前工作区和归档范围。插件不保存命中片段。索引未完成时可以稍后重试，缺少搜索接口时仍可按标题和目录查找。

<details>
<summary>查看以往 Windows 版的首页、侧栏与用量热力图</summary>

![深色首页与输入区](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/01-home.png)

| 会话侧栏 | 每日会话和 Token 用量 |
| :---: | :---: |
| ![工作区与会话列表](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/02-sidebar.png) | ![每日用量分布](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/03-heatmap.png) |

</details>

### 动效工作室

先选「轻柔」「自然」或「利落」，再调节速度与强度。可单独关闭流式渐显等效果，或导入 JSON 配置。导入失败会保留当前设置。拖动选项条或开关时，松手确认，按 Esc 取消。

<details>
<summary>查看动效工作室实机截图</summary>

![预设、速度、强度与功能开关](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/04-motion-studio.png)

</details>

视图选项截图来自 DSH 0.4.0 RC2 Web 版。其他预览取自早期 Windows 版，灰色区域已遮挡个人信息。

[浅色设置预览](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/zh.png) · [深色设置预览](https://raw.githubusercontent.com/YUA-Tech/dsh-claude-suite/install-1.2.0/docs/screenshots/en.png)

### 长对话性能

流式输出沿用 DSH 的原生滚动、Markdown 渲染和停止操作。窗口失焦或隐藏时，插件暂停持续动效。长会话推荐使用「自适应」。对话达到 80 行消息时，插件会优化屏幕外的旧消息。手动开启时门槛为 8 行。最近两轮始终保留，快速滚动、生成回复或重载时会暂停测量。若布局出现异常，可在「性能」中单独关闭这项优化。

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

在项目根目录使用 Node.js 24 和 npm 11 或 12 运行以下命令。

```sh
npm ci
npm run gate
```

安装包位于 `dist/`。下载或自行构建后，可将安装包的 SHA-256 与 `RELEASE.txt` 末行比对。包内 `BUILD.json` 记录了构建标识与客户端摘要。

[运行逻辑](docs/RUNTIME.md) · [构建核验](docs/BUILD.md) · [维护指南](docs/MAINTENANCE.md) · [测试](docs/TESTS.md) · [字体](docs/FONTS.md) · [文字动效](docs/TEXT-MOTION.md) · [贡献指南](CONTRIBUTING.md) · [安全政策](SECURITY.md)

本项目原创代码采用 [MIT 许可证](LICENSE)。GSAP、第三方图标和字体各自适用的条款见 [第三方声明](NOTICE.md) 和 [字体声明](fonts/NOTICE.md)。MIT 许可不授予 Claude 商标使用权。本项目与 DeepSeek、Anthropic 无隶属或背书关系。
