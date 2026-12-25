# 源码构建与产物核验

解压源码包后，在项目根目录执行。源码包省略可再生成的客户端脚本、构建缓存和历史测试记录。开发与测试建议使用 Node.js 24 和 npm 11。npm 安装包逐项列出 Markdown 文档，构建时核对 npm 实际文件清单并拒绝混入截图。六张截图保留在 Git 仓库和源码归档中，双语 README 从 GitHub 的 main 分支加载图片，离线时可在源码包的 docs/screenshots 目录查看。

```sh
npm ci
npm run gate
```

`gate` 在 Node 22/24 上依次执行构建、静态检查、字体核验、打包、带覆盖率的全套测试（含核心、专项和发布测试）与源码导出。Node 20 使用 `npm run gate:compat` 检查兼容性，执行同一套测试，省去该版本不支持的覆盖率参数和源码导出。任一步失败均会中断流程。只需生成客户端时执行 `npm run build`。强制编译使用 `node tools/build/compile.mjs --force`。

## 1.0.6 交付预算

| 对象 | 上限（字节） |
| --- | ---: |
| 主入口 | 690,000 |
| 主入口 gzip | 230,000 |
| 延迟包 | 260,000 |
| 延迟包 gzip | 93,000 |
| 两个脚本合计（未压缩） | 940,000 |
| 安装包（tgz） | 410,000 |

`test/release/budget.test.mjs` 按产物实际字节数检查前五项，gzip 使用级别 9。模块归属按 esbuild 输出单独核算，streamPacing 与 streamTiming 共享 5,100 字节。`tools/build/pack.mjs` 在打包后核对安装包上限。

`tools/build/literals.mjs` 在构建时复用重复字符串。只有脚本体积和 gzip 体积同时下降才采用变换结果。文档也参与源码哈希，修订后需重新构建并以本次 RELEASE.txt 核对产物。

## 构建输入和输出

- 修改源码请从 `src/` 和 `lib/server/` 入手。`lib/client.js` 是生成文件。
- `tools/build/compile.mjs` 并行生成生产和测试客户端，共享 CSS 转换。两份产物都通过语法检查后才写入。缓存命中要求源码和客户端、测试包、模块清单的摘要匹配。
- `test/generated/` 存放测试客户端、模块清单和缓存摘要。测试钩子仅用于测试客户端。
- `tools/build/hashSource.mjs` 定义源码范围，包含运行源码、测试、工具、依赖清单、说明、许可、图标与补丁。路径统一使用正斜线排序。生成文件、依赖目录及 dist 不参与源码摘要。
- `npm run pack:artifact` 先验证构建，再写入 `BUILD.json`、`dist/dsh-claude-suite-<版本号>.tgz` 和 `dist/RELEASE.txt`。构建标识由版本、加号和源码 SHA-256 前 12 位组成。包内记录源码摘要、客户端完整摘要与宿主版本范围；Node.js 版本只写入包外的 RELEASE.txt，避免同一份源码在不同 Node 版本下打出字节不同的包。

## 核验交付物

在 PowerShell 中执行 `Get-FileHash ".\dist\dsh-claude-suite-$((Get-Content package.json -Raw | ConvertFrom-Json).version).tgz" -Algorithm SHA256`，与同目录 RELEASE.txt 的末行比较。解包后可用同一命令核对 lib/client.js 与 BUILD.json 的 clientSha256。源码、客户端与压缩包各有独立摘要。跨环境复现时同时核对 Node.js、npm、锁文件和换行格式。

## 源码归档

运行 npm run gate 时，最后一步用 npm run pack:source 从构建输入清单复制文件，并在独立临时目录复核源码摘要。归档包括工作流、锁文件及测试语料，排除生成脚本、构建缓存、依赖目录、历史性能数据及工作区证据文件。解压后执行 npm ci 与 npm run gate 可重新生成 BUILD.json 和客户端脚本。打包环境需提供 tar。
## 发布到 npm

在公开 GitHub 仓库中为 npm 配置受信任发布者，工作流文件选 `test.yml`，环境名为 `npm`。建议为该环境启用人工审核。首次发包前需先在 npm 完成包名与发布权限设置。运行环境需 Node 24 和 npm 11.5.1 或更高版本。

本地可运行 `node tools/ci/repository.mjs OWNER/REPO` 写入实际 GitHub 仓库、主页及问题跟踪地址，随后重新构建。发布标签构建会从 GitHub 自动写入这三项。保持 package.json、锁文件及 CHANGELOG 首条版本一致。推送与包版本匹配的 v 标签后，工作流等待宿主标记、跨平台测试和存储矩阵全部通过，再使用 `npm publish --provenance` 发布已测试的安装包。候选版使用 next，正式版使用 latest。普通分支和拉取请求不会发布。
