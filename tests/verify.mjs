#!/usr/bin/env node
/**
 * 自动化回归测试套件（由 Neon 维护与执行，Carbon 评估准入）
 * 覆盖：
 *  1. 单文件打包产物内联 JS 语法检查
 *  2. 4套预设 × 3种展示粒度 = 12种布局组合的零重叠、零越界与 Spine 对称断言
 *  3. 生成 SVG 的严格 XML 1.0 合法性与全节点 clipPath 覆盖校验
 *  4. 一键智能配平算法零缺口校验
 *  5. Draw.io (.drawio) / BOM CSV / JSON 离线导出校验
 */

import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { PRESET_SCENARIOS, cloneConfig } from '../src/data/presets.js';
import { SWITCH_PRESETS } from '../src/data/device-catalog.js';
import { validateAndSummarize, autoBalanceSwitches } from '../src/engine/validator.js';
import { buildTopologyLayout } from '../src/engine/layout-engine.js';
import { renderTopologySVG } from '../src/render/svg-renderer.js';
import { exportDrawioFile } from '../src/export/export-drawio.js';
import { exportBomCSV, exportConfigJSON } from '../src/export/export-bom.js';

function overlaps(a, b, tol = 1) {
  return a.x < b.x + b.w - tol && a.x + a.w > b.x + tol && a.y < b.y + b.h - tol && a.y + a.h > b.y + tol;
}

// 1. 校验单文件离线 HTML 内联脚本语法
const distHtml = fs.readFileSync('dist/aidc-topology-tool.html', 'utf8');
const scriptMatch = distHtml.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch) throw new Error('dist/aidc-topology-tool.html 缺少内联脚本');
new vm.Script(scriptMatch[1]);
console.log('✅ [1/5] 单文件离线 HTML 内联 JS 语法校验通过');

// 2. 校验高密交换机款型预设存在
const has128x800 = SWITCH_PRESETS.param.some((s) => s.ports === 128 && s.speedGbps === 800);
const has128x400Param = SWITCH_PRESETS.param.some((s) => s.ports === 128 && s.speedGbps === 400);
const has128x400Data = SWITCH_PRESETS.data.some((s) => s.ports === 128 && s.speedGbps === 400);
if (!has128x800 || !has128x400Param || !has128x400Data) {
  throw new Error('缺少 128×800GE / 128×400GE 交换机预设款型');
}
console.log('✅ [2/5] 交换机预设款型库校验通过');

// 3. 12 种预设 × 展示粒度组合：几何防重叠、防越界、Spine 对称与严格 XML 1.0 校验
let checked = 0;
for (const [key, preset] of Object.entries(PRESET_SCENARIOS)) {
  for (const mode of ['expanded', 'representative', 'stacked']) {
    const cfg = cloneConfig(preset.config);
    cfg.projectMeta.displayMode = mode;
    const summary = validateAndSummarize(cfg);
    const layout = buildTopologyLayout(cfg, summary);
    const svg = renderTopologySVG(layout, cfg, summary);

    // 严格 XML 1.0 解析（保证 PNG 光栅化与独立 SVG 打开零报错）
    execFileSync('python3', ['-c', 'import sys, xml.etree.ElementTree as ET; ET.fromstring(sys.stdin.read())'], { input: svg });

    const clipCount = (svg.match(/<clipPath /g) || []).length;
    if (clipCount !== layout.nodes.length) {
      throw new Error(`clipPath 数量不匹配 (${key}/${mode}): ${clipCount} vs ${layout.nodes.length}`);
    }

    const spineNodes = layout.nodes.filter((n) => n.plane === 'param' && n.roleKey === 'spine');
    if (mode === 'representative' && spineNodes.length === 3) {
      throw new Error(`参数面 Spine 出现不对称 3 台排布 (${key})`);
    }

    const zoneByPlane = new Map(layout.zones.map((z) => [z.plane, z]));
    for (let i = 0; i < layout.zones.length; i++) {
      for (let j = i + 1; j < layout.zones.length; j++) {
        if (overlaps(layout.zones[i], layout.zones[j])) {
          throw new Error(`泳道重叠 (${key}/${mode}): ${layout.zones[i].id} vs ${layout.zones[j].id}`);
        }
      }
    }

    const boxes = [
      ...layout.nodes.map((n) => ({ id: n.id, plane: n.plane, x: n.x, y: n.y, w: n.w, h: n.h })),
      ...layout.ellipses.map((e) => ({ id: e.id, plane: e.plane, x: e.x, y: e.y, w: e.w, h: e.h }))
    ];
    for (const b of boxes) {
      const z = zoneByPlane.get(b.plane);
      if (z && (b.x < z.x + 8 || b.x + b.w > z.x + z.w - 8 || b.y < z.y + 34 || b.y + b.h > z.y + z.h - 4)) {
        throw new Error(`节点越界 (${key}/${mode}): ${b.id}`);
      }
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (overlaps(boxes[i], boxes[j])) {
          throw new Error(`节点重叠 (${key}/${mode}): ${boxes[i].id} vs ${boxes[j].id}`);
        }
      }
    }
    checked++;
  }
}
console.log(`✅ [3/5] 全部 ${checked} 种布局组合（XML 1.0 + clipPath + 零重叠 + 零越界 + Spine 对称）校验通过`);

// 4. 一键智能配平校验
for (const [key, preset] of Object.entries(PRESET_SCENARIOS)) {
  const cfg = cloneConfig(preset.config);
  autoBalanceSwitches(cfg);
  const after = validateAndSummarize(cfg);
  const errs = after.alerts.filter((a) => a.level === 'err');
  if (errs.length > 0) {
    throw new Error(`智能配平后仍有端口缺口 (${key}): ${JSON.stringify(errs)}`);
  }
}
console.log('✅ [4/5] 一键智能配平算法零端口缺口校验通过');

// 5. 导出管线校验（Draw.io / BOM CSV / JSON）
const exportedBlobs = [];
globalThis.URL.createObjectURL = (blob) => { exportedBlobs.push(blob); return 'blob:test'; };
globalThis.URL.revokeObjectURL = () => {};
globalThis.document = {
  createElement: () => ({ click() {}, setAttribute() {}, style: {} }),
  body: { appendChild() {}, removeChild() {} }
};

const sampleCfg = cloneConfig(PRESET_SCENARIOS.large_1024gpu.config);
const sampleSummary = validateAndSummarize(sampleCfg);
const sampleLayout = buildTopologyLayout(sampleCfg, sampleSummary);
exportDrawioFile(sampleLayout, sampleCfg);
exportBomCSV(sampleCfg, sampleSummary);
exportConfigJSON(sampleCfg);

for (const b of exportedBlobs) {
  const text = await b.text();
  if (!text || text.length < 100) throw new Error(`导出内容异常: ${b.type}`);
}
console.log('✅ [5/5] Draw.io XML / BOM CSV / JSON 导出校验通过');
console.log('🎉 全部自动化测试通过！');
