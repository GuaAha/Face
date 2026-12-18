# Face

为 Codex 设计的人像锚点图技能。提供几张样貌参考，描述希望保留的五官比例、发型和皮肤细节，Face 会设计一张原创面孔。头部姿态与表情可以单独调整，棚拍光影、焦段和取景保持一致。

[下载 v1.0.0 安装包](https://github.com/GuaAha/Face/releases/download/v1.0.0/Face-v1.0.0.zip) · [技能说明](skills/face/SKILL.md) · [本地导出说明](skills/face/scripts/runtime.md)

## 安装

在 Codex 中发送下面这句话，安装固定版本。

```text
请用 $skill-installer 从 https://github.com/GuaAha/Face/tree/v1.0.0/skills/face 安装 face。
```

也可解压安装包，将整个 `face` 文件夹放入 `~/.codex/skills/`。检查 `~/.codex/skills/face/SKILL.md` 是否存在，然后重启 Codex。

## 第一次使用

上传 4–5 张样貌参考图，先试一次只分析的请求。

```text
$face 结合这些样貌参考，设计一位 25 岁男性，复古侧分油头。
用情绪 02，保留眉峰自然的高低差。先给我人物设定和提示词，暂时不生图。
```

确认设定后，连接并授权 TapNow MCP，再让 Codex 生成一张锚点图。默认使用 Nano Banana 3，单次生成 1 张，选择 4K、竖版 4:5。生成会使用 TapNow 积分。仅分析和编写提示词时无需调用 TapNow。

## 三种模式

| 模式 | 适用场景 | 传给 TapNow 的图片，按顺序排列 |
| --- | --- | --- |
| 原创 `original` | 默认。Codex 将参考特征写成人物设定 | 仅内置棚拍光影图 |
| 融合 `blend` | 明确指定将样貌原图交给生图模型 | 指定的样貌图、棚拍光影图 |
| 修订 `edit` | 保持已认可的人物，按要求局部修改 | 原锚点图、可选的修改参考、棚拍光影图 |

使用有权上传的照片，并留意 TapNow 项目的成员权限。三个模式都只在末位附加一次 [studio-lighting.jpg](skills/face/references/studio-lighting.jpg)，用于参考光位和明暗。包内的旧样片 `lighting.png` 不会随请求发送。

## 情绪与构图

| 编号 | 情绪 | 主要动作 |
| --- | --- | --- |
| 01 | 少年轻挑 | 下巴微收，迎视镜头，双唇放松 |
| 02 | 松弛自信 | 脸稍转开，微抬下巴，视线回到镜头 |
| 03 | 痞帅玩味 | 头轻侧倾，单侧嘴角先提起 |
| 04 | 阳光浅笑 | 嘴角轻提，双唇自然闭合 |
| 05 | 开朗快乐 | 肩略转，笑意到眼周，微露上齿 |
| 06 | 从容坚定 | 下巴自然微抬，目光稳定 |

每张选一个方向，也可以直接描述头肩、眼神和嘴角动作。默认采用平视的 85 mm 人像透视、浅色背景和柔和棚拍光。最终 PNG 目标为 **3634 × 4544 px**，从最高连续发梢到画面顶部预留约 10%（454 px）。

## 本地检查与导出

以下命令适用于 PowerShell，测试环境为 Node.js 24。在已安装的技能目录中运行第一条检查命令即可查看请求配置，全程不上传图片。

```powershell
Set-Location "$HOME/.codex/skills/face"
node scripts/inputs.cjs --emotion 02
```

导出脚本从用户缓存目录加载依赖。安装包不含依赖和模型权重。

```powershell
npm install --prefix "$HOME/.cache/face-sr" --save-exact sharp@0.35.6 onnxruntime-node@1.31.1
```

当等比取景需要放大超过 8% 时，请把 [super-resolution-10.onnx](https://media.githubusercontent.com/media/onnx/models/main/validated/vision/super_resolution/sub_pixel_cnn_2016/model/super-resolution-10.onnx) 下载到 `~/.cache/face-sr/`。脚本会在运行前校验权重的 SHA-256。详见 [ONNX Model Zoo](https://github.com/onnx/models/tree/main/validated/vision/super_resolution/sub_pixel_cnn_2016)。

用实际生成文件的路径替换下方示例。第一条命令只读检查，第二条命令导出到新文件，已有文件不会被覆盖。

```powershell
node scripts/finish.cjs "$HOME/Downloads/generated.png"
node scripts/finish.cjs "$HOME/Downloads/generated.png" "$HOME/Downloads/face-final.png"
```

自动检测依赖浅色、均匀的背景。导出后请目视核对最高发梢、顶部留白和背景接缝，必要时按[本地导出说明](skills/face/scripts/runtime.md)手动指定发顶位置。
