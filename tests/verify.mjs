#!/usr/bin/env node
/**
 * 自动化回归测试套件（由 Neon 维护与执行，Carbon 评估准入）
 * 覆盖：
 *  1. 单文件打包产物内联 JS 语法检查
 *  2. 交换机与服务器预设款型库校验（含高密 128 口与 param_storage）
 *  3. 6 套预设 × 3 种展示粒度 = 18 种布局组合的零重叠、零越界、Spine 对称、严格 XML 1.0 与 clipPath 断言
 *  4. 高性能存储入参专项断言：分池模式 (dedicated)、混插模式 (shared)、全量入参零数据面自动收起
 *  5. 一键智能配平算法与 Rail 独立校验断言（全预设 + 64 GPU + 8 入参存储精确推算）
 *  6. Draw.io (.drawio) / BOM CSV / JSON 离线导出完整性与 XML 合法性校验
 */

import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { PRESET_SCENARIOS, cloneConfig } from '../src/data/presets.js';
import { SERVER_TEMPLATES, SWITCH_PRESETS, CATEGORY_META } from '../src/data/device-catalog.js';
import { validateAndSummarize, autoBalanceSwitches } from '../src/engine/validator.js';
import { buildTopologyLayout } from '../src/engine/layout-engine.js';
import { renderTopologySVG } from '../src/render/svg-renderer.js';
import { exportDrawioFile } from '../src/export/export-drawio.js';
import { exportBomCSV, exportConfigJSON } from '../src/export/export-bom.js';

function overlaps(a, b, tol = 1) {
  return a.x < b.x + b.w - tol && a.x + a.w > b.x + tol && a.y < b.y + b.h - tol && a.y + a.h > b.y + tol;
}

function assertXmlValid(xmlStr, label) {
  try {
    execFileSync('python3', ['-c', 'import sys, xml.etree.ElementTree as ET; ET.fromstring(sys.stdin.read())'], { input: xmlStr });
  } catch (err) {
    throw new Error(`XML 1.0 校验失败 (${label}): ${err.message}`);
  }
}

function assertLayoutGeometry(layout, label) {
  const zoneByPlane = new Map(layout.zones.map((z) => [z.plane, z]));
  for (let i = 0; i < layout.zones.length; i++) {
    for (let j = i + 1; j < layout.zones.length; j++) {
      if (overlaps(layout.zones[i], layout.zones[j])) {
        throw new Error(`泳道重叠 (${label}): ${layout.zones[i].id} vs ${layout.zones[j].id}`);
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
      throw new Error(`节点越界 (${label}): ${b.id} (${b.x},${b.y},${b.w},${b.h}) not in ${z.id} (${z.x},${z.y},${z.w},${z.h})`);
    }
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (overlaps(boxes[i], boxes[j])) {
        throw new Error(`节点重叠 (${label}): ${boxes[i].id} vs ${boxes[j].id}`);
      }
    }
  }
}

// =========================================================================
// [1/6] 校验单文件离线 HTML 内联脚本语法
// =========================================================================
const distHtml = fs.readFileSync('dist/aidc-topology-tool.html', 'utf8');
const scriptMatch = distHtml.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch) throw new Error('dist/aidc-topology-tool.html 缺少内联脚本');
new vm.Script(scriptMatch[1]);
console.log('✅ [1/6] 单文件离线 HTML 内联 JS 语法校验通过');

// =========================================================================
// [2/6] 校验设备与交换机预设款型库
// =========================================================================
const has128x800 = SWITCH_PRESETS.param.some((s) => s.ports === 128 && s.speedGbps === 800);
const has128x400Param = SWITCH_PRESETS.param.some((s) => s.ports === 128 && s.speedGbps === 400);
const has128x400Data = SWITCH_PRESETS.data.some((s) => s.ports === 128 && s.speedGbps === 400);
const hasParamStoTpl400 = SERVER_TEMPLATES.some((t) => t.category === 'param_storage' && t.nics.param.speedGbps === 400);
const hasParamStoTpl200 = SERVER_TEMPLATES.some((t) => t.category === 'param_storage' && t.nics.param.speedGbps === 200);
if (!has128x800 || !has128x400Param || !has128x400Data || !hasParamStoTpl400 || !hasParamStoTpl200 || !CATEGORY_META.param_storage) {
  throw new Error('设备或交换机预设款型库不完整（缺少高密交换机或 param_storage 模板）');
}
console.log('✅ [2/6] 设备与交换机预设款型库校验通过');

// =========================================================================
// [3/6] 6 套预设 × 3 种展示粒度 = 18 种组合：XML 1.0 + clipPath + 零重叠 + 零越界 + Spine 对称
// =========================================================================
const presetEntries = Object.entries(PRESET_SCENARIOS);
if (presetEntries.length !== 6) {
  throw new Error(`期望 6 套预设方案，实际为 ${presetEntries.length} 套`);
}

let checked = 0;
for (const [key, preset] of presetEntries) {
  for (const mode of ['expanded', 'representative', 'stacked']) {
    const cfg = cloneConfig(preset.config);
    cfg.projectMeta.displayMode = mode;
    const summary = validateAndSummarize(cfg);
    const layout = buildTopologyLayout(cfg, summary);
    const svg = renderTopologySVG(layout, cfg, summary);

    assertXmlValid(svg, `${key}/${mode}`);

    const clipCount = (svg.match(/<clipPath /g) || []).length;
    if (clipCount !== layout.nodes.length) {
      throw new Error(`clipPath 数量不匹配 (${key}/${mode}): ${clipCount} vs ${layout.nodes.length}`);
    }

    // 轻量视觉不变式：泳道标题浮层必须位于所有连线之后（z 序防穿字）
    const lastLinkIdx = svg.lastIndexOf('class="topo-link"');
    const firstZoneTitleIdx = svg.indexOf('<g class="topo-zone-title">');
    if (lastLinkIdx !== -1 && (firstZoneTitleIdx === -1 || firstZoneTitleIdx < lastLinkIdx)) {
      throw new Error(`泳道标题浮层 z 序异常 (${key}/${mode}): topo-zone-title 未位于 topo-link 之后`);
    }

    // 轻量视觉不变式：图例胶囊间距 ≥ 8px 且右边界不超出画布宽度
    const chips = [...svg.matchAll(/<rect class="topo-legend-chip" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)]
      .map((m) => ({ x: Number(m[1]), w: Number(m[2]) }));
    if (chips.length < 5) {
      throw new Error(`图例胶囊数量异常 (${key}/${mode}): ${chips.length}`);
    }
    for (let ci = 1; ci < chips.length; ci++) {
      const gap = chips[ci].x - (chips[ci - 1].x + chips[ci - 1].w);
      if (gap < 8) {
        throw new Error(`图例胶囊间距过窄 (${key}/${mode}): ${gap}px < 8px`);
      }
    }
    const lastChip = chips[chips.length - 1];
    if (lastChip.x + lastChip.w > layout.width - 12) {
      throw new Error(`图例胶囊右边界越界 (${key}/${mode}): ${lastChip.x + lastChip.w} > ${layout.width - 12}`);
    }
    const stripCount = (svg.match(/class="topo-title-strip"/g) || []).length;
    if (stripCount !== chips.length) {
      throw new Error(`标题栏色条段数与图例项数不一致 (${key}/${mode}): ${stripCount} vs ${chips.length}`);
    }

    const spineNodes = layout.nodes.filter((n) => n.plane === 'param' && n.roleKey === 'spine');
    if (mode === 'representative' && spineNodes.length === 3) {
      throw new Error(`参数面 Spine 出现不对称 3 台排布 (${key})`);
    }

    assertLayoutGeometry(layout, `${key}/${mode}`);
    checked++;
  }
}
console.log(`✅ [3/6] 全部 ${checked} 种布局组合（XML 1.0 + clipPath + 零重叠 + 零越界 + Spine 对称）校验通过`);

// =========================================================================
// [4/6] 高性能存储入参专项断言（分池模式 / 混插模式 / 零数据面自动收起）
// =========================================================================
// 4a. 分池模式（dedicated）：param_sto_1024gpu
{
  const cfg = cloneConfig(PRESET_SCENARIOS.param_sto_1024gpu.config);
  const summary = validateAndSummarize(cfg);
  const layout = buildTopologyLayout(cfg, summary);

  const calcLeaves = layout.nodes.filter((n) => n.plane === 'param' && n.roleKey === 'leaf');
  const stoLeaves = layout.nodes.filter((n) => n.plane === 'param' && n.roleKey === 'sto_leaf');
  const spines = layout.nodes.filter((n) => n.plane === 'param' && n.roleKey === 'spine');
  if (calcLeaves.length === 0 || stoLeaves.length === 0) {
    throw new Error('分池模式下 zone_param 未同时生成 Param-Leaf 与 Param-Sto-Leaf');
  }
  if (calcLeaves[0].y !== stoLeaves[0].y) {
    throw new Error(`Param-Leaf 与 Param-Sto-Leaf 未处于同一水平层级: ${calcLeaves[0].y} vs ${stoLeaves[0].y}`);
  }
  const spineIds = new Set(spines.map((s) => s.id));
  const calcLeafIdSet = new Set(calcLeaves.map((c) => c.id));
  const stoLeafIdSet = new Set(stoLeaves.map((s) => s.id));
  const calcUplinkLinks = layout.links.filter((l) => spineIds.has(l.fromId) && calcLeafIdSet.has(l.toId));
  const stoUplinkLinks = layout.links.filter((l) => spineIds.has(l.fromId) && stoLeafIdSet.has(l.toId) && l.subPlane === 'param_sto');
  if (calcUplinkLinks.length === 0 || stoUplinkLinks.length === 0) {
    throw new Error('Param-Leaf 或 Param-Sto-Leaf 缺少上联 Param-Spine 的连线');
  }
  const hasCalcLabel = calcUplinkLinks.some((l) => !l.subPlane && l.label && l.label.includes('32×400GE'));
  const hasStoLabel = stoUplinkLinks.some((l) => l.label === '16×400GE 入参上联');
  const hasWrongStoLabel = stoUplinkLinks.some((l) => l.label && l.label.includes('32×400GE'));
  if (!hasCalcLabel || !hasStoLabel || hasWrongStoLabel) {
    throw new Error(`双子池 Clos 上联标签异常: hasCalcLabel=${hasCalcLabel}, hasStoLabel=${hasStoLabel}, hasWrongStoLabel=${hasWrongStoLabel}`);
  }

  const busParam = layout.busChannels.find((b) => b.id === 'bus_param');
  const busParamSto = layout.busChannels.find((b) => b.id === 'bus_param_sto');
  if (!busParam || !busParamSto || busParam.y === busParamSto.y) {
    throw new Error('正交走廊未生成独立的 bus_param 与 bus_param_sto 水平母线');
  }
  const gpuNode = layout.nodes.find((n) => n.isServer && n.category === 'gpu_server');
  const paramStoNode = layout.nodes.find((n) => n.isServer && n.category === 'param_storage');
  if (!busParam.relatedIds.includes(gpuNode.id) || !busParamSto.relatedIds.includes(paramStoNode.id)) {
    throw new Error('GPU 或 param_storage 服务器未路由至对应正交母线');
  }

  // dedicated 模式下若 storageLeaf.count=0，不应回退连入计算 Param-Leaf
  const cfgNoStoLeaf = cloneConfig(PRESET_SCENARIOS.param_sto_1024gpu.config);
  cfgNoStoLeaf.networkDevices.paramPlane.storageLeaf.count = 0;
  const sumNoSto = validateAndSummarize(cfgNoStoLeaf);
  const layNoSto = buildTopologyLayout(cfgNoStoLeaf, sumNoSto);
  if (layNoSto.busChannels.some((b) => b.id === 'bus_param_sto')) {
    throw new Error('dedicated 模式 storageLeaf.count=0 时不应回退生成 bus_param_sto 连入 Param-Leaf');
  }
}

// 4b. 多服务器池防越界回归（仅保留 param 平面可见 + 8 组异构服务器池）
{
  const cfg = cloneConfig(PRESET_SCENARIOS.param_sto_1024gpu.config);
  cfg.visiblePlanes = { core: false, param: true, data: false, biz: false, mgmt: false };
  cfg.servers.push(
    { id: 'extra_1', category: 'gpu_server', name: '推理 GPU 池 A', model: '4×GPU PCIe', count: 16, nics: { param: { ports: 2, speedGbps: 200 }, data: { ports: 0, speedGbps: 0 }, biz: { ports: 2, speedGbps: 25 }, mgmt: { ports: 1, speedGbps: 1 } } },
    { id: 'extra_2', category: 'param_storage', name: '入参缓存池 B', model: 'NVMe 4×400G', count: 4, nics: { param: { ports: 4, speedGbps: 400 }, data: { ports: 0, speedGbps: 0 }, biz: { ports: 2, speedGbps: 25 }, mgmt: { ports: 1, speedGbps: 1 } } },
    { id: 'extra_3', category: 'cpu_server', name: '预处理 CPU 池 C', model: '2U 双路 CPU', count: 12, nics: { param: { ports: 0, speedGbps: 0 }, data: { ports: 0, speedGbps: 0 }, biz: { ports: 2, speedGbps: 25 }, mgmt: { ports: 1, speedGbps: 1 } } }
  );
  const summary = validateAndSummarize(cfg);
  const layout = buildTopologyLayout(cfg, summary);
  const svg = renderTopologySVG(layout, cfg, summary);
  assertXmlValid(svg, '8-pools-param-only');
  assertLayoutGeometry(layout, '8-pools-param-only');
}

// 4b. 混插模式（shared）切换断言
{
  const cfg = cloneConfig(PRESET_SCENARIOS.param_sto_1024gpu.config);
  cfg.architecturePolicy.paramStorageMode = 'shared';
  autoBalanceSwitches(cfg);
  if (cfg.networkDevices.paramPlane.storageLeaf.count !== 0) {
    throw new Error(`混插模式配平后 storageLeaf.count 应为 0，实际为 ${cfg.networkDevices.paramPlane.storageLeaf.count}`);
  }
  const summary = validateAndSummarize(cfg);
  const errs = summary.alerts.filter((a) => a.level === 'err');
  if (errs.length > 0) {
    throw new Error(`混插模式配平后仍有端口缺口: ${JSON.stringify(errs)}`);
  }
  const layout = buildTopologyLayout(cfg, summary);
  const stoLeaves = layout.nodes.filter((n) => n.roleKey === 'sto_leaf');
  if (stoLeaves.length !== 0) {
    throw new Error('混插模式下画布不应渲染 Param-Sto-Leaf');
  }
  const busParamSto = layout.busChannels.find((b) => b.id === 'bus_param_sto');
  const calcLeafIds = layout.nodes.filter((n) => n.plane === 'param' && n.roleKey === 'leaf').map((n) => n.id);
  const paramStoNode = layout.nodes.find((n) => n.isServer && n.category === 'param_storage');
  if (!busParamSto || !busParamSto.relatedIds.includes(paramStoNode.id) || !calcLeafIds.some((id) => busParamSto.relatedIds.includes(id))) {
    throw new Error('混插模式下 param_storage 未通过 bus_param_sto 正确连入 Param-Leaf');
  }
  assertLayoutGeometry(layout, 'param_sto_1024gpu/shared');
}

// 4c. 全量存储入参（零数据面自动收起）断言
{
  const cfg = cloneConfig(PRESET_SCENARIOS.all_in_param_256gpu.config);
  const summary = validateAndSummarize(cfg);
  const layout = buildTopologyLayout(cfg, summary);
  if (layout.zones.some((z) => z.id === 'zone_data')) {
    throw new Error('all_in_param_256gpu 不应渲染 zone_data 泳道');
  }
  if (summary.planeStatus.data.state !== 'ok') {
    throw new Error(`all_in_param_256gpu 数据面状态应为 ok，实际为 ${summary.planeStatus.data.state}`);
  }
  assertLayoutGeometry(layout, 'all_in_param_256gpu/auto_hide');

  // 同时验证 storagePlaneMode='dedicated' 但全网 data.ports=0 且 leaf.count=0 时也自动收起
  cfg.architecturePolicy.storagePlaneMode = 'dedicated';
  cfg.architecturePolicy.autoHideEmptyDataPlane = true;
  const summary2 = validateAndSummarize(cfg);
  const layout2 = buildTopologyLayout(cfg, summary2);
  if (layout2.zones.some((z) => z.id === 'zone_data')) {
    throw new Error('全网 data.ports=0 且 autoHideEmptyDataPlane=true 时应自动收起 zone_data');
  }
}
console.log('✅ [4/6] 存储入参专项断言（分池 / 混插 / 零数据面自动收起）全部通过');

// =========================================================================
// [5/6] 智能配平与 Rail 独立校验断言
// =========================================================================
for (const [key, preset] of presetEntries) {
  const cfg = cloneConfig(preset.config);
  autoBalanceSwitches(cfg);
  const after = validateAndSummarize(cfg);
  const errs = after.alerts.filter((a) => a.level === 'err');
  if (errs.length > 0) {
    throw new Error(`智能配平后仍有端口缺口 (${key}): ${JSON.stringify(errs)}`);
  }
}

// 专项精确推算：8轨 Rail-Optimized 下 64台 8×400G GPU + 8台 4×400G 入参存储
{
  const cfg = cloneConfig(PRESET_SCENARIOS.medium_512gpu.config);
  cfg.architecturePolicy.paramPlaneTopology = 'rail_optimized_2tier';
  cfg.architecturePolicy.railsCount = 8;
  cfg.architecturePolicy.paramStorageMode = 'dedicated';
  cfg.servers = [
    {
      id: 'srv_gpu_test',
      category: 'gpu_server',
      name: 'GPU 算力节点',
      model: '8×GPU 400G',
      count: 64,
      nics: { param: { ports: 8, speedGbps: 400 }, data: { ports: 2, speedGbps: 200 }, biz: { ports: 2, speedGbps: 25 }, mgmt: { ports: 1, speedGbps: 1 } }
    },
    {
      id: 'srv_psto_test',
      category: 'param_storage',
      name: '入参全闪存储',
      model: '4×400G NVMe',
      count: 8,
      nics: { param: { ports: 4, speedGbps: 400 }, data: { ports: 0, speedGbps: 0 }, biz: { ports: 2, speedGbps: 25 }, mgmt: { ports: 1, speedGbps: 1 } }
    }
  ];
  autoBalanceSwitches(cfg);
  const leafCount = cfg.networkDevices.paramPlane.leaf.count;
  const stoLeafCount = cfg.networkDevices.paramPlane.storageLeaf.count;
  const spineCount = cfg.networkDevices.paramPlane.spine.count;
  if (leafCount !== 16 || stoLeafCount !== 2 || spineCount !== 10) {
    throw new Error(`智能配平精确推算不符: leaf=${leafCount}(期望16), stoLeaf=${stoLeafCount}(期望2), spine=${spineCount}(期望10)`);
  }
  const after = validateAndSummarize(cfg);
  const errs = after.alerts.filter((a) => a.level === 'err');
  const railWarns = after.alerts.filter((a) => a.level === 'warn' && a.message.includes('整数倍'));
  if (errs.length > 0 || railWarns.length > 0) {
    throw new Error(`智能配平后出现异常告警或误报 Rail 整除告警: ${JSON.stringify(after.alerts)}`);
  }
}
console.log('✅ [5/6] 一键智能配平算法（全预设零缺口 + Rail 独立校验精确推算）通过');

// =========================================================================
// [6/6] 多格式导出完整性校验（Draw.io XML / BOM CSV / JSON）
// =========================================================================
const exportedBlobs = [];
globalThis.URL.createObjectURL = (blob) => { exportedBlobs.push(blob); return 'blob:test'; };
globalThis.URL.revokeObjectURL = () => {};
globalThis.document = {
  createElement: () => ({ click() {}, setAttribute() {}, style: {} }),
  body: { appendChild() {}, removeChild() {} }
};

const sampleCfg = cloneConfig(PRESET_SCENARIOS.param_sto_1024gpu.config);
const sampleSummary = validateAndSummarize(sampleCfg);
const sampleLayout = buildTopologyLayout(sampleCfg, sampleSummary);
exportDrawioFile(sampleLayout, sampleCfg);
exportBomCSV(sampleCfg, sampleSummary);
exportConfigJSON(sampleCfg);

const drawioXml = await exportedBlobs[0].text();
const bomCsv = await exportedBlobs[1].text();
const cfgJson = await exportedBlobs[2].text();

assertXmlValid(drawioXml, 'export-drawio/param_sto_1024gpu');
if (!drawioXml.includes('Param-Sto-Leaf') || !drawioXml.includes('高性能入参全闪存储集群')) {
  throw new Error('Draw.io 导出缺少 Param-Sto-Leaf 或入参存储节点');
}
if (!bomCsv.includes('参数面存储 Leaf') || !bomCsv.includes('高性能存储入参')) {
  throw new Error('BOM CSV 导出缺少「参数面存储 Leaf」设备行或「高性能存储入参」光模块线缆统计行');
}
const parsedJson = JSON.parse(cfgJson);
if (!parsedJson.networkDevices?.paramPlane?.storageLeaf) {
  throw new Error('JSON 导出缺少 paramPlane.storageLeaf 字段');
}

console.log('✅ [6/6] Draw.io XML / BOM CSV / JSON 多格式导出完整性校验通过');
console.log('🎉 全部自动化测试通过！');
