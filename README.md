# Evezzz Portfolio

一个纯静态、响应式的个人技术主页，无需安装依赖。

在线访问：<https://evezzz123.github.io/-/>

交互实验：<https://evezzz123.github.io/-/lab/aether/index.html>

## 本地预览

直接双击 `index.html`，或在当前目录启动本地服务器：

```powershell
python -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 修改内容

- 个人介绍、项目名称和文案：编辑 `index.html`
- 邮箱：搜索 `evejxzuo@outlook.com` 并替换
- 颜色、字体和布局：编辑 `styles.css`
- GitHub 链接：搜索 `github.com/Evezzz123` 并替换

## WebGL 实验

`lab/aether/` 是一个不依赖第三方库的实时粒子宇宙。桌面端有 12 万颗粒子，
支持三种空间形态、环境声音、冲击波和画面保存。

## 发布到 GitHub Pages

本仓库使用 GitHub Pages 的 `main` 分支进行发布。每次推送到 `main` 后，GitHub Pages 都会自动重新构建主页。
