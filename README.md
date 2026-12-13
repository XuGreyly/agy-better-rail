# AGY Better Rail (`agy-better-rail`)

为 Google Antigravity 左侧栏提供 **Lucide 自定义项目图标** 与 **Codex 风格可折叠「最近」对话栏**。插件采用 **原生插件 + Sidecar + CDP 动态注入** 架构，**零修改 `app.asar`**、零外部运行时依赖，与 Obsidian Prism 天然共存。

## 核心功能

### 1. 自定义项目图标（全量 Lucide 离线库）
- **2,275 个全量 Lucide 图标离线内置**：无运行时 CDN 依赖，支持**中文 / 英文 / 官方别名 / 多词组合搜索**（例如搜索 `火箭`、`数据库`、`文件夹 代码`、`文件夹 git`、`terminal`）。
- **单项目自由改色**：提供 10 个常用预设色、跟随主题默认色、原生取色器与 `#HEX` 输入。
- **全局统一尺寸与描边宽度**：所有 Lucide 图标通过 CSS 变量实时统一调节 **尺寸（`10–24px`）** 与 **描边宽度（`0.75–3.0`）**，入口在浮层底部「全局图标样式」折叠区（默认收起，点击展开）；可选“统一替换默认项目图标”，让未单独设置图标的项目保持完全一致的视觉规范。
- **React-safe 渲染**：仅隐藏原生图标并在同级插入自有 SVG，不删改宿主 React 节点；同步支持置顶会话副标题的项目小图标。

### 2. 「最近」对话栏（Codex 风格）
- **原生一致的位置与收起态**：直接追加在左侧栏虚拟滚动列表容器之后，收起时呈现为与原生 `置顶 >`、`项目 >` 风格完全一致的 **`最近 >`**（自动适配中/英文 UI 与深浅主题），不破坏虚拟列表定位。
- **展开内容与分批加载**：按最近活跃时间倒序展示跨项目对话（滑块 + 数字输入可调上限 **`1–100` 条**，默认 **`50` 条**）。当上限超过 20 条时，默认先显示 **20 条**，底部点击 **「显示更多 (+20)」** 每次递增 20 条，直到达到设定上限；折叠「最近」栏后再展开会自动重置回 20 条。支持运行状态点、相对时间显示与无刷新点击切换会话。
- **可选左侧对话图标（默认关闭）**：
  - 默认关闭以保持列表极简对齐；在「最近栏」设置中开启后，图标显示在对话名称**左侧**，自动联动所属项目的自定义 Lucide 图标与颜色；
  - 开启后展开全局参数调节：**图标饱和度（默认 `100%`，范围 `0%–200%`）**、**图标亮度（默认 `100%`，范围 `20%–200%`）**、**图标透明度（默认 `60%`，范围 `10%–100%`）**、**图标大小（默认 `10px`，范围 `8–20px`）** 与 **图标粗细（默认 `2.75`，范围 `0.75–3.0`）**，并内置实时多色预览、一键色调预设（标准 / 柔和 / 单色 / 鲜明）与单项双击复位。
- **主从多级数据源**：优先对接 Antigravity 官方本地 `ConversationService/ListConversations`，环境不可直连时自动降级为本地最近访问与侧栏同步记录（`~/.gemini/agy-better-rail/recent.json`），确保始终可用。

## 使用入口

- **配置项目图标与全局样式**：在左侧栏任意项目上右键 → 点击菜单底部 **「图标与外观…」**。
- **折叠 / 展开最近栏**：直接点击 **`最近 >`** / **`最近 ⌄`** 标题行。
- **配置最近栏**：鼠标悬停在 **`最近 >`** 标题行右侧点击齿轮图标，或直接右键 **`最近 >`** 标题行。

## 安装与启用

1. 确保 Node.js `>= 20`，且 Antigravity 通过带 `--remote-debugging-port=0` 参数的快捷方式启动（如已启用 Obsidian Prism 原生插件，则该快捷方式已就绪）。
2. 克隆仓库并运行一键安装脚本，将运行时文件同步至 `~/.gemini/config/plugins/agy-better-rail`（Windows 下 Antigravity 插件扫描会跳过目录联接 Junction，脚本采用真实目录原地同步）：
   ```bash
   git clone https://github.com/XuGreyly/agy-better-rail.git
   cd agy-better-rail
   node scripts/install.mjs install
   ```
   > 后续拉取更新后重新运行 `node scripts/install.mjs install` 即可原地同步；运行 `node scripts/install.mjs uninstall` 可卸载。
3. 打开 Antigravity **Customizations → Plugins**，启用 **AGY Better Rail**（如列表未即时刷新可按 `Ctrl+R`），宿主会自动拉起 Sidecar 守护进程并注入左侧栏。

### 可选环境变量

| 变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `AGY_RAIL_PORT` | `47896` | 本地 HTTP API 监听端口（仅绑定 `127.0.0.1`） |
| `AGY_RAIL_DATA_DIR` | `~/.gemini/agy-better-rail` | `config.json` 与 `recent.json` 存储目录 |
| `AGY_RAIL_CDP_PORT` / `AGY_CDP_PORT` | 自动读取 `DevToolsActivePort` | 手动指定 CDP 调试端口（`1..65535`，缺失时不会回退到 `9222`） |

## 配置格式

配置文件路径：`~/.gemini/agy-better-rail/config.json`

```json
{
  "version": 3,
  "projects": {
    "id:11111111-2222-3333-4444-555555555555": {
      "icon": "rocket",
      "color": "#3b82f6"
    }
  },
  "projectIcon": {
    "size": 16,
    "strokeWidth": 2.25,
    "replaceDefaultIcon": true,
    "defaultIcon": "folder"
  },
  "recent": {
    "enabled": true,
    "collapsed": false,
    "limit": 50,
    "showIcon": false,
    "iconOpacity": 0.6,
    "iconSaturation": 1,
    "iconBrightness": 1,
    "iconSize": 10,
    "iconStrokeWidth": 2.75
  }
}
```

## 本地 HTTP API

仅监听 `127.0.0.1:${AGY_RAIL_PORT || 47896}`。除 `GET /health` 外，全部接口需携带启动时生成的随机 48 位十六进制请求头 `X-AGY-Rail-Token`。

| 方法与路径 | 鉴权 | 说明 |
| :--- | :--- | :--- |
| `GET /health` | 公开 | 健康检查 |
| `GET /state[?since=<mtime>]` | 需 Token | 获取配置、已用图标 SVG 与总数；未变更时返回 `304` |
| `PUT /config` | 需 Token | 合并并原子持久化配置（支持 `projectPatch`、`projects`、`projectIcon`、`recent`） |
| `GET /icons/search?q=&limit=&offset=` | 需 Token | 中/英文/别名检索全量 Lucide 离线图标库 |
| `GET /icons/get?names=a,b` | 需 Token | 批量读取指定 Lucide 图标 SVG body |
| `GET /recent[?limit=&refresh=1]` | 需 Token | 获取合并排序后的最近对话列表 |
| `POST /recent/touch` | 需 Token | 记录单条活跃/点击对话 |
| `POST /recent/sync` | 需 Token | 批量同步客户端捕获的会话信息 |

## 卸载与无痕清理

- **即时清理当前页面**：在 Antigravity DevTools 控制台执行 `window.__AGY_RAIL__.dispose()`，左侧栏立即恢复原状。
- **停用 / 卸载插件**：在 Antigravity **Customizations → Plugins** 停用，并移除 `~/.gemini/config/plugins/agy-better-rail`。
- **清理配置（可选）**：删除 `~/.gemini/agy-better-rail/`。

## 测试与重建图标库

```bash
npm test
# 如需从新版 @iconify-json/lucide icons.json 重新生成离线库：
node scripts/build-lucide.mjs /path/to/icons.json data/lucide-catalog.json
```

## License

[MIT](./LICENSE) — Bundled [Lucide](https://lucide.dev/) icon paths are licensed under the ISC License.
