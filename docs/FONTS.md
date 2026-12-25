# 字体加载与回退

| npm 依赖 | 版本 | 文件 |
| --- | --- | --- |
| @fontsource-variable/noto-serif-sc | 5.3.2 | 101 个常规字形分片 |
| @fontsource-variable/eb-garamond | 5.3.0 | 7 个常规和 7 个斜体分片 |

`lib/server/font-catalog.js` 定义版本与精确路径。构建从 Noto Serif SC 的 unicode.json 读取字符范围。字体二进制由 npm 依赖提供，不内嵌至客户端脚本。

注册路由时只解析依赖版本与随包摘要表，不读取 WOFF2 内容。首次请求（包括 HEAD 和条件请求）异步核对文件头、长度、文件身份和 SHA-256。同一分片共享在途检查，最多同时校验四片，首个 GET 直接复用已校验字节。后续请求通过文件句柄复核身份。浏览器请求 `/claude-suite-font/` 下的具体文件，支持 GET、HEAD 和 If-None-Match。文件身份变化时拒绝继续使用已登记的缓存标识。

浏览器加载失败时，`src/engine/fontRuntime.js` 按字体族、字重、样式和字符范围定位唯一分片。宿主提供传输服务时，通过相应的 `/api/claude-suite-font/` 路径恢复，最多并行两个请求。临时错误可重试一次。样式卸载时取消请求并撤销对象 URL。

如显示系统回退字体，请核对依赖版本并重启宿主。源码环境执行 `npm run fonts` 可逐项核验。授权信息见 [字体声明](../fonts/NOTICE.md)。
