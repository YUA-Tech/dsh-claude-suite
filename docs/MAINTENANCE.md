# 第一次维护 Claude Suite

推荐使用 Node.js 24 和源码包。在根目录安装锁定依赖并构建，然后先跑对应场景。下面以会话重命名为例。

```sh
npm ci
npm run build
node --test test/core/maintenance.test.mjs test/core/sidebar-render.test.mjs
```

## 从现象定位修改点

侧栏模块位于 `src/sidebar/components/`，用量模块位于 `src/usage/`。表中测试名对应 `test/core/<名称>.test.mjs`。

| 现象 | 从这里开始 | 优先回归 |
| --- | --- | --- |
| 视图选项位置、焦点或偏好异常 | src/sidebar/controls.js、src/sidebar/storage.js | view-options-position、sidebar-render |
| 正文命中、索引重试或搜索取消异常 | contentSearch.js 和 useSidebarRows.js | sidebar-rc2、sidebar-render |
| 分组、筛选结果错误 | useSidebarRows 生成数据，createRowRenderers 渲染行 | sidebar-order、sidebar-render |
| 批量按钮状态或归档入口异常 | renderBatchBar、renderSidebarFooter，实际动作在 src/sidebar/actions.js | sidebar-batch、sidebar-host |
| 改名重复提交、焦点跳走 | useSessionRename 管理请求，useSidebarFocus 管理侧栏焦点 | maintenance、sidebar-render |
| 拖拽后位置异常 | useSidebarDrag 跟踪手势，useRowMotion 处理列表位移 | sidebar-order、sidebar-render |
| 选中条错位、折叠残留 | useSelectionSlide、useRailTransition、useSidebarMotionCleanup | sidebar-selection、sidebar-render |
| 用量丢失或重复 | usage.js 接收事件，tokenWriter 合并待写入值，ledger 记录数据 | maintenance、usage-ledger |
| 数字正确但卡片不刷新 | createCardMount 处理挂载，createUsageRenderer 更新视图 | usage-card、usage-grid |
| 主题扩散被中断 | src/features/themeToggle.js | theme-ripple |
| 流式文本切分异常 | 从 streamFade.js 追踪文本索引和字素边界 | stream-fade |

## 修改时保留的约束

- 侧栏入口 `src/sidebar/components.js` 组装状态和 Hook。条件显示放在渲染函数里，保持每次渲染的 Hook 顺序一致。跨帧回调通过 ref 读取当前节点，新增监听、计时器和动画时同时安排卸载清理。
- 以重命名为例，开始提交就锁定请求，等待宿主就绪后再检查组件是否已卸载。更新表单前比较会话 ID，焦点已转移时保留用户当前焦点。可在 maintenance 测试里延迟 ready，复现等待期间的卸载。
- Token 事件携带累计值。同一会话的待写入值取最大值，流结束时刷新。删除会话时同步移除待写入值。测试使用可控时钟，避免等待真实的重试延迟。
- 对外数据使用稳定字段名。内部辅助函数的参数可按名称调整顺序，构建优化与 _private 字段限制见 [运行机制](RUNTIME.md)。修改构建转换后检查源码调用和打包后行为。拆出文件时同步检查 test/release/budget.test.mjs 的统计范围。

## 交付前

运行 `npm run gate`，Node.js 20 使用 `npm run gate:compat`。检查 [测试说明](TESTS.md) 和 [构建说明](BUILD.md)。源文件和测试一起交付，生成物由构建命令重建。

涉及交互时，在 DSH 0.4.0-rc.2 中对照修改前后版本，并在旧宿主上检查搜索和工作区菜单的回退路径。重点复现拖拽中按 Escape、改名时切换会话、流式输出后删除会话、连续反向切换主题和插件卸载再启用。记录宿主版本、操作步骤及残留节点或焦点异常。自动化通过不能替代这些宿主检查。

## 模块接入

升级 DSH 时，先核对会话绑定与 Chat 键控数据源、插槽模块归属及布局结构，再跑实际 Web 回放。检查停止生成后活动订阅、文字高亮和观察器是否归零。宿主方法或组件引用发生变化时，先保留原生显示，避免包装两个组件或同时启动两个滚动器。多面板、第三方组件替换与卸载恢复需分别验证。

在 `src/app/entry.js` 装配功能，由 `src/app/featureRegistry.js` 统一管理即时安装、延迟安装和宿主能力检查。安装函数返回清理函数。异步任务完成时先校验当前启用状态和所属实例，避免旧任务写回。延迟样式插在主题节点之前，停用时随所属作用域清理。

修改面板样式时检查 `src/engine/surfaces.js` 的媒体规则、折叠状态和卸载恢复。发布前运行 `npm run gate`，对照[测试说明](TESTS.md)与[构建预算](BUILD.md)更新中英文说明和更新记录。
