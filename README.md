# 铅字 · Typebar

在 Obsidian 的 Markdown 编辑器里，给长篇写作留一张安静的桌子。

[下载 1.0.0 完整安装包](https://github.com/code-name007/obsidian-typebar/releases/download/1.0.0/typebar-1.0.0.zip)　·　[版本记录](https://github.com/code-name007/obsidian-typebar/releases)　·　[使用手册](docs/manual.md)　·　[English](docs/english.md)

![灯下稿纸，使用虚构短文演示暖光和京巴伴写](docs/images/desk.png)

铅字保留文件树、标签页、分栏和侧栏。点击左侧的 **T** 进入沉浸写作，换一篇稿子，书桌还在。再次点击即可恢复原来的界面。

## 安装

需要 Obsidian 1.8.7 或更高版本。1.0.0 在 Mac 桌面端完成实测。其他平台欢迎反馈。

1. 在 [Releases](https://github.com/code-name007/obsidian-typebar/releases/latest) 的 Assets 区下载 **typebar-1.0.0.zip**，约 125 MiB，含离线字库。GitHub 自动生成的 Source code 压缩包供开发使用。
2. 解压，把整个 `typebar` 文件夹放进目标库的 `.obsidian/plugins/`。检查 `typebar/manifest.json`、`typebar/main.js`、`typebar/styles.css` 和 `typebar/fonts/` 在同一级。Mac 的 Finder 可按 ⌘ ⇧ . 显示隐藏目录。
3. 重新加载 Obsidian，在「设置 → 第三方插件」启用「铅字」。首次使用可先在测试库试写。

升级前先停用插件，把旧目录备份到插件目录以外，再放入完整新版。保留相同的插件 ID 和本机设置。仅支持手动安装，暂未上架社区目录。

## 从第一行开始

| 想做什么 | 从哪里开始 |
| --- | --- |
| 选一张纸 | **Aa → 风格** 中有 17 套风格。「油印风格」里可以直接比较六张样纸。 |
| 调整字体与留白 | **Aa → 排版** 可分开选中西文字体。三行试字同时展示行距与段距。按一次回车、空一行分段，都能调整。 |
| 调光 | 页脚的 **调灯** 可以改变方向、亮度、灯色、角度、扩散和照射范围。换墨色时纸面保持不变。 |
| 保存自己的搭配 | **Aa → 风格 → 保存当前风格**。下次从「我的风格」恢复，同名更新前会核对版本。 |
| 留个念头 | 点击便笺图标。每篇稿件有自己的本地便笺，按 ⌘ ↵ 或 Ctrl + Enter 完成。 |
| 安静校读 | 点击 **校读**，暂停纸墨特效、跟随和声音，再点「继续写」返回。 |
| 陪伴与声音 | **Aa → 书写** 可以选京巴、巴哥、墨猫或小霸王龙。页脚可选窗雨、壁炉、列车、钟摆和打字声，默认静音。 |

![同一句话在六种油印风格中的试排](docs/images/papers.png)

喜欢旧期刊的墨迹，可以从「旧刊初印」开始。长时间写作可以试「蓝印信笺」，夜里可选「松间夜读」。图中均为演示文稿。

## 数据与权限

正文由 Obsidian 保存。铅字使用编辑器的排版和显示接口，不向原稿插入空格或分隔符。字库和声音在本机使用，无需账号，不含遥测。

- 偏好、个人风格、便笺和当天进度保存在当前设备的库内本地存储中。便笺按路径关联，未另行加密。重要内容请另外备份。
- 保存冲突时会保留原记录。遇到「暂存」提示，请在重启前复制未保存的内容。只有点击「复制并收起」才会写入剪贴板。
- 已安装 Claudian 时，工具栏可以唤回它的面板。铅字不会把稿件发送给智能体。其他插件的行为由各自的设置决定。
- 打开 GitHub 等外部页面需要主动点击链接。请查看 [Obsidian 第三方插件安全说明](https://help.obsidian.md/plugin-security)。

## 开发与反馈

使用 Node.js 18 或更新版本，在仓库根目录运行 `npm test`。构建和离线测试使用 Node.js 标准库，无需安装依赖。输出位于 `dist/typebar/`。更多信息见 [贡献指南](CONTRIBUTING.md)。

[反馈使用问题](https://github.com/code-name007/obsidian-typebar/issues) 时，请附平台、版本和最小复现步骤，使用虚构文字代替个人稿件。敏感问题请参阅 [安全说明](SECURITY.md)。

## 支持铅字

如果铅字陪你写完了几页，欢迎给这个仓库点一颗 Star，或分享一条能让写作更顺手的建议。

<!-- support:start -->
☕ Buy Me a Coffee · 暂未开放。全部功能免费。
<!-- support:end -->

## 许可

插件代码、原创界面及插画采用 [MIT 许可证](LICENSE)。随附字体和字样遵循[各自的授权条款](FONT-LICENSES.txt)。再分发时请保留字体许可。朝华打字机、迫真打字油印体和油茶馓子体允许随应用嵌入，禁止将字体作为素材单独或打包出售。
