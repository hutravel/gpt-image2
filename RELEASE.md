## v0.10.9-fork.1（2026-12-30，基于上游 v0.10.9 合并）

### 新增

- 合入上游 v0.10.2–v0.10.9 的功能与修复：任务详情图片编辑历史树与独立预览弹窗、输入框模型列表「显示全部配置」开关、Seedream 5.5 放开 4K 像素上限、sub2api 异步接口支持 Grok 图像模型、BytePlus 国际版 dola-seedream 模型 ID 识别。
- 统一提示气泡交互与截断文本气泡组件，修复高分辨率图片在灯箱放大发糊、移动端编辑历史布局等问题。

### 变更

- 版本号更新至 `0.10.9-fork.1`。
- 未引入上游的 `/en/` 英文静态入口与 SEO 元数据（canonical / og 指向上游域名），页面品牌与元信息保持 fork 的 Image Paint 配置。
- 保留 fork 全部定制：提示词广场、云函数转发、ForkApiSettings、设置页隐藏 Agent/云同步/关于分页、服务商白名单、任务提示词缩略图胶囊等。

---

## v0.10.9-fork.1 (2026-12-30, based on upstream v0.10.9)

### Added

- Merged upstream v0.10.2–v0.10.9 features and fixes: image edit history tree with a dedicated preview modal, "show all profiles in the model list" setting, Seedream 5.5 4K size limit, Grok image models on sub2api async API, BytePlus international dola-seedream model ID detection.
- Unified tooltip interactions and shared truncated-text tooltip component; fixed blurry high-resolution images in the lightbox and mobile edit-history layout issues.

### Changed

- Bumped version to `0.10.9-fork.1`.
- Skipped upstream's `/en/` static entry and SEO metadata (canonical / og point to the upstream domain); page branding and metadata remain the fork's Image Paint configuration.
- Kept all fork customizations: prompt square, cloud-function relay, ForkApiSettings, hidden Agent/Sync/About settings tabs, provider whitelist, and thumbnail chips in task prompts.

---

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
