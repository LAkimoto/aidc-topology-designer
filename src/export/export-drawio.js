/**
 * Draw.io (.drawio / mxGraphModel XML) 原生可编辑拓扑文件导出器
 * 将确定性布局产出的五大分区、设备节点卡片与逻辑连线映射为标准 Draw.io 图层。
 */

import { getCableSpeedStyle } from '../data/device-catalog.js';

function xmlEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const PLANE_STYLES = {
  core:      { stroke: '#C2410C', fill: '#FFF7ED', edge: '#C2410C' },
  param:     { stroke: '#1D4ED8', fill: '#EFF6FF', edge: '#1D4ED8' },
  param_sto: { stroke: '#0284C7', fill: '#F0F9FF', edge: '#0284C7' },
  data:      { stroke: '#0D9488', fill: '#F0FDFA', edge: '#0D9488' },
  biz:       { stroke: '#6D28D9', fill: '#F5F3FF', edge: '#6D28D9' },
  mgmt:      { stroke: '#64748B', fill: '#F8FAFC', edge: '#64748B' },
  pool:      { stroke: '#334155', fill: '#F8FAFC', edge: '#334155' }
};

export function exportDrawioFile(layout, config) {
  let cellId = 10;
  const cells = [];
  const nodeCellMap = new Map();

  // 1. 导出五大分区泳道容器
  for (const z of layout.zones) {
    const st = PLANE_STYLES[z.plane] || PLANE_STYLES.pool;
    const id = `z_${cellId++}`;
    cells.push(`
      <mxCell id="${id}" value="${xmlEsc(z.title)} ${z.badge ? `[${xmlEsc(z.badge)}]` : ''}" style="swimlane;whiteSpace=wrap;html=1;rounded=1;arcSize=6;fillColor=${st.fill};strokeColor=${st.stroke};fontStyle=1;fontSize=12;startSize=32;" vertex="1" parent="1">
        <mxGeometry x="${Math.round(z.x)}" y="${Math.round(z.y)}" width="${Math.round(z.w)}" height="${Math.round(z.h)}" as="geometry"/>
      </mxCell>`);
  }

  // 2. 导出所有设备节点卡片
  for (const n of layout.nodes) {
    const styleKey = n.subPlane || (n.category === 'param_storage' ? 'param_sto' : n.category === 'gpu_server' ? 'param' : n.plane);
    const st = PLANE_STYLES[styleKey] || PLANE_STYLES.pool;
    const id = `n_${cellId++}`;
    nodeCellMap.set(n.id, id);
    const label = `<b>${xmlEsc(n.title)}</b>${n.countText ? ` (${xmlEsc(n.countText)})` : ''}<br/><font style="font-size:10px;color:#475569">${xmlEsc(n.subtitle)}</font>`;
    cells.push(`
      <mxCell id="${id}" value="${xmlEsc(label)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=${st.stroke};strokeWidth=1.5;fontSize=11;shadow=1;" vertex="1" parent="1">
        <mxGeometry x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" as="geometry"/>
      </mxCell>`);
  }

  // 3. 导出设备间逻辑连线（按线缆速率规格着色与线型映射，按 plane+tier 去重）
  const edgeSet = new Set();
  for (const l of layout.links) {
    if (!l.fromId || !l.toId) continue;
    if (l.id?.startsWith('link_leaf_bus_')) continue;
    const src = nodeCellMap.get(l.fromId);
    const tgt = nodeCellMap.get(l.toId);
    if (!src || !tgt || src === tgt) continue;
    const st = getCableSpeedStyle(l.speedGbps, 'light');
    const key = `${src}->${tgt}_${l.subPlane || l.plane}_${st.tier}`;
    if (edgeSet.has(key)) continue;
    edgeSet.add(key);

    const id = `e_${cellId++}`;
    const lineStyle = st.double
      ? `shape=link;strokeWidth=${st.drawioWidth};`
      : `strokeWidth=${st.drawioWidth};${st.dash ? `dashed=1;dashPattern=${st.dash.replace(/,/g, ' ')};` : ''}`;
    cells.push(`
      <mxCell id="${id}" value="${xmlEsc(l.label || '')}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=${st.color};${lineStyle}endArrow=none;fontSize=10;" edge="1" parent="1" source="${src}" target="${tgt}">
        <mxGeometry relative="1" as="geometry"/>
      </mxCell>`);
  }

  const title = config.projectMeta?.title || 'AIDC_Topology';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<mxfile host="AIDC-Topology-Designer" modified="${new Date().toISOString()}" version="1.0">
  <diagram id="aidc-main" name="${xmlEsc(title)}">
    <mxGraphModel dx="1422" dy="794" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${Math.round(layout.width)}" pageHeight="${Math.round(layout.height)}" background="#FFFFFF">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
        ${cells.join('\n')}
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;

  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 55)}.drawio`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
