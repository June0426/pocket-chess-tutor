# 口袋棋师（Pocket Chess Tutor）

在 Lichess 普通谜题里试错后，用中文看懂对手能怎样反击、推荐着法改变了什么。可以在教学小棋盘上逐步比较两条线路，无需手动复制 FEN。

仅用于国际象棋学习、普通谜题分析和题后复盘。严禁用于实时对弈作弊、通信棋或禁止外部辅助的活动。扩展不会替你走棋。

## 安装 2.0.3

1. 下载 [扩展安装 ZIP](https://github.com/June0426/pocket-chess-tutor/releases/download/v2.0.3/pocket-chess-tutor-extension-v2.0.3.zip)，解压到固定文件夹。打开后应能直接看到 manifest.json。不要加载整个仓库或内层的 source.zip。
2. 在桌面 Chrome 打开 `chrome://extensions`，或在 Edge 打开 `edge://extensions`。开启开发者模式，选择“加载已解压的扩展程序”，选中上一步的文件夹。
3. 刷新已经打开的谜题页面。更新时请保留一份扩展，重新加载后再刷新页面。

## 练习与复盘

1. 打开 [Lichess 普通谜题](https://lichess.org/training)，正常点击或拖动走棋。进入页面后再尝试走法，扩展无法找回加载前的尝试。
2. 如果谜题判错，点击可拖动的「口袋棋师」，从「历史错误走法」选择本题的一次尝试。换题会清空旧题记录。
3. 先看「给我一点提示」，或选择「为什么我这步不行」「为什么推荐走法更好」。谜题判错的着法也可能有实战价值。
4. 在「查看后续变化」中用上一步、下一步复盘。红色表示谜题错着，绿色表示推荐或续着，橙色表示对手应对，蓝色表示攻击或保护。可关闭辅助标记，点「收起」回到训练。

## 适用范围与隐私

- 面向支持 Manifest V3 和 offscreen 的 Chromium 桌面浏览器，清单最低 Chrome 116。仅适配 lichess.org 的普通 training 页面及其谜题回看，不支持一般对局分析页、连胜挑战或手机原生应用。
- 依赖页面棋谱和判题标记。页面结构改变、棋谱不完整或错着节点未被观察到时可能漏记。请先刷新页面再试。有限深度的引擎变化只代表可能的应对，中文规则不能解释所有复杂战术。
- 内容脚本读取匹配页面的谜题与走棋信息。offscreen 权限用于在扩展自己的隐藏文档内运行本地引擎。错着保存在内存中，标签页 sessionStorage 只记面板展开偏好。扩展无需额外账号，不上传棋局，不调用远程分析服务。访问 Lichess 本身需要联网。

## 源码与构建

使用 TypeScript、chess.js、Stockfish.js 单线程 WASM、Web Worker、esbuild 和 fflate。建议 Node.js 22.17 与 npm 10。首次安装依赖需访问 npm 或使用完整缓存。

```sh
npm ci
npm test
npm run build
node extension/check.mjs --offline
node extension/check.mjs --offline --i6EKz
```

最后两项需要本机安装 Edge，使用离线页面样本。构建后可直接加载 release/pocket-chess-tutor-extension。

| 目录 | 用途 |
| --- | --- |
| extension/ | 清单、捕获、消息转发、引擎宿主、教学面板、构建和浏览器检查 |
| src/ | 棋局校验、引擎通讯、线路对比和中文解释 |
| public/ | 原始棋子 SVG 和许可文本 |
| tests/ | Vitest 回归测试 |
| packages/ | 可直接解压的安装包，含本版扩展源码压缩包 |

## 第三方与许可

本项目采用 [GNU GPL 第 3 版](LICENSE)（仅限该版本，GPL-3.0-only），不提供担保。第三方组件保留各自的许可和署名。Stockfish.js 使用 GPLv3，chess.js 使用 BSD-2-Clause，CBurnett 棋子按 GPLv3 使用。参见 [署名、对应源码和许可说明](THIRD_PARTY.md)及[版本记录](CHANGELOG.md)。
