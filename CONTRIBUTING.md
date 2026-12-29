# 贡献指南

先看[维护指南](docs/MAINTENANCE.md)，按问题定位模块和回归测试。

建议使用 Node.js 24 和 npm 11 或 12，在源码根目录运行以下命令。

```sh
npm ci
npm run build
npm test
npm run test:special
npm run audit
npm run pack:artifact
npm run test:release
npm run pack:source
```

完整发布检查使用 `npm run gate`，另含字体核验。Node.js 20 使用 `npm run gate:compat`。构建细节见 [构建说明](docs/BUILD.md)。

- 修改客户端请编辑 src，服务端请编辑 lib/server。构建会重写 lib/client.js 和 lib/client.lazy.js。
- 提交前说明问题、复现步骤、修改范围与验证结果。界面调整请附明暗主题和中英文对照，注明 DSH 版本及平台。区分模拟测试与实机验证。
- 删除功能测试只使用临时目录和模拟会话。补充失败路径断言，确认未误删、未意外关闭会话。
- 发布时同步两份 README 的安装包、源码、校验文件和截图链接。修改 DSH 兼容范围时同步锁文件、宿主标记矩阵和存储测试。
- 维持体积预算。新增依赖请说明成本、许可与用途。用户可见变化写入 [更新记录](CHANGELOG.md)。
- 提交内容按本项目 [MIT 许可](LICENSE) 提供。请勿提交真实会话、凭据或账本。

安全问题请参阅 [安全政策](SECURITY.md)。

## 维护约定

- 跨模块传递的数据、订阅、回调、计时器和状态应按用途命名。局部数学坐标和短循环可保留通常的简写。`npm run check:naming` 守住单字母声明总数，新代码不得增加，已清理的文件不得回退。
- 新增模块或大幅增长现有模块时同步调整 `test/release/budget.test.mjs` 的每模块上限，并在提交说明中写明原因。
- 优先调用正式导出的逻辑，通过输入、返回值、DOM 状态和释放结果验证行为。避免按行号或变量名切片执行源码。包体积、清单和 CSS 产物检查可直接读取构建文件。
- 存储变化需覆盖写入冲突、快照变化、取消及数据保留。禁止从文件名推断可写权限或绕过后端拒绝。
- 修改宿主锚点时同步检查运行文档和动效工作室。只在实际打开对应场景后记录视觉验收。
