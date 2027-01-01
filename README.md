# Firefox 反指纹加固套件（Windows）

一套**离线、可验证**的 Firefox ESR 加固配置：统一化的 `user.js`、便携启动器、内嵌检测扩展、本地指纹自检页。

> **定位**：不是浏览器，也不做内核。它站在 Firefox 的 RFP（resistFingerprinting）之上，把配置、启动方式、验证手段做成一份可复现的东西。
>
> **它不保证匿名**，只做两件事：把指纹归一化到大众值、关掉可被读取的旁路。IP、账号、行为特征不在它的能力范围内。

## 威胁模型

| 防 | 不防 |
|---|---|
| 广告/画像/跨站追踪读取稳定设备指纹 | 你登录后的平台（登录了就是"你就是你"） |
| 一般站点通过 Canvas/WebGL/WebAudio/WebRTC 识别设备 | 出口 IP、ISP、上游网络 |
| 跨站关联（状态隔离 + 退出清理） | 定向调查、本机恶意软件、物理接触 |
| 遥测与后台联网 | 键盘/鼠标行为特征 |

**反直觉的一点**：反指纹靠"混入人群"，不靠"隐藏"。小众的加固配置本身可能更独特；一份公开的固定配置也可能被针对性探测。这套东西能降低可识别性，但不能让你"隐身"。

## 目录结构

```
.
├─ start.cmd                    ← 双击启动（默认标准档）
├─ profile/
│  ├─ user.js                   ← 加固配置（每次启动重新应用）
│  ├─ compat-overrides.js       ← 兼容档覆盖项
│  └─ chrome/userChrome.css     ← 精简工具栏
├─ extension/                   ← 扩展「同质化检测」源码（未签名 XPI 源）
│  ├─ probe-core.js             ← 统一探针（扩展弹窗与整页自检共用）
│  ├─ popup.html / popup.js / popup.css
│  ├─ manifest.json
│  └─ icons/icon.svg
├─ verify/                      ← 本地指纹自检页（完全离线，整页版）
│  ├─ index.html
│  ├─ verify.js
│  └─ verify.css
├─ scripts/
│  ├─ launch.ps1                ← 启动器：找引擎、准备 profile、同步扩展、带参数启动
│  ├─ build-xpi.ps1             ← 把 extension/ 打成 extension.xpi（可复现）
│  └─ fetch-engine.ps1          ← 下载 Firefox ESR 并校验 SHA256，解包成便携引擎
└─ LICENSE                      ← MIT
```

仓库**不含**引擎二进制、运行期 profile（`runtime/`）与打包产物（`extension.xpi`），三者均由脚本生成或被 `.gitignore` 排除。

## 首次使用

需要 Windows 10/11 与系统自带的 PowerShell 5.1+、curl.exe。

```powershell
git clone <repo-url> firefox-hardening-kit
cd firefox-hardening-kit
powershell -ExecutionPolicy Bypass -File scripts\fetch-engine.ps1   # 下载 Firefox ESR，对照官方 SHA256SUMS 校验后解包
start.cmd
```

也可以直接下载 ZIP 解压后执行后两条。`fetch-engine.ps1` 从 Mozilla 官方地址取 ESR 安装包：优先 6 连接分片并行下载（慢网回退单线程），对照官方 `SHA256SUMS` 校验，哈希不匹配会删除并中止。解包优先用本机 7-Zip，其次 bsdtar，都没有时回退到安装包的静默安装模式。

首次启动会自动打开自检页；扩展 `extension.xpi` 在启动时自动重建并同步进 profile，无需手动安装。

## 模式与多身份

```
start.cmd                    # 标准档，默认身份
start.cmd private            # 标准档 + 隐私窗口
start.cmd compat             # 兼容档：关掉 RFP 与 WebGL 等限制，换站点兼容性
start.cmd verify             # 用标准档配置打开整页自检
start.cmd standard work      # 第二个参数 = 身份名，独立 profile
```

- 身份名对应独立 profile：`runtime\profile-<名字>`（默认身份是 `runtime\profile`），不同身份不共享 Cookie、缓存、扩展状态。它只防"两个身份被关联"，不防"网站知道你是谁"。
- **引擎版本变化时**，启动器把旧 profile 归档为 `profile.old-<时间戳>` 并重建；旧 profile 被占用时会提示先关窗口。

## 内嵌扩展「同质化检测」

- 点工具栏图标弹出 380px 小窗，六组约 40 项检测：基础环境 / 屏幕与窗口 / 渲染面 / 网络与协议 / 其它旁路 / 权限默认值，每项带「已归一 / 已关闭 / 需注意 / 参考」徽标，顶部四个计数，可重新检测。
- **优先注入当前页面主世界执行**（`scripting.executeScript` + `world: "MAIN"`），读到的是页面实际能读到的值；受限页面（`about:` 等）自动回退到扩展环境并在顶部标明。
- 完全离线，不发任何网络请求；只申请 `activeTab` 与 `scripting` 权限。
- 探针只有一份：`extension/probe-core.js`，弹窗和整页自检都调它。
- 未签名 XPI 能加载是因为 ESR 接受 `xpinstall.signatures.required = false` 与 `extensions.autoDisableScopes = 0`；官方 release 版 Firefox 会因签名校验拦下。

## 加固内容（对应 `profile/user.js`）

- **反指纹**：`privacy.resistFingerprinting` + letterboxing + `privacy.spoof_english`。
- **语言归一**：`intl.accept_languages = "en-US, en"`。实测只有这一项能把 `navigator.languages` 真正归一（`spoof_english` 单独设置无效）。
- **状态隔离**：严格追踪保护、`cookieBehavior=5`（Total Cookie Protection）、第三方存储分区、容器支持。
- **网络旁路**：WebRTC 关闭；预取/预测/DNS 预解析关闭；Referer 跨站裁剪；sendBeacon 关闭；Windows SSO 关闭。
- **渲染旁路**：WebGL 关闭；WebAudio 关闭；Canvas 读取受 RFP 管控；语音合成关闭；视频统计关闭。
- **传感器**：地理位置、电池、手柄、VR、振动、网络信息、性能计时全部关闭。
- **遥测**：telemetry / studies / Pocket / 推荐内容 / 崩溃上报 / 区域探测 / AI 功能全关。
- **落盘**：磁盘缓存关闭；退出清理 Cookie、缓存、历史、表单、站点设置。

## 实测结果（Firefox 153.9.0esr，标准档）

| 项 | 实测取值 | 结论 |
|---|---|---|
| User-Agent | `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:153.0) Gecko/20100101 Firefox/153.0` | 通用值 |
| languages / language | `en-US, en` / `en-US` | 已归一 |
| 时区偏移 | `0` | 已归零 |
| 时区名 | 每会话随机（观察到 `Atlantic/Reykjavik` 等） | 不可关联 |
| hardwareConcurrency / maxTouchPoints / devicePixelRatio | `4` / `10` / `2` | 通用值 |
| Canvas | 同内容两次读取结果不同 | 已随机化 |
| WebGL / WebAudio / WebRTC | 全部不可用 | 已关闭 |
| Client Hints / Battery / 语音合成 / connection | 未暴露或不可用 | 已关闭 |
| 权限默认值（定位/通知/摄像头/麦克风） | `denied` | 已拒绝 |

## 已知限制与代价

1. **IP 改不了**。本套件只处理浏览器层；要换出口请自行配代理/VPN，并注意 WebRTC、DNS 泄漏。
2. **标准档把语言归一为 en-US、时区偏移归零**，部分中文站可能跳英文版，时间显示差 8 小时。这是归一化的代价，不是 bug；需要中文环境就切 `compat`。
3. **WebRTC / WebGL / WebAudio 关闭**会让视频通话、网页游戏、在线绘图、部分验证码不可用；遇到就切 `compat`，别在标准档里单独放行。
4. **引擎不会自动更新**。ESR 点版本发布后需自行更新：删除 `engine\firefox-esr` 后重跑 `fetch-engine.ps1`，或替换目录。停止维护后旧引擎不再有安全更新，这是本套件最大的现实风险。
5. **RFP 的取值随内核版本变化**，自检页的判断是启发式，换版本后请重跑一次。
6. **扩展未签名**：只适用于本套件的便携 ESR 引擎。
7. **静默安装会写注册表**：本机没有 7-Zip 时，`fetch-engine.ps1` 回退到 Mozilla 安装包的静默安装，会在 `HKLM/HKCU\SOFTWARE\Mozilla\Firefox` 留下条目并生成卸载项，不是严格意义上的绿色软件。介意的话装个 7-Zip 后删掉 `engine\firefox-esr` 重跑，解包出来就是纯目录。
8. **匿名性上限由出口与账号决定**：同一 IP 登录同一账号，浏览器层做得再干净也没用。

## 常见问题

- **双击 `start.cmd` 没看到自检页**：自检页只在首次启动自动打开一次；之后用 `start.cmd verify`，或把 `verify\index.html` 拖进窗口。
- **提示找不到引擎**：先跑 `powershell -ExecutionPolicy Bypass -File scripts\fetch-engine.ps1`。
- **换了引擎后第一次启动提示 profile 被占用**：先关掉旧浏览器窗口再启动。
- **工具栏没有扩展图标**：点地址栏右侧的拼图图标（扩展面板）里找「同质化检测」，右键可固定到工具栏。
- **改了 `extension/` 里的文件**：启动器会检测到源码比 `extension.xpi` 新并自动重建；也可手动跑 `scripts\build-xpi.ps1`。

## 许可证与第三方

- 本项目代码以 [MIT](LICENSE) 发布。
- 运行时使用的 Firefox ESR 由 Mozilla 提供，许可为 MPL-2.0，**不随仓库分发**，由 `scripts/fetch-engine.ps1` 从 Mozilla 官方地址下载并校验 SHA256。Firefox 名称与商标归 Mozilla Foundation 所有，本项目与 Mozilla 无关。
