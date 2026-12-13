# 仓鼠计划 · Android 预览版

每月记录持仓，按自己的配置目标生成加仓清单，再记录实际执行情况。记账、计算、图表和本地备份都可以离线使用。无需注册仓鼠计划账号，可跳过 AI 和云备份。

**先用模拟数据试一遍。** 本分支是调试版，包名为 `com.hamsterplan.app`。不同构建的调试签名可能不同。覆盖安装前请先导出 JSON，遇到签名冲突请保留旧应用，先核对备份。卸载或清除存储会移除本机记录。详见 [Android 签名说明](https://developer.android.com/studio/publish/app-signing)。

## 下载和一键打包

[下载已校验的预览版 APK](https://github.com/liangxxiaoyang-commits/cangshu-plan-app/actions/runs/49092540128/artifacts/16666799247) · [查看构建记录](https://github.com/liangxxiaoyang-commits/cangshu-plan-app/actions/runs/49092540128)

此包对应 `b92f290`，SHA-256 为 `6650fa833341faa1b325456aca031962c3b5af44339cd53c5dd834e059d961b9`。GitHub 产物有保存期限，过期后请重新打包并核对新构建的摘要。

1. 登录 GitHub，打开[本分支的构建记录](https://github.com/liangxxiaoyang-commits/cangshu-plan-app/actions/workflows/build-apk.yml?query=branch%3Acodex%2Fandroid-preview)。确认分支为 **codex/android-preview**。这版的 `package.json` 和 `android/` 都在仓库根目录。
2. 选择最近一次绿色成功的运行，在页面下方 **Artifacts** 下载 **hamster-plan-debug.apk**。如果收到 ZIP，先解压，再把 APK 传到手机。[下载说明](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)
3. 在手机文件管理器中打开 APK，按系统提示安装。只安装来源可信的包。在下载目录的 PowerShell 中执行 `Get-FileHash .\hamster-plan-debug.apk -Algorithm SHA256`，可与该次构建摘要的 SHA-256 比对。

**需要重新打包时**，进入仓库的 **Actions**，选择与 `build-apk.yml` 对应的工作流，点击 **Run workflow**，选择 **codex/android-preview**，再点 **Run workflow**。手动运行需要写权限。使用自己的仓库时，保留隐藏目录 `.github/`，将本分支内容推到自己的 `main` 也会触发构建。[手动运行说明](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/manually-running-a-workflow)

云端会运行测试和金融覆盖率检查，构建前端、同步 Capacitor，打包并校验 APK 签名、文件完整性和首页资源。无需安装 Android Studio，也无需向 GitHub 提供个人 API 密钥或网盘密码。

## 第一次使用

1. **设置 → 基础参数**　核对每月投入、生活费、应急金月数和发薪日。进入「配置方案」检查四类资产目标占比，合计应为 100%。
2. **记一笔**　录入当前持仓市值。外币先核对汇率，断网时可手填。下个月可点「复制上月」再更新金额。
3. **保存快照并生成清单**　例如手中已有 1,000 元，准备再投入 200 元，持仓填 1,000，计划新增填 200。净流入记录已经发生的转入减转出，用于复盘。同月再次保存会更新本月快照。
4. **总览**　核对清单并记录实际执行。应用不会自动交易。「复盘」查看历史和导出 CSV，「工具」可刷新公开行情、试算下跌影响和分批投入。

顶部眼睛可隐藏金额，锁形按钮可设置本机 PIN。防窥和 PIN 无法给导出的文件加密。浏览器和手机的记录各自独立，换设备请用 JSON 迁移。

## 可选功能

### AI 截图记账和配置复盘

选择一家服务商，登录对应平台创建专用 API Key，再打开 **设置 → AI 服务**。

| 服务商 | 获取密钥 | 应用设置 |
| --- | --- | --- |
| 硅基流动 | 按[快速入门](https://docs.siliconflow.cn/docs/userguide/quickstart)进入 API Keys，创建并复制密钥 | 选择硅基流动，按账号可用模型核对识图和复盘模型名 |
| 阿里云百炼 | 在[密钥管理](https://help.aliyun.com/zh/model-studio/get-api-key)中选择地域和业务空间，创建后及时复制密钥 | 预设使用北京地域地址，其他地域请按控制台修改服务地址 |
| DeepSeek | 从[官方接入指南](https://api-docs.deepseek.com/zh-cn/)进入 API key 页面创建密钥 | 当前预设仅用于文本复盘，按控制台填写可用模型名 |

粘贴密钥，在「服务地址与模型」核对名称，点「测试连通性」后点「保存 AI 设置」。测试只发送一句测试消息，成功后仍需实际验证模型是否支持图片。也可选择 OpenRouter 或自定义 HTTPS 兼容地址。更换地址后需重新填密钥。调用可能收费，模型下线或无权限时请更换为平台当前提供的模型 ID。

- **截图导入**会将所选图片发送到指定服务，请先裁掉姓名和账号。逐项核对识别结果后再保存。
- **AI → 发送摘要并生成复盘**会发送分类金额、配置偏离、清单、近期收益及监控摘要。支出备注默认不发送。报告含反方观点和失效条件，仅供复盘，不能修改持仓或配置。

请勿将密钥、截图、备份或账号信息提交到仓库。公开行情和汇率刷新会访问外部数据源。

### 本地备份和坚果云

**先做本地备份**。进入 **设置 → 备份与恢复 → 导出备份文件**，把 JSON 保存到应用外。文件未加密，包含持仓、备注和复盘等隐私数据，不含 AI 密钥、WebDAV 密码或 PIN 哈希。CSV 无法完整恢复。

1. 登录坚果云网页，按[第三方授权指南](https://help.jianguoyun.com/?p=2064)进入「账户信息 → 安全选项 → 第三方应用管理」，为仓鼠计划生成单独的应用密码。
2. 展开「坚果云备份」，目录填 `https://dav.jianguoyun.com/dav/hamster-plan/`，账号填坚果云显示的 WebDAV 账号，密码填刚生成的应用密码。不要填登录密码。点「保存连接设置」。
3. 点「上传并覆盖云端备份」才会上传。每个目录只写一个 `hamster-plan-latest.json`，再次上传会覆盖。若自动建目录失败，先在坚果云根目录创建 `hamster-plan` 文件夹。测试时请使用独立空目录。
4. 选择「从云端恢复」或「从文件恢复」，先看预览。点击「确认覆盖并恢复」会替换本机记录，请先备份。换设备后需重新配置密钥和通知权限。

### 发薪日与保险续保

在 **设置 → 提醒续保** 中添加保单，点「开启本机通知」后允许通知。计划时间为本地上午 9 点，发薪日遇短月取月末，保险提前 15 个自然日提醒。应用每次启动会补排未来 24 个月。省电设置可能影响送达。

也可点「导出日历提醒」，用手机日历打开 `.ics`，确认导入并检查提醒开关。文件包含保险名称，不含保费和备注。日历可能同步到所选日历账号。修改日期后先处理旧日程，避免重复提醒。

## 真机验收清单

使用空白测试设备或已备份的测试环境。记录手机型号、Android 版本、构建编号和失败步骤。公开反馈中请勿贴真实资产截图。

- [ ] 安装后断网启动，按示例保存持仓，核对总额 1,000 元和计划新增 200 元。打卡后重启，记录仍在。
- [ ] 开启防窥与 PIN，切到后台再返回，确认锁屏并可正常解锁。
- [ ] 导出模拟数据 JSON，选择文件后先取消，再在测试环境恢复，核对记录。检查 CSV 分享。
- [ ] 允许和拒绝通知各试一次，检查重启后送达。导入日历，检查短月、续保提前量和重复导入。
- [ ] 按需联网测试汇率、行情、脱敏截图、AI 复盘及独立测试目录的坚果云上传与恢复。

## 本地开发

使用 Node.js 22.12 以上的 22.x 版本，在仓库根目录依次运行以下命令。

```sh
npm ci
npm run typecheck
npm run test
npm run test:finance
npm run build
npm run dev
```

本地出包需要 JDK 21 和 Android SDK 35。构建前端后执行 `npx cap sync android`，进入 `android`，Windows 运行 `.\gradlew.bat :app:assembleDebug`，Linux 运行 `bash gradlew :app:assembleDebug`。输出为 `android/app/build/outputs/apk/debug/app-debug.apk`。
