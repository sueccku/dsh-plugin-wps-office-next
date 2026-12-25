# npm 发布检查单（release checklist）

> 适用：把本仓库作为 **npm 公开包** `dsh-plugin-wps-office-next` 发布到 `https://registry.npmjs.org/`。
> 决策依据：D18 由 B 改为 A（开始发布）、D2 = A（`files` 改成显式子路径）、D3 = A（首发版本 0.6.0）、
> D4 = B（`publishConfig.registry` 入库、凭证不入库）、D5 = A（只维护这份文档检查单）。
> 这份文档是**手动流程**：本仓库没有发布用的 CI 工作流。
>
> **首次真发布已发生**：`dsh-plugin-wps-office-next@0.6.0` 于 **2026-10-02** 发布到 registry.npmjs.org。
> **2026-10-02 实测**：`npm login` 之后 `npm publish` 仍会报 `EOTP`，需要按提示做一次浏览器授权（本机就是这样过的）；
> 想彻底免掉 OTP，得换成勾了 `Bypass 2FA` 的 Granular token（或 Automation 类型的 classic token）。

---

## 0. 一次性准备

| 项 | 要求 | 怎么确认 |
| --- | --- | --- |
| npm 账号 | 已注册并登录 registry.npmjs.org | `npm whoami --registry https://registry.npmjs.org` 打印出用户名 |
| 发布凭证 | 推荐 **Granular Access Token**：权限 Read and write、勾选 **Bypass 2FA**、有效期自定，只对本包有效 | 写入用户级 `~/.npmrc`：`//registry.npmjs.org/:_authToken=<token>` |
| 或者 | 发布时按 npm 提示做一次浏览器授权 / 输 6 位 OTP | 见下面的「2026-10-02 实测」 |
| 包名归属 | 首发之后，包的 owner 就是发布账号 | `npm owner ls dsh-plugin-wps-office-next` |
| 首次发布权限 | npm 对**从未发布过的包**默认算 public；若报 `402 Payment Required`，加 `--access public` | — |

**2026-10-02 实测（本机真实遇到的两件事）**

1. 本机原先 `registry=https://registry.npmmirror.com/`（只读镜像，**不接受发布**）。为发布做了 `npm login` 后，
   `~/.npmrc` 的 `registry` 被改写成 `https://registry.npmjs.org/`，并多出一行
   `//registry.npmjs.org/:_authToken=…`（token 只在本机，**没有进仓库**）。副作用：这台机器之后所有 `npm install`
   都从 npmjs 拉包，不再走镜像 —— 需要镜像的话自己把 registry 那行改回去。
2. 这个 token **仍然会触发 OTP**：直接发布时报

   ```
   npm error code EOTP
   npm error This operation requires a one-time password.
   npm error Open this URL in your browser to authenticate: https://www.npmjs.com/auth/cli/***
   npm error After authenticating, your token can be retrieved from: https://registry.npmjs.org/-/v1/done?authId=***
   ```

   处理方式二选一：
   - **按提示做一次**：浏览器打开那个授权链接完成验证，回到终端重跑 `npm publish`（会话式授权，最省事）；
   - **换个 token**：在 npmjs 账号里删掉现有 token，重新建一个 **Granular Access Token** 并**勾选
     `Bypass 2FA`**（或建一个 **Automation** 类型的 classic token，它天然绕过 2FA），写回
     `//registry.npmjs.org/:_authToken=<新 token>`，之后发布不再要 OTP。

   `npm publish --dry-run` **不需要** OTP，所以它全绿并不代表真发布能过 —— 这两步要分开看。

3. **`unpublish` / `deprecate` 这类破坏性写操作，任何 token 都走不通（2026-10-02 实测，三次）**：
   - Granular token **没勾** Bypass（`bypass_2fa: false`）→ `npm unpublish` 回 `EOTP`；
   - Granular token **勾了** Bypass（`bypass_2fa: true`）→ npm 直接**禁止**该操作：

     ```
     403 Granular access tokens that bypass two-factor authentication may not perform this action.
     https://gh.io/npm-gat-bypass2fa-deprecation
     ```

     即 Bypass 只对 `publish` 放行，**对 unpublish/deprecate 是明确禁止**；
   - **授权 URL 与发起那一次命令的进程绑定**：在非交互终端（脚本 / 后台任务）里跑，npm 不会挂起等待，
     会直接退出并打印 URL —— 那个 URL 对下一次命令无效（authId 变了）。
   - 因此这类操作**只有一条可行路径**：**在交互终端里亲自跑那一条命令、让它挂着**，浏览器打开它打印的
     `https://www.npmjs.com/auth/cli/…` 并确认，命令随后自行完成。
     （2026-10-02 就是这么把 `0.6.0` 撤掉的：`npm unpublish …@0.6.0` → 浏览器确认 → 完成后 registry 上只剩 `0.6.1`。）

**另一个坑**：
仓库里的 `publishConfig.registry` 会让 `npm publish` 自动改投 npmjs，所以**不要**在发布命令里再写
`--registry=https://registry.npmmirror.com/`；想显式一点就写 `--registry=https://registry.npmjs.org/`。
`get` 类命令（`npm view` / `npm whoami`）不受 `publishConfig` 影响，要自己带 `--registry`。

---

## 1. 发布前检查（全部必过）

工作区必须干净，只包含本次发布该有的改动（提交纪律：**只写明确路径，禁止 `git add -A`**）：

```powershell
Set-Location "D:\dsh\a"
git status --short
node -e "console.log(require('./package.json').version)"   # 必须等于本次要发的版本
```

静态门禁（**不需要 WPS**；与 CI 同一组，命令清单只在 `scripts/run-gates.mjs` 维护）：

```powershell
npm run gates:release
```

- 步骤与顺序只以 `scripts/run-gates.mjs` 为准（`node scripts/run-gates.mjs list` 可看）：tsc 与 `mcp/dist` 对账、生成器与哈希对账（脏工作树也可用）、宿主重建与对账、lint、`verify --static`、参数契约、spec 复现、`test:static`、`verify:package`、文档数字对账。
- 只想做只读核对（**不写工作区**）：`npm run gates:verify`；快速回归（只读检查 + `test:static`）：`npm run gates:quick`。
- 逐文件跑测试前先清掉插件自己发布的两个环境变量，否则 plugin.test.mjs 会假失败：
  `$env:WPS_OFFICE_MCP_ENTRY=$null; $env:WPS_OFFICE_HOST_SCRIPT=$null`

真机部分（**按需：发版前先问用户，用户说「跑」才跑** —— R13，见 [AGENTS.md](../AGENTS.md) §2/§4；
原 R9「发版前必跑」已于 2026-10-10 被取代。需要在跑着 WPS 的机器上；没跑时在发布记录里写明「本次未跑真机」）：

```powershell
# 按需执行（R13）：发版前先问用户「要不要跑测试」，用户说跑才跑
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-tests.ps1   # 整轮 + 按 PID 基线回收本次启动的 WPS（专用机加 -AllWps）
node scripts\e2e.mjs --setup --timeout 420 --profile wpse2e                  # 一键端到端；需环境里有 DEEPSEEK_API_KEY（会真实调用模型，先获用户同意）
node scripts\accept-install.mjs                                              # 全新 profile 安装验收
```

测试分层/回归建议见 [AGENTS.md](../AGENTS.md) §1：`run-tests.ps1 -Tier smoke|core|full`（`full` = 整轮；`smoke`/`core` 子集不写 `test/summary.json` / `test/baseline.json`）；`node scripts/suggest-regression.mjs` 按 diff 给建议。是否跑整轮 / e2e / accept-install 仍由用户决定（push 前先问）。

## 2. 打包内容对账（发布前最后一关）

```powershell
npm pack --dry-run --json | ConvertFrom-Json | ForEach-Object {
  "files=" + $_.entryCount + "  packed=" + [math]::Round($_.size/1KB,1) + "KB  unpacked=" + [math]::Round($_.unpackedSize/1MB,2) + "MB"
}
```

**读数以 `npm run verify:package` 的输出为准**：它会打印一行
`PACKAGE SIZE entries=… packed=…B (…KB) unpacked=…B (…MB)`，并断言包内必需文件与 MCP 握手。
本文件不再抄数字——各版本的打包读数与历次逐文件对比都在 [release-records.md](release-records.md)。

> **更硬的一步：与 npm 上那一版逐文件对比**，它不受"手抄数字"影响：
>
> ```powershell
> $tmp = "$env:TEMP\_packdiff"; Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue; New-Item -ItemType Directory -Force $tmp | Out-Null
> Push-Location $tmp; npm pack dsh-plugin-wps-office-next@<上一版> --silent; tar -xzf *.tgz; Pop-Location
> # 把 npm 上一版的文件清单与本次 pack 的清单 diff：应当只剩"本次新增的文件"，且**没有移除**
> ```
>
> 历次对比的读数与结论见 [release-records.md](release-records.md) 的「打包逐文件对比（历史）」一节；
> 本文件不再维护这行历史数字。

必须出现、且一个都不能少：

| 路径 | 为什么 |
| --- | --- |
| `plugin.js` | DSH 入口，负责把包内绝对路径写进环境变量 |
| `cordis.patch.yml` | 接线：`wps-office-next-plugin` + `mcp-wps-office-next` 两个 id |
| `mcp/dist/index.js` | MCP server 入口（预构建，安装即用） |
| `mcp/package.json` | **`mcp/` 的模块边界声明**。`mcp/dist` 是 CommonJS 产物，少了它就会继承根 `package.json` 的 `"type": "module"`，server 一启动就抛 `exports is not defined in ES module scope` —— 0.6.0 就是这么坏的 |
| `mcp/scripts/wps-com.ps1` | 桥的真源（排错时对照 action 契约） |
| `host/wps-com-host.ps1`、`host/wps-actions.ps1` | 常驻 COM 宿主与生成物；**必须带 UTF-8 BOM** |
| `skills/*/SKILL.md`（4 份）、`reference.md`（4 份） | 模型面向的技能文档 |
| `scripts/doctor.mjs`、`scripts/verify.mjs` | 用户侧自检与门禁 |

必须**没有**：

| 路径 | 为什么不能有 |
| --- | --- |
| `mcp/node_modules/**` | 开发依赖（jest / ts-node / typescript 等 329 个顶层目录）。0.5.4 时曾混进去：10,280 文件 / 76.64 MB |
| `mcp/src/**`、`test/**`、`docs/**`、`baseline/**`、`spec/**` | 开发资料，不进包（`spec/` 只是生成物，运行时不读） |

顺带核对两件事（在**解开的包**里看，不是看源码）：

```powershell
# 1) BOM 仍在（缺 BOM 会让 PS 5.1 把中文读成乱码、宿主直接解析失败）
foreach ($f in 'host\wps-com-host.ps1','host\wps-actions.ps1') {
  $b = [System.IO.File]::ReadAllBytes("$f")[0..2]
  "$f BOM=" + (($b[0] -eq 0xEF) -and ($b[1] -eq 0xBB) -and ($b[2] -eq 0xBF))
}
# 2) 桥仍是纯 CRLF 无 BOM
$b = [System.IO.File]::ReadAllBytes('mcp\scripts\wps-com.ps1')
"bridge first3=" + ($b[0..2] -join ',')
```

## 3. 真·收包验证（**v0.6.1 起改为强制跑脚本**）

### 3.1 一条命令：`npm run verify:package`（**发布前必跑**）

它自己完成 `npm pack` → 装进临时目录 → **真的把 MCP server 拉起来做一次 JSON-RPC 握手** → 断言 `tools/list`
广告的工具数与 `spec/advertised.json` 一致（数值以生成物为准，现值见 [current-numbers.md](current-numbers.md)；断言从生成物读、不写死）、`wps_status` 在列。**不需要 WPS**，全程只碰临时目录。**11 个断言**全绿会打印
`PACKAGE RUNTIME OK`（2026-10-03 实测：12.4 秒、11/11）。

> **CI 也会跑它**：`npm run gates:ci` 的步骤里包含 `verify:package`（2026-10-03 起，D6-B）——
> 所以这一关不再依赖「人记得跑」。本地仍建议在**改动 `package.json` 的 `files` 时**手动跑一次。
>
> **务必照上面这条命令（经 `npm run`）跑**，别改成 `node scripts\verify-package.mjs`（标题旧版写的就是直接调用，已改）：两者的环境不同，
> 这个脚本曾在「直接调用全绿、经 `npm run` 必挂」的差异下藏了一个真缺陷（FIXES 85 —— 现已修，但仍按 CI 的命令验）。

> **为什么加这一关（FIXES 84）**：0.6.0 发布时只核对了「文件在不在」，而漏发的 `mcp/package.json` 是个
> **运行期**缺件 —— 文件清单检查永远抓不到它，唯一能抓住的办法就是把 server 真的启动一次。

### 3.2 发布后 / 排错：`node scripts\probe-installed.mjs [插件根目录]`

对**任意一个已安装的副本**（默认取 `desktop` profile 里那份）做同样的握手，并**真的调一次 `wps_status`**
（需要 WPS）。它的价值是当场分辨「包坏了」还是「环境没起 WPS」：坏包会在
`HANDSHAKE FAILED: timeout waiting for initialize` 后面直接跟出 Node 的堆栈。

### 3.3 手工对照（可选）

把 tarball 装进一个**临时目录**（不要碰任何 profile），确认装出来的副本能自检：

```powershell
$tmp = 'D:\dsh\_pubcheck'; New-Item -ItemType Directory -Force -Path $tmp | Out-Null
Set-Location "D:\dsh\a"; npm pack --pack-destination $tmp
Set-Location $tmp
Set-Content package.json '{"name":"pubcheck","version":"1.0.0","private":true}' -Encoding utf8
npm install --no-audit --no-fund --ignore-scripts ./dsh-plugin-wps-office-next-0.7.0.tgz
node node_modules\dsh-plugin-wps-office-next\scripts\doctor.mjs     # 末尾必须是 DOCTOR OK
```

## 4. 发布

```powershell
Set-Location "D:\dsh\a"
npm publish --dry-run            # 再确认一次清单与体积；publishConfig 会把 registry 指到 npmjs
npm publish                      # 2FA 用户加 --otp <6 位码>；首次发布必要时加 --access public
```

> 仓库里**不放任何凭证**（D4-B）。`publishConfig.registry` 只记录目标源，不含认证信息。

## 5. 发布后验收（**v0.8.0 已按此执行，全过**；v0.6.0 起每版都走一遍）

```powershell
# 1) registry 上确实是发出去的那一份（integrity/shasum 要与第 4 步 dry-run 打印的一致）
npm view dsh-plugin-wps-office-next version dist-tags dist.integrity dist.fileCount --registry https://registry.npmjs.org --prefer-online

# 2) 全新隔离 profile 从 registry 真装一遍（不要用本机已有 profile 验）
#    **必须写全版本号**：pnpm 的 minimumReleaseAge（供应链保护）会拒绝"刚发布"的版本，不写版本号时
#    它会静默装成**上一版**并写成 ^上一版（2026-10-11 发 0.8.0 时实测解析出 ^0.7.0）。
dsh plugin --profile <临时名> add dsh-plugin-wps-office-next@<本次版本>
dsh --profile <临时名> --dump-config | Select-String wps
# 装出来的副本里再跑一次自检：
Push-Location "$env:USERPROFILE\.dsh\profiles\<临时名>\node_modules\dsh-plugin-wps-office-next"
node scripts\doctor.mjs
Pop-Location
# 拆干净（必须带包名，不带会报 ERR_PNPM_MUST_REMOVE_SOMETHING）
dsh plugin --profile <临时名> remove dsh-plugin-wps-office-next
Remove-Item -Recurse -Force "$env:USERPROFILE\.dsh\profiles\<临时名>"
```

> pnpm 开了 `minimumReleaseAge`（供应链保护：拒绝选取"发布太新"的版本）。显式写版本号安装时，它会打印
> `Added 1 entry to minimumReleaseAgeExclude in pnpm-workspace.yaml` 并自动写一行到 `pnpm-workspace.yaml`，
> 那是**正常行为、不是错误**（`~/.dsh/profiles/desktop/pnpm-workspace.yaml` 里每个历史版本都有一条）。
> 反过来，**不写版本号**的 `add` 在刚发完版时会解析到**上一版** —— registry 与 `dist-tags.latest` 都是对的，
> 纯粹是客户端选取策略。所以本步一律写全版本号；`pnpm store prune` 之类的缓存清理无效（2026-10-11 实测；
> 该现象此前被误诊为"pnpm 缓存了旧 packument"）。

然后才是真实用户路径。

```powershell
npm view dsh-plugin-wps-office-next version dist.tarball --registry https://registry.npmjs.org
```

在**一个全新的一次性 profile** 上按用户路径装一遍（这是验收分成败的唯一标准）：

```powershell
node scripts\accept-install.mjs --profile wpsnpm
```

**从 registry 真装一遍（发布后必做）**：

```powershell
dsh plugin --profile wpsnpm2 add dsh-plugin-wps-office-next@X.Y.Z   # 写全版本号，见下面的缓存陷阱
# 确认装出的版本与文件数
(Get-Content "$env:USERPROFILE\.dsh\profiles\wpsnpm2\node_modules\dsh-plugin-wps-office-next\package.json" | ConvertFrom-Json).version
```

> ⚠️ **（2026-10-11 更正）**：刚发布完就 `add <包名>`（不写版本）会**装到上一版**，原因是这套 DSH/pnpm 的
> `minimumReleaseAge`（供应链保护）在拒绝刚发布的版本 —— **不是**"pnpm 缓存了旧 packument"，`pnpm store prune` 之类清理无效（见本节开头 2026-10-11 实测）。应对：装的时候写全版本号。

然后才是真实用户路径（会动到你自己在用的 profile，**先问过用户再执行**）：

```powershell
dsh plugin --profile desktop add dsh-plugin-wps-office-next@X.Y.Z
dsh plugin --profile desktop list                             # 应列出 dsh-plugin-wps-office-next@X.Y.Z
```

> ⚠️ **不要对 `desktop` 用 `--dump-config`**：DSH 0.3.0 起该 profile 由 Electron 独占，`dsh --profile desktop --dump-config` 会报 `profile "desktop" is managed exclusively by the Electron application`（exit 1）。`--dump-config` 只用于 `wpse2e` 这类自定义 profile，且它只证明 patch 组合（`!!js` 不求值），不等于插件加载成功。真实判据是 `dsh plugin ... list` + 重启后 `wps_status`。

**必须重启 DSH**（插件只在启动时加载），重启后新建会话调用 `wps_status`，确认 `connected: true`、
`advertisedTools` / `registeredTools` 与**本次发布版本的 README 徽章**及 `docs/current-numbers.md` 一致。
⚠️ `docs/current-numbers.md` 描述的是**当前工作区（开发版）**的数字；npm 在架版本的读数以其 README 徽章 / CHANGELOG / 发布记录为准。在发布新版本并同步 README 与 current-numbers 之前，不要拿开发版数字去验收在架版本（工具数现在一律以 [current-numbers.md](current-numbers.md) 为准，本检查单不再手写）。

## 6. GitHub 侧（与 npm 同步）

> **顺序很重要**（2026-10-04 发 0.6.2 时按此执行）：先把 README 里那几处 GitHub 回退 tag 改成**本次要打的 tag**，
> 再提交、再打 tag、再推送。
> 0.6.1 就是漏了这一步：README 一直写着 `#v0.6.0`，而 `v0.6.0` **从未打过 tag**（它的 npm 版本还是坏的、已撤销）——
> 照着 README 回退的用户只会拿到 `ERR_PNPM_GIT_RESOLVE_FAILED`。

```powershell
# 1) 先把 README 的回退 tag 改成 vX.Y.Z（位置以 Select-String 结果为准，行号会漂）
Select-String -Path README.md -Pattern '#v|refs/tags/v'
# 2) 同步版本号：package.json、package-lock.json（version + packages[""].version）、mcp/package.json、
#    mcp/package-lock.json（version + packages[""].version）——共 4 个文件 / 6 个字段必须是本次版本
# 3) 写 CHANGELOG 段（标题格式与既有一致：## X.Y.Z（一句话））
# 4) 提交 → 打 tag → 推送 → 建 release
git add package.json package-lock.json mcp/package.json mcp/package-lock.json CHANGELOG.md README.md docs/HANDOFF.md docs/release-checklist.md docs/current-numbers.md
git commit -m "release: vX.Y.Z（一句话）"
git tag vX.Y.Z
git push origin main
git push origin vX.Y.Z
gh release create vX.Y.Z --title "vX.Y.Z" --notes "$(Select-String -Path CHANGELOG.md -Pattern '^## X\.Y\.Z' -Context 0,30 | Out-String)"
```

**打 tag 之后必须回验**：`git ls-remote --tags origin` 里能看到新 tag，且 `README.md` 里出现的每个 tag 都在这个列表里
（0.6.1 的教训：README 指向了一个不存在的 tag，谁都没发现，因为没人把这句话当断言）。

## 7. 出问题怎么办

| 情况 | 处理 |
| --- | --- |
| `E402` / `E404` / `You do not have permission` | token 没配、没勾 Bypass 2FA、或包名被别人占了。先 `npm whoami --registry https://registry.npmjs.org` |
| `ENEEDAUTH` | 本机没有凭证 —— 见 §0 |
| 发错版本号（比如发了 0.6.1） | `npm publish` **不能覆盖同版本**；改号重发，或 `npm deprecate` 旧号 |
| 内容错了（多带文件 / 少带文件） | npm 允许 **72 小时内** `npm unpublish <pkg>@<version>`（且无人依赖）；超时或已被依赖就只能发新版本 —— 所以 §1–§3 必须先过 |
| 想撤回整个包 | `npm unpublish <pkg> --force`，但**别轻易用**：同版本号会被永久保留、无法再用 |

## 8. 每次发版的固定顺序

1. 改版本号（`package.json` + `mcp/package.json` + 两个 lockfile 的 version 与 packages[""]，共 6 个字段），写 CHANGELOG（把 `Unreleased` 落成 `## X.Y.Z`）与 README pin
2. §1 静态门禁全绿（**必跑**）；真机整轮**按需** —— 发版前先问用户，用户说跑才跑（R13；未跑时在发布记录里写明）。改动涉及 DSH 兼容/桥/默认值时，建议同时选 `accept-install` + `e2e`（在**当前** `dsh --version` 上）
3. §2 打包对账 → §3 收包验证（此时工作树冻结，不再改文件）
4. 提交（逐路径 `git add`，查 `git status --short` 确认无未预期的 `??`/已暂存改动）→ `git tag vX.Y.Z` → 按 [AGENTS.md](../AGENTS.md) §2 取得用户对 push 的明确同意后 `git push origin main` 与 `git push origin vX.Y.Z`
5. `npm publish`（需用户明确授权；从与 tag `vX.Y.Z` 对应的提交发布，避免工作树与在架 tarball 不一致；发布前确认 registry 上尚无该版本）
6. §5 全新 profile 安装验收 → 真实 profile 安装 → 重启验证；通过后 `gh release create vX.Y.Z`（需用户同意），最后回验 registry 与 `git ls-remote --tags origin`

> 历史备注：0.9.0 及之前按"先 `npm publish` 再 commit/tag/push"执行；这会让 registry 上先出现一个尚无对应 commit/tag 的版本。若因外部原因仍要走旧顺序，必须确保发布后不再修改包内文件，并尽快补齐 commit/tag/Release。

---

## 9. 发布记录

历史发布记录（每次的实测读数、registry 核对与事故处置）见 [release-records.md](release-records.md)。
新记录追加在那边的最上面；本文件只保留现行流程。
