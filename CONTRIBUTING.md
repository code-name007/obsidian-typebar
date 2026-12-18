# 参与开发

## 构建

使用 Node.js 18 或更新版本。项目没有需要另行安装的 npm 依赖。

```sh
git clone https://github.com/code-name007/obsidian-typebar.git
cd obsidian-typebar
npm test
```

- 修改 `src/main.js` 与 `src/styles.css`。样式中的字模与纹理引用在构建时转换为本机数据。
- `src/rooms.json` 是四套窗口配色的共同来源。`src/workspace.js` 和 `src/workspace.css` 负责主题联动与动效，`src/appearance.css` 负责插件内控件。更新交互时请同时测试深浅主题、仅稿纸、跟随外观、减少动效、常驻及卸载清理。
- `assets/fonts/` 保存七个完整的中文离线字库。编辑器按选择加载，菜单可先显示独立的轻量字样。
- `node scripts/build.mjs` 校验静态资源并构建 `dist/typebar/`。脚本不操作真实笔记库。只在测试库中安装构建产物。
- `npm test` 先构建，再验证便笺、偏好、版本冲突、输入法、智能体焦点、窗口迁移、伴写、音频和离线资源。测试在模拟宿主中运行。与真实 Obsidian 的验收需要分开进行。

## 提交修改

附一份简短的复现说明。界面问题请使用虚构笔记并注明主题、窗口宽度及操作系统。请勿提交笔记、真实便笺、账户资料、令牌、整库配置或未经授权的字体。改动字库时同步检查字形覆盖、授权和资源摘要。

维护者测试时，应在独立测试库走一遍开启、换稿、分栏、阅读、校读、输入法选字、调灯、便笺恢复、关闭与重载流程。检查材料使用同一段示例，避免误发真实稿件。

## 维护者发布

保持 manifest、package 和 versions 中的版本一致。发布标签使用与 manifest 相同的版本号。将 `dist/typebar/` 整个目录压缩，解压后顶层应只有 `typebar/`。将 `dist/Typebar-Theme/` 中的三个文件另行打包，解压后的顶层目录名为 `Typebar/`。为两个压缩包附上 SHA-256 校验文件。发布前用空目录解压复验。

赞助默认关闭。仅当维护者的公开主页已经可正常收款，才在本地运行 `node scripts/configure-support.mjs 公开主页完整网址`。该脚本同时更新 README、manifest 与 GitHub 的赞助配置，不接收密钥，不会代为注册、发起付款或自动推送。更新后检查差异并重新构建。
