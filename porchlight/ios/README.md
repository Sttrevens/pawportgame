# Porchlight for iPhone

原生 Swift / WKWebView 容器，沿用现有游戏、照料规则与模拟器。横屏运行，支持 iOS 17 及以上。

场景铺满整块屏幕，保留画面比例；操作区域单独遵循系统安全区。根据实际窗口与安全区尺寸调整界面，不按机型名称写死宽高；支持横屏两侧方向，并跟随首次启动后或旋转时的安全区变化重新布局。

## 使用

- 打开 **Porchlight** 即可游玩。游戏画面、字体和模拟摄像头图片随 App 安装，离开电脑也能使用。
- 连接实体猫窝时，让手机和猫窝加入同一局域网，首次弹窗允许“本地网络”。App 自动尝试已保存的猫窝地址或 `cat-home.local`，并通过 `/api/device` 确认是主板。
- 如果路由器屏蔽 mDNS、访客网络隔离设备，或猫窝固件没有公布 `cat-home.local`，同一个 Wi-Fi 名称本身并不保证能发现。打开 **Cat house** 输入猫窝的局域网 IP；地址会被记住。可用 **Look for it again** 重新自动查找。
- 没找到猫窝的首次启动使用模拟模式。已记住或手动选择的实体猫窝断线后，保留该设备并显示未响应，避免把真实喂养悄悄当作模拟操作。
- **Today** 查看照料提醒、配置餐次和份量、适量喂养并结算奖励；Meowdex 和家园成长沿用现有游戏。提醒目前在 App 内显示，未实现 App 关闭后的本地系统通知。
- 连接实体猫窝后，**Today → Filming test**（或 **Cat house → Filming test**）可反复拍摄出粮：选择 1–30 秒、点击对应粮仓，随时用 **Stop feeder** 停止。默认 1 秒，不受餐次与每日份额限制，不写照料记录、不发奖励；会真实出粮，拍摄时用单独容器接住。
- 摄像头下方 **Videos → Record cameras** 同时录制已连接的摄像头；**Stop & save** 为碗边、窝内分别生成 H.264 MP4。仅保存摄像头画面，不含游戏界面和声音；文件名含日期、时间和机位，窝内画面按预览转正。录制期间可切换游戏视角。
- **Export video** 打开系统分享菜单，可存储到文件或隔空投送。文件也在 **文件 → 我的 iPhone → Pawport → Recordings**；不自动上传。每路视频从该路第一张有效画面开始，网络停顿保留真实时长，不能补回未收到的帧。镜头同步可用相邻 JSON 文件中的 `startedAt` 时间。
- 录制时保持 App 前台；会暂时防止自动锁屏，手动锁屏或切换 App 时结束并保存。强制结束进程或手机断电不保证当前未结束片段可用。此版录像入口仅在 iOS App，桌面网页版未加入录像。
- 喂食中的未确认结果会保存，回到 App 时重新查询；结果仍不明时保留待确认状态。实体猫窝运行中的投喂由固件完成，App 退到后台不代表电机已停止。

照料记录保存在本机 Application Support，游戏与 Meowdex 使用 WKWebView 本地存储。模拟与实体模式分别记账。此版本没有跨手机/电脑同步：手机的限额不覆盖电脑桥接服务、其他手机或固件原控制页的喂养记录。

## 开发与安装

用 Xcode 打开 `Porchlight.xcodeproj`，选择自己的 Development Team 和已连接 iPhone，运行 `Porchlight`。工程每次构建自动复制当前 `public/` 与模拟图片，不必手动保持两套网页源码。

```sh
npm test
npm run ios:sync
xcodebuild -project ios/Porchlight.xcodeproj -scheme Porchlight \
  -configuration Debug -destination 'id=YOUR_IPHONE_UDID' \
  -derivedDataPath /tmp/porchlight-ios-build \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration build
xcrun devicectl device install app --device YOUR_IPHONE_UDID \
  /tmp/porchlight-ios-build/Build/Products/Debug-iphoneos/Porchlight.app
xcrun devicectl device process launch --device YOUR_IPHONE_UDID com.fourdgames.porchlight
```

首次安装后，iOS 可能要求在“设置 → 通用 → VPN 与设备管理”中信任开发者。开发签名到期后需重新构建安装；覆盖安装同一个标识会保留记录，删除 App 会清除本机存档。

## 实现边界

- `App.swift`：本地资源、原子文件存储、原生局域网 HTTP；不依赖 Node 或在线网页。
- `public/src/ios-transport.js`：把同一套设备接口接到 iOS，摄像头用连续抓图；不引入另一套玩法规则。
- `public/src/care-service.js` 和 `simulator.js`：桌面/iOS 共用；Node 外壳仅提供文件读写。
- Debug 构建可使用 Safari Web Inspector，并在启动后写入 `Documents/launch-check.json` 和 `launch-preview.png`，用于真机启动核验。Release 不生成这些核验文件。

验证：43 项 JavaScript 自动检查通过，另有原生 MP4 编码检查（时间间隔、时长、无帧/坏帧处理）。iOS 模拟器连接两路真实摄像头完成录制、保存并打开导出菜单；H.264 文件经 ffprobe 核验。本次未操作真实喂食或灯光。
