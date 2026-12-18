# Typebar · 铅字

A free, local writing desk for Obsidian, with Chinese typewriter fonts, adjustable light, quiet companions, and a reading mode. Your tabs, files, and sidebars stay available. The interface is in Chinese.

[Download Typebar 2.0.0](https://github.com/code-name007/obsidian-typebar/releases/download/2.0.0/typebar-2.0.0.zip) · [中文](../README.md)

![Typebar with a sample manuscript](images/desk.png)

## Install

Use Obsidian 1.8.7 or later. Version 2.0.0 has been tested on macOS. Download **typebar-2.0.0.zip** from the release assets. The archive includes the offline fonts. Extract the entire `typebar` folder into `.obsidian/plugins/` inside the vault. Reload Obsidian and enable 铅字 in Community plugins. To upgrade, disable the plugin first and keep your previous folder outside the plugins directory.

Click **T** to enter or leave the desk. Open **Aa → 风格** to choose among 17 presets, **Aa → 排版** for fonts and paragraph spacing, and **调灯** for lighting. Select **校读** to proofread. All writing features work offline.

## Workspace appearance

Use **Aa → 界面** or search the command palette for **全局主题与液态玻璃**. With **全局主题**, the file tree, tabs, search, settings and sidebars follow the desk. Choose one of four palettes. **跟随外观** takes its colors from the current Obsidian theme. **仅稿纸** keeps the host interface unchanged.

Enable **分开搭配** to keep your paper and font when choosing a window palette. Use **保存这套搭配** to name the combination. Restore it in **Aa → 风格 → 我的风格**. **常驻主题** keeps the window colors when you leave writing mode. The plugin leaves your selected Obsidian theme intact.

Glass controls offer off, light, regular and heavy settings. **减少动效** disables motion effects. These effects run in the Obsidian renderer. Third-party surfaces with hard-coded styles or embedded web content may keep their own colors.

[Optional standalone theme](https://github.com/code-name007/obsidian-typebar/releases/download/2.0.0/typebar-theme-2.0.0.zip) · Extract the `Typebar` directory to `.obsidian/themes/` and select it in Appearance. It provides a warm dark palette and a cool light one without running a plugin. The full plugin includes all four palettes and interactive controls.

## Privacy and licensing

Obsidian manages your manuscript. Local preferences, saved styles, and per-file scratch notes reside in vault-specific local storage. Scratch notes are not encrypted or synced by Typebar. Back up important notes. Only an explicit recovery action writes to the clipboard. Typebar includes no analytics. The optional agent button opens an existing Claudian panel without sending manuscript content.

The code and original designs use the [MIT license](../LICENSE). Bundled typefaces have [separate terms](../FONT-LICENSES.txt). Source builds and tests use Node.js 18+ with no third-party dependencies. See [Contributing](../CONTRIBUTING.md).
