/**
 * JSON 方案导入/导出与设备/光模块 BOM CSV 清单导出
 */

function downloadText(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeBase(title) {
  return String(title || 'aidc-topology').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 55);
}

export function exportConfigJSON(config) {
  const content = JSON.stringify(config, null, 2);
  downloadText(content, `${safeBase(config.projectMeta?.title)}_config.json`, 'application/json;charset=utf-8');
}

export function exportBomCSV(config, summary) {
  const rows = [
    ['分类', '所属平面/域', '设备角色/链路类型', '款型/规格介质', '数量/条数', '光模块预估(个)', '备注']
  ];

  for (const item of summary.deviceBom) {
    rows.push(['硬件设备', item.domain, item.role, item.model, String(item.count), '-', item.note]);
  }
  for (const c of summary.cableBom) {
    rows.push([
      '光模块与线缆',
      c.plane,
      `${c.speedGbps}GE 链路`,
      c.media,
      `${c.links} 条`,
      c.speedGbps >= 10 ? `${c.transceivers} 个` : '0 (电口网线)',
      '按单链路两端各1只光模块估算'
    ]);
  }

  const csv = '\uFEFF' + rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  downloadText(csv, `${safeBase(config.projectMeta?.title)}_BOM.csv`, 'text/csv;charset=utf-8');
}
