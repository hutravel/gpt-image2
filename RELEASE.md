## v0.10.1-fork.1（2026-12-14）

### 新增

- 界面跟进上游 v0.10.1，支持简体中文与英文双语，首次打开按浏览器或系统语言选择，可在「设置 → 外观配置」切换。
- 跟进上游 v0.9.6–v0.10.1 的能力：多设备云同步（S3 兼容存储与 WebDAV）、New API 服务商、模型列表获取、Nano Banana 3 适配、Google 原生流式预览、跨任务切换条与全屏预览快捷键。

### 变更

- 源码基线升级到上游 v0.10.1，状态层拆分为 `src/store/`、服务商适配迁入 `src/providers/`、界面文案改由 `src/locales/` 维护，后续跟随上游升级不再需要手工合并。
- 品牌保持 Image Paint，顶栏入口为「画廊」与「广场」，Agent 入口不再显示，相关代码保留以便跟随上游。
  - 广场保留 7 个提示词来源，支持按语言、模式、分类与 NSFW 筛选，可一键把提示词和参考图套用到生图输入框。
  - 「设置 → API 配置」保留粘贴 JSON / Base64 导入，以及接口与模型多选的快捷设置。
- 广场的模型清单移除上游已不再支持的旧模型（GPT Image 1、Grok Imagine 1.5 系列），保存配置时会剔除不支持项并提示。

### 修复

- 任务卡片与任务详情中的图片引用改为「缩略图 + 名称」胶囊展示，不再显示原始标记。
- GIF 缩略图保存原图以保留动画，超过 10 MB 的仍压成静态图；复制 GIF 到剪贴板时提示已降级为首帧。
- 网页版图像请求经云函数转发时跳过流式请求，避免流式预览拿到整段响应后解析失败。

---

## v0.10.1-fork.1 (2026-12-14)

### Added

- Followed upstream v0.10.1 and added a Simplified Chinese / English interface that defaults to the browser or system language and can be switched in “Settings → Appearance”.
- Adopted the capabilities added in upstream v0.9.6–v0.10.1: multi-device cloud sync over S3-compatible storage and WebDAV, the New API provider, model list fetching, Nano Banana 3 support, native Google streaming previews, and cross-task navigation with full-screen shortcuts.

### Changed

- Rebased the source tree on upstream v0.10.1: state moved into `src/store/`, provider adapters into `src/providers/`, and interface copy into `src/locales/`, so later upstream updates no longer need manual merging.
- Kept the Image Paint branding. The header offers **Gallery** and **Square**, and the Agent entry is no longer shown while its code stays in place for upstream updates.
  - **Square** keeps its 7 prompt sources with language, mode, category and NSFW filters, and applies a prompt and its reference image to the input with one click.
  - **Settings → API configuration** keeps JSON / Base64 paste import plus shortcut pickers for the endpoint and model list.
- Removed models that upstream no longer supports (GPT Image 1 and the Grok Imagine 1.5 series) from the Square model list; saving a configuration drops unsupported entries and reports them.

### Fixed

- Image references in task cards and task details now render as a thumbnail plus label chip instead of the raw marker.
- GIF thumbnails keep the original file so previews stay animated, while files above 10 MB still fall back to a static frame; copying a GIF to the clipboard reports that only the first frame was copied.
- Streaming image requests on the web build bypass the cloud-function relay, so streamed previews no longer break on a buffered response.
