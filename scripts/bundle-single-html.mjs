#!/usr/bin/env node
/**
 * 零依赖单文件离线 HTML 打包脚本
 * 将 src/ 下的 CSS 与 ES Module JS 按拓扑依赖顺序内联打包为单个独立可双击打开的 HTML 文件。
 * 兼容 file:// 协议（不依赖 ES Module CORS）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');

const cssFiles = [
  'styles/themes.css',
  'styles/main.css'
];

// 按严格依赖顺序合并所有 JS 模块并剥离 import/export 关键字，包裹进 IIFE 实现 file:// 零报错运行
const jsFilesInOrder = [
  'data/device-catalog.js',
  'data/presets.js',
  'engine/validator.js',
  'engine/layout-engine.js',
  'render/svg-icons.js',
  'render/svg-renderer.js',
  'render/viewport.js',
  'export/export-image.js',
  'export/export-drawio.js',
  'export/export-bom.js',
  'main.js'
];

function stripModuleSyntax(code) {
  return code
    // 移除多行或单行 import 语句
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    // 移除 export 关键字（保留声明）
    .replace(/^\s*export\s+(?=(const|let|var|function|class|async\s+function)\b)/gm, '');
}

function build() {
  const htmlTemplate = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');

  const bundledCss = cssFiles
    .map((rel) => `/* === ${rel} === */\n${fs.readFileSync(path.join(srcDir, rel), 'utf8')}`)
    .join('\n\n');

  const bundledJs = jsFilesInOrder
    .map((rel) => `// === ${rel} ===\n${stripModuleSyntax(fs.readFileSync(path.join(srcDir, rel), 'utf8'))}`)
    .join('\n\n');

  const finalJs = `(function () {\n'use strict';\n\n${bundledJs}\n})();`;

  let outHtml = htmlTemplate
    .replace(/\s*<link rel="stylesheet" href="\.\/styles\/themes\.css"\s*\/>/, '')
    .replace(/\s*<link rel="stylesheet" href="\.\/styles\/main\.css"\s*\/>/, `\n  <style>\n${bundledCss}\n  </style>`)
    .replace(/\s*<script type="module" src="\.\/main\.js"><\/script>/, `\n  <script>\n${finalJs}\n  </script>`);

  fs.mkdirSync(distDir, { recursive: true });
  const outPath = path.join(distDir, 'aidc-topology-tool.html');
  fs.writeFileSync(outPath, outHtml, 'utf8');

  const sizeKb = (Buffer.byteLength(outHtml, 'utf8') / 1024).toFixed(1);
  console.log(`✅ 单文件离线工具已成功生成：${outPath} (${sizeKb} KB)`);
}

build();
