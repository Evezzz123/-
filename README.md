# Evezzz Portfolio

一个纯静态、响应式的个人技术主页，无需安装依赖。

## 本地预览

直接双击 `index.html`，或在当前目录启动本地服务器：

```powershell
python -m http.server 8000
```

然后访问 `http://localhost:8000`。

## 在线部署

推送到 `main` 分支后，GitHub Actions 会自动把主页发布到 GitHub Pages。

## 修改内容

- 个人介绍、项目名称和文案：编辑 `index.html`
- 邮箱：搜索 `evejxzuo@outlook.com` 并替换
- 颜色、字体和布局：编辑 `styles.css`
- GitHub 链接：搜索 `github.com/Evezzz123` 并替换

## 发布到 GitHub Pages

1. 将本目录中的文件放到 GitHub 仓库的 `main` 分支根目录。
2. 打开仓库的 **Settings → Pages**。
3. 在 **Build and deployment** 中选择 **Deploy from a branch**。
4. 选择 `main` 分支和 `/ (root)`，保存。
5. 等待 GitHub 生成公开网址。
