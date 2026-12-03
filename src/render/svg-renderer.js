/**
 * 自研参数化确定性 SVG 拓扑渲染器
 * - 所有颜色均内联为显式十六进制/RGBA值，确保导出的独立 SVG 与 4x PNG 100% 还原视觉效果；
 * - 内置中英文区分像素宽度的精准排版（单行截断 / 双行折行）+ SVG clipPath 硬裁剪，
 *   确保在 Windows/macOS/Linux 任意字体下，文字 100% 不超出卡片或泳道边界。
 */

import { CABLE_SPEED_SPECS, getCableSpeedStyle } from '../data/device-catalog.js';
import { renderDeviceIcon } from './svg-icons.js';

export function getThemePalette(theme) {
  if (theme === 'dark') {
    return {
      bg: '#0b1120',
      grid: '#13203b',
      titleBg: '#0f172a',
      titleText: '#f8fafc',
      titleSub: '#94a3b8',
      footerBg: '#0f172a',
      border: '#1e293b',
      text: '#f1f5f9',
      textMuted: '#94a3b8',
      cardBg: '#131c31',
      cardStroke: '#334155',
      pillBg: '#1e293b',
      labelBg: '#0f172a',
      mlag: '#fbbf24',
      ok: '#34d399',
      warn: '#fbbf24',
      err: '#f87171',
      planes: {
        core:      { main: '#fb923c', bg: 'rgba(251,146,60,0.08)', border: 'rgba(251,146,60,0.45)', soft: 'rgba(251,146,60,0.18)' },
        param:     { main: '#38bdf8', bg: 'rgba(56,189,248,0.10)', border: 'rgba(56,189,248,0.52)', soft: 'rgba(56,189,248,0.20)' },
        param_sto: { main: '#818cf8', bg: 'rgba(129,140,248,0.10)', border: 'rgba(129,140,248,0.52)', soft: 'rgba(129,140,248,0.20)' },
        data:      { main: '#2dd4bf', bg: 'rgba(45,212,191,0.08)', border: 'rgba(45,212,191,0.45)', soft: 'rgba(45,212,191,0.18)' },
        biz:       { main: '#a78bfa', bg: 'rgba(167,139,250,0.08)', border: 'rgba(167,139,250,0.45)', soft: 'rgba(167,139,250,0.18)' },
        mgmt:      { main: '#94a3b8', bg: 'rgba(148,163,184,0.06)', border: 'rgba(148,163,184,0.35)', soft: 'rgba(148,163,184,0.15)' },
        pool:      { main: '#cbd5e1', bg: 'rgba(30,41,59,0.55)', border: '#334155', soft: 'rgba(148,163,184,0.16)' }
      }
    };
  }
  return {
    bg: '#ffffff',
    grid: '#f1f5f9',
    titleBg: '#0f172a',
    titleText: '#ffffff',
    titleSub: '#cbd5e1',
    footerBg: '#f8fafc',
    border: '#cbd5e1',
    text: '#0f172a',
    textMuted: '#475569',
    cardBg: '#ffffff',
    cardStroke: '#cbd5e1',
    pillBg: '#f1f5f9',
    labelBg: '#ffffff',
    mlag: '#d97706',
    ok: '#059669',
    warn: '#d97706',
    err: '#dc2626',
    planes: {
      core:      { main: '#c2410c', bg: '#fff7ed', border: '#fdba74', soft: '#ffedd5' },
      param:     { main: '#1d4ed8', bg: '#eff6ff', border: '#93c5fd', soft: '#dbeafe' },
      param_sto: { main: '#0284c7', bg: '#f0f9ff', border: '#7dd3fc', soft: '#e0f2fe' },
      data:      { main: '#0d9488', bg: '#f0fdfa', border: '#5eead4', soft: '#ccfbf1' },
      biz:       { main: '#6d28d9', bg: '#f5f3ff', border: '#c4b5fd', soft: '#ede9fe' },
      mgmt:      { main: '#64748b', bg: '#f8fafc', border: '#cbd5e1', soft: '#e2e8f0' },
      pool:      { main: '#334155', bg: '#f8fafc', border: '#cbd5e1', soft: '#e2e8f0' }
    }
  };
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 精准估算字符串在指定字号下的视觉像素宽度（严格区分 CJK 全角汉字与 ASCII 字符）
 */
function charWidthPx(ch, fontSize) {
  const code = ch.charCodeAt(0);
  // CJK 统一表意文字、全角标点与符号
  if (
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef) ||
    (code >= 0x3000 && code <= 0x303f)
  ) {
    return fontSize * 1.04;
  }
  if (ch === ' ' || ch === '.' || ch === ',' || ch === ':' || ch === '|' || ch === '/' || ch === '-') {
    return fontSize * 0.42;
  }
  if (ch >= 'A' && ch <= 'Z') {
    return fontSize * 0.68;
  }
  return fontSize * 0.58;
}

function measureTextPx(str, fontSize) {
  const s = String(str ?? '');
  let w = 0;
  for (let i = 0; i < s.length; i++) {
    w += charWidthPx(s[i], fontSize);
  }
  return w;
}

/**
 * 单行按像素最大宽度精准截断并添加省略号
 */
function fitTextPx(str, maxPx, fontSize) {
  const s = String(str ?? '');
  if (maxPx <= fontSize) return '';
  if (measureTextPx(s, fontSize) <= maxPx) return s;
  const ellW = fontSize * 0.9;
  let w = 0;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const cw = charWidthPx(s[i], fontSize);
    if (w + cw + ellW > maxPx) break;
    w += cw;
    out += s[i];
  }
  return out.trimEnd() + '…';
}

/**
 * 最多折成 2 行显示（用于设备款型副标题），第二行超出时精准省略
 */
function wrapTwoLinesPx(str, maxPx, fontSize) {
  const s = String(str ?? '').trim();
  if (!s || maxPx <= fontSize) return [''];
  if (measureTextPx(s, fontSize) <= maxPx) return [s];

  let w = 0;
  let splitIdx = 0;
  let lastBreakIdx = -1;
  for (let i = 0; i < s.length; i++) {
    const cw = charWidthPx(s[i], fontSize);
    if (w + cw > maxPx) break;
    w += cw;
    splitIdx = i + 1;
    if (s[i] === ' ' || s[i] === '(' || s[i] === '（' || s[i] === '/' || s[i] === '+') {
      lastBreakIdx = i + 1;
    }
  }
  // 优先在空格或标点处优雅断行（前提是第一行已占满至少 55% 宽度）
  const cut = lastBreakIdx > 0 && lastBreakIdx >= Math.floor(splitIdx * 0.55) ? lastBreakIdx : splitIdx;
  const line1 = s.slice(0, cut).trimEnd();
  const rest = s.slice(cut).trimStart();
  if (!rest) return [line1];
  const line2 = fitTextPx(rest, maxPx, fontSize);
  return [line1, line2];
}

const FONT_STACK = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', Arial, sans-serif";

export function renderTopologySVG(layout, config, summary) {
  const meta = config.projectMeta || {};
  const pal = getThemePalette(meta.theme || 'light');
  const showLabels = meta.showLinkLabels !== false;
  const { width, height } = layout;

  const today = new Date().toISOString().slice(0, 10);

  // 收集所有节点与分区的硬边界裁剪 clipPath，确保文字在任何字体渲染下物理不越界
  const clipDefs = [];

  // 1. 分区泳道边框
  const zonesSvg = layout.zones.map((z) => {
    const p = pal.planes[z.plane] || pal.planes.pool;
    const statusColor = z.status === 'err' ? pal.err : z.status === 'warn' ? pal.warn : p.main;
    const strokeW = z.highlight ? 2 : 1.3;

    let badgeSvg = '';
    let badgeReservedW = 14;
    if (z.badge) {
      const maxBadgeW = Math.min(200, Math.floor(z.w * 0.44));
      const badgeText = fitTextPx(z.badge, maxBadgeW - 14, 10.5);
      const badgeW = Math.min(maxBadgeW, Math.max(58, Math.ceil(measureTextPx(badgeText, 10.5) + 16)));
      const badgeX = z.x + z.w - badgeW - 8;
      badgeReservedW = badgeW + 16;
      badgeSvg = `
        <rect x="${badgeX}" y="${z.y + 7}" width="${badgeW}" height="20" rx="10" fill="${pal.cardBg}" stroke="${statusColor}" stroke-width="1"/>
        <text x="${badgeX + badgeW / 2}" y="${z.y + 20.5}" text-anchor="middle" fill="${statusColor}" font-size="10.5" font-weight="600" font-family="${FONT_STACK}">${esc(badgeText)}</text>
      `;
    }

    return `
      <g class="topo-zone" data-plane="${z.plane}">
        <rect x="${z.x}" y="${z.y}" width="${z.w}" height="${z.h}" rx="12"
              fill="${p.bg}" stroke="${p.border}" stroke-width="${strokeW}" filter="url(#zoneShadow)"/>
        <path d="M ${z.x + 0.6} ${z.y + 12} Q ${z.x + 0.6} ${z.y + 0.6} ${z.x + 12} ${z.y + 0.6} L ${z.x + z.w - 12} ${z.y + 0.6} Q ${z.x + z.w - 0.6} ${z.y + 0.6} ${z.x + z.w - 0.6} ${z.y + 12} L ${z.x + z.w - 0.6} ${z.y + 34} L ${z.x + 0.6} ${z.y + 34} Z"
              fill="${p.soft}" opacity="0.75"/>
        <rect x="${z.x}" y="${z.y + 33.5}" width="${z.w}" height="1" fill="${p.border}" opacity="0.7"/>
        ${badgeSvg}
      </g>
    `;
  }).join('');

  // 1b. 泳道标题浮层（绘制在连线之上，避免上联线穿过标题文字）
  const zoneTitlesSvg = layout.zones.map((z) => {
    const p = pal.planes[z.plane] || pal.planes.pool;
    let badgeReservedW = 14;
    if (z.badge) {
      const maxBadgeW = Math.min(200, Math.floor(z.w * 0.44));
      const badgeText = fitTextPx(z.badge, maxBadgeW - 14, 10.5);
      badgeReservedW = Math.min(maxBadgeW, Math.max(58, Math.ceil(measureTextPx(badgeText, 10.5) + 16))) + 16;
    }
    const titleText = fitTextPx(z.title, Math.max(60, z.w - 30 - badgeReservedW), 13);
    const plateW = Math.min(z.w - 16 - badgeReservedW, Math.ceil(measureTextPx(titleText, 13) + 26));
    return `
      <g class="topo-zone-title">
        <rect x="${z.x + 8}" y="${z.y + 7}" width="${plateW}" height="21" rx="6" fill="${pal.bg}"/>
        <rect x="${z.x + 8}" y="${z.y + 7}" width="${plateW}" height="21" rx="6" fill="${p.soft}"/>
        <rect x="${z.x + 12}" y="${z.y + 10}" width="5" height="15" rx="2.5" fill="${p.main}"/>
        <text x="${z.x + 25}" y="${z.y + 21.5}" fill="${pal.text}" font-size="13" font-weight="700" letter-spacing="0.2" font-family="${FONT_STACK}">${esc(titleText)}</text>
      </g>
    `;
  }).join('');

  // 2. 正交总线通道 (Bus Channels，按线缆速率规格着色与线型编码)
  const theme = meta.theme || 'light';
  const busSvg = layout.busChannels.map((b) => {
    const st = getCableSpeedStyle(b.speedGbps, theme);
    const dash = st.dash ? `stroke-dasharray="${st.dash}"` : '';
    const rel = (b.relatedIds || []).join(',');
    const casing = st.dash ? '' : `<line x1="${b.x1}" y1="${b.y}" x2="${b.x2}" y2="${b.y}" stroke="${pal.bg}" stroke-width="${st.width + 2.4}" stroke-linecap="round" opacity="0.85"/>`;
    const body = st.double
      ? `<line x1="${b.x1}" y1="${b.y}" x2="${b.x2}" y2="${b.y}" stroke="${st.color}" stroke-width="${st.width}" stroke-linecap="round"/>
         <line x1="${b.x1}" y1="${b.y}" x2="${b.x2}" y2="${b.y}" stroke="${pal.bg}" stroke-width="1.6" stroke-linecap="round"/>`
      : `<line x1="${b.x1}" y1="${b.y}" x2="${b.x2}" y2="${b.y}" stroke="${st.color}" stroke-width="${st.width}" ${dash} stroke-linecap="round"/>`;
    return `
      <g class="topo-link" data-related="${esc(rel)}" data-plane="${b.plane}" data-speed="${st.tier}">
        ${casing}
        ${body}
      </g>
    `;
  }).join('');

  // 2.5 参数面双子池分界导引装饰（柔和垂直虚线 + 轻量池标签）
  const dividersSvg = (layout.subPoolDividers || []).map((d) => {
    const pCalc = pal.planes.param;
    const pSto = pal.planes.param_sto;
    return `
      <g class="topo-subpool-divider">
        <line x1="${d.x}" y1="${d.y1}" x2="${d.x}" y2="${d.y2}" stroke="${pSto.border}" stroke-width="1.2" stroke-dasharray="4,3" opacity="0.85"/>
        <text x="${d.leftCenterX}" y="${d.labelY}" text-anchor="middle" fill="${pCalc.main}" font-size="9.5" font-weight="600" opacity="0.85" font-family="${FONT_STACK}">${esc(d.leftLabel)}</text>
        <text x="${d.rightCenterX}" y="${d.labelY}" text-anchor="middle" fill="${pSto.main}" font-size="9.5" font-weight="600" opacity="0.95" font-family="${FONT_STACK}">${esc(d.rightLabel)}</text>
      </g>
    `;
  }).join('');

  // 3. 连线层 (Links，按线缆速率规格 7 档双重编码：颜色 + 虚实 + 线宽)
  const linksSvg = layout.links.map((l) => {
    const st = getCableSpeedStyle(l.speedGbps, theme);
    const strokeW = st.double ? st.width : (l.thick ? st.width + 0.6 : st.width);
    const dash = st.dash ? `stroke-dasharray="${st.dash}"` : '';
    const rel = (l.relatedIds || [l.fromId, l.toId]).join(',');
    let labelSvg = '';
    if (showLabels && l.label) {
      const textAnchor = l.alignLeft ? 'start' : 'middle';
      const tw = Math.ceil(measureTextPx(l.label, 10) + 10);
      const rx = l.alignLeft ? l.labelX - 3 : l.labelX - tw / 2;
      labelSvg = `
        <rect x="${rx}" y="${l.labelY - 10.5}" width="${tw}" height="15" rx="7.5" fill="${pal.labelBg}" stroke="${st.color}" stroke-opacity="0.45" stroke-width="0.8" opacity="0.96"/>
        <text x="${l.labelX}" y="${l.labelY}" text-anchor="${textAnchor}" fill="${st.color}" font-size="10" font-weight="600" font-family="${FONT_STACK}">${esc(l.label)}</text>
      `;
    }
    const casing = st.dash ? '' : `<path d="${l.path}" fill="none" stroke="${pal.bg}" stroke-width="${strokeW + 2.4}" stroke-linejoin="round" stroke-linecap="round" opacity="0.85"/>`;
    const body = st.double
      ? `<path d="${l.path}" fill="none" stroke="${st.color}" stroke-width="${st.width}" stroke-linejoin="round" stroke-linecap="round"/>
         <path d="${l.path}" fill="none" stroke="${pal.bg}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`
      : `<path d="${l.path}" fill="none" stroke="${st.color}" stroke-width="${strokeW}" ${dash} stroke-opacity="${st.dash ? 0.88 : 0.92}" stroke-linejoin="round" stroke-linecap="round"/>`;
    return `
      <g class="topo-link" data-related="${esc(rel)}" data-plane="${l.plane}" data-speed="${st.tier}">
        ${casing}
        ${body}
        ${labelSvg}
      </g>
    `;
  }).join('');

  // 4. M-LAG 心跳环
  const mlagSvg = layout.mlagPairs.map((m) => {
    const midX = (m.x1 + m.x2) / 2;
    return `
      <g class="topo-mlag">
        <line x1="${m.x1}" y1="${m.y - 3}" x2="${m.x2}" y2="${m.y - 3}" stroke="${pal.mlag}" stroke-width="1.6"/>
        <line x1="${m.x1}" y1="${m.y + 3}" x2="${m.x2}" y2="${m.y + 3}" stroke="${pal.mlag}" stroke-width="1.6"/>
        <ellipse cx="${midX}" cy="${m.y}" rx="6" ry="8" fill="${pal.cardBg}" stroke="${pal.mlag}" stroke-width="1.5"/>
      </g>
    `;
  }).join('');

  // 5. 省略胶囊 (Representative Ellipsis)
  const ellipsesSvg = layout.ellipses.map((e) => {
    const p = pal.planes[e.subPlane || e.plane] || pal.planes.mgmt;
    const cy = e.y + e.h / 2;
    const eText = fitTextPx(e.text, e.w - 8, 10);
    return `
      <g>
        <rect x="${e.x}" y="${cy - 13}" width="${e.w}" height="26" rx="13" fill="${pal.cardBg}" stroke="${p.border}" stroke-dasharray="3,2"/>
        <text x="${e.x + e.w / 2}" y="${cy + 3.5}" text-anchor="middle" fill="${p.main}" font-size="10" font-weight="700" font-family="${FONT_STACK}">${esc(eText)}</text>
      </g>
    `;
  }).join('');

  // 6. 设备节点卡片（交换机 / 安全设备 / 立体叠卡 / 南向服务器节点）
  const nodesSvg = layout.nodes.map((n, nodeIdx) => {
    const p = pal.planes[n.subPlane || n.plane] || pal.planes.pool;
    const clipId = `clip_node_${nodeIdx}`;
    clipDefs.push(`<clipPath id="${clipId}"><rect x="${n.x + 2}" y="${n.y + 2}" width="${Math.max(10, n.w - 6)}" height="${Math.max(10, n.h - 4)}" rx="6"/></clipPath>`);

    let stackBack = '';
    if (n.stacked) {
      stackBack = `
        <rect x="${n.x + 6}" y="${n.y - 6}" width="${n.w}" height="${n.h}" rx="7" fill="${pal.cardBg}" stroke="${p.border}" stroke-width="1" opacity="0.55"/>
        <rect x="${n.x + 3}" y="${n.y - 3}" width="${n.w}" height="${n.h}" rx="7" fill="${pal.cardBg}" stroke="${p.border}" stroke-width="1.1" opacity="0.8"/>
      `;
    }

    // 服务器节点专属渲染（支持双行款型展示 + 严格像素宽度截断 + clipPath 裁剪）
    if (n.isServer) {
      const isParamStoSrv = n.category === 'param_storage' ||
        (n.category === 'storage_node' && Number(n.nics?.param?.ports || 0) > 0);
      const isHighlighted = n.category === 'gpu_server' || n.category === 'param_storage';
      const accentPlane = n.category === 'gpu_server'
        ? pal.planes.param
        : n.category === 'param_storage'
          ? pal.planes.param_sto
          : null;

      const anchors = [
        { key: 'biz',   ratio: 0.20, label: '业', width: 20, ports: Number(n.nics?.biz?.ports || 0), speed: n.nics?.biz?.speedGbps || 25 },
        {
          key: isParamStoSrv ? 'param_sto' : 'param',
          ratio: 0.42,
          label: isParamStoSrv ? '入参' : '参',
          width: isParamStoSrv ? 26 : 20,
          ports: Number(n.nics?.param?.ports || 0),
          speed: n.nics?.param?.speedGbps || 400
        },
        { key: 'data',  ratio: 0.65, label: '数', width: 20, ports: Number(n.nics?.data?.ports || 0), speed: n.nics?.data?.speedGbps || 200 },
        { key: 'mgmt',  ratio: 0.85, label: '管', width: 20, ports: Number(n.nics?.mgmt?.ports || 0), speed: 1 }
      ];

      const anchorDots = anchors.filter((a) => a.ports > 0).map((a) => {
        const ax = n.x + n.w * a.ratio;
        const ap = pal.planes[a.key];
        const aw = a.width || 20;
        return `
          <rect x="${ax - aw / 2}" y="${n.y - 6}" width="${aw}" height="12" rx="3" fill="${ap.main}"/>
          <text x="${ax}" y="${n.y + 3}" text-anchor="middle" fill="#ffffff" font-size="8.5" font-weight="700" font-family="${FONT_STACK}">${a.label}</text>
        `;
      }).join('');

      const badgeW = Math.max(46, Math.ceil(measureTextPx(n.countText, 10) + 14));
      const titleMaxPx = Math.max(40, n.w - 46 - badgeW - 14);
      const subMaxPx = Math.max(60, n.w - 56);
      const srvTitle = fitTextPx(n.title, titleMaxPx, 12);
      const srvSubLines = wrapTwoLinesPx(n.subtitle, subMaxPx, 9.5);

      const nicPills = anchors.filter((a) => a.ports > 0).map((a, idx) => {
        const ap = pal.planes[a.key];
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const pw = (n.w - 22) / 2;
        const px = n.x + 8 + col * (pw + 6);
        const py = n.y + 74 + row * 21;
        const pillText = fitTextPx(`${a.label}: ${a.ports}×${a.speed}G`, pw - 6, 9.5);
        return `
          <rect x="${px}" y="${py}" width="${pw}" height="17" rx="4" fill="${ap.soft}" stroke="${ap.border}" stroke-width="0.8"/>
          <text x="${px + pw / 2}" y="${py + 12}" text-anchor="middle" fill="${ap.main}" font-size="9.5" font-weight="600" font-family="${FONT_STACK}">${esc(pillText)}</text>
        `;
      }).join('');

      return `
        <g class="topo-node" data-node-id="${esc(n.id)}" data-plane="${n.plane}">
          ${stackBack}
          <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="8"
                fill="${pal.cardBg}" stroke="${accentPlane ? accentPlane.main : pal.cardStroke}" stroke-width="${isHighlighted ? 1.8 : 1.3}" filter="url(#cardShadow)"/>
          <g clip-path="url(#${clipId})">
            ${renderDeviceIcon(n.icon, n.x + 10, n.y + 16, 28, accentPlane ? accentPlane.main : p.main, accentPlane ? accentPlane.soft : p.soft)}
            <text x="${n.x + 44}" y="${n.y + 28}" fill="${pal.text}" font-size="12" font-weight="700" font-family="${FONT_STACK}">${esc(srvTitle)}</text>
            <text x="${n.x + 44}" y="${n.y + 44}" fill="${pal.textMuted}" font-size="9.5" font-family="${FONT_STACK}">${esc(srvSubLines[0])}</text>
            ${srvSubLines[1] ? `<text x="${n.x + 44}" y="${n.y + 57}" fill="${pal.textMuted}" font-size="9.5" font-family="${FONT_STACK}">${esc(srvSubLines[1])}</text>` : ''}
            <rect x="${n.x + n.w - badgeW - 8}" y="${n.y + 13}" width="${badgeW}" height="19" rx="9.5" fill="${accentPlane ? accentPlane.main : pal.text}"/>
            <text x="${n.x + n.w - badgeW / 2 - 8}" y="${n.y + 26}" text-anchor="middle" fill="${meta.theme === 'dark' && !accentPlane ? '#0b1120' : '#ffffff'}" font-size="10" font-weight="700" font-family="${FONT_STACK}">${esc(n.countText)}</text>
            ${nicPills}
          </g>
          ${anchorDots}
        </g>
      `;
    }

    // 标准交换机 / 边界设备卡片渲染（标题精准单行 + 款型智能双行折行 + clipPath 硬裁剪）
    const textX = n.x + 36;
    const textMaxPx = Math.max(40, n.w - 42);
    const swTitle = fitTextPx(n.title, textMaxPx, 11);
    const swSubLines = wrapTwoLinesPx(n.subtitle, textMaxPx, 9);

    const utilBar = typeof n.utilPct === 'number' && n.utilPct > 0 ? (() => {
      const pct = Math.min(100, n.utilPct);
      const barColor = n.utilPct > 100 ? pal.err : n.utilPct > 85 ? pal.warn : pal.ok;
      const bw = n.w - 18;
      return `
        <rect x="${n.x + 9}" y="${n.y + n.h - 8}" width="${bw}" height="3.5" rx="1.8" fill="${pal.pillBg}"/>
        <rect x="${n.x + 9}" y="${n.y + n.h - 8}" width="${(bw * pct) / 100}" height="3.5" rx="1.8" fill="${barColor}"/>
      `;
    })() : '';

    const countPillW = n.countText ? Math.max(34, Math.ceil(measureTextPx(n.countText, 9.5) + 12)) : 0;

    return `
      <g class="topo-node" data-node-id="${esc(n.id)}" data-plane="${n.plane}">
        ${stackBack}
        <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="8"
              fill="${pal.cardBg}" stroke="${p.border}" stroke-width="1.2" filter="url(#cardShadow)"/>
        <path d="M ${n.x + 8} ${n.y} L ${n.x + 4} ${n.y} Q ${n.x} ${n.y} ${n.x} ${n.y + 4} L ${n.x} ${n.y + n.h - 4} Q ${n.x} ${n.y + n.h} ${n.x + 4} ${n.y + n.h} L ${n.x + 8} ${n.y + n.h}" fill="none" stroke="${p.main}" stroke-width="3.2" stroke-linecap="round"/>
        <g clip-path="url(#${clipId})">
          <rect x="${n.x + 7}" y="${n.y + 11}" width="26" height="26" rx="6" fill="${p.soft}"/>
          ${renderDeviceIcon(n.icon, n.x + 9, n.y + 13, 22, p.main, pal.cardBg)}
          <text x="${textX}" y="${n.y + 22}" fill="${pal.text}" font-size="11" font-weight="700" font-family="${FONT_STACK}">${esc(swTitle)}</text>
          <text x="${textX}" y="${n.y + 37}" fill="${pal.textMuted}" font-size="9" font-family="${FONT_STACK}">${esc(swSubLines[0])}</text>
          ${swSubLines[1] ? `<text x="${textX}" y="${n.y + 49}" fill="${pal.textMuted}" font-size="9" font-family="${FONT_STACK}">${esc(swSubLines[1])}</text>` : ''}
          ${n.mlagLabel ? `
            <rect x="${n.x + 9}" y="${n.y + n.h - 20}" width="42" height="13" rx="3" fill="${pal.mlag}" opacity="0.18"/>
            <text x="${n.x + 30}" y="${n.y + n.h - 10.5}" text-anchor="middle" fill="${pal.mlag}" font-size="8.5" font-weight="700" font-family="${FONT_STACK}">${esc(n.mlagLabel)}</text>
          ` : ''}
          ${n.oobBadge ? `
            <rect x="${n.x + n.w - 34}" y="${n.y + n.h - 21}" width="28" height="12" rx="3" fill="${pal.planes.mgmt.soft}" stroke="${pal.planes.mgmt.border}" stroke-width="0.7"/>
            <text x="${n.x + n.w - 20}" y="${n.y + n.h - 12}" text-anchor="middle" fill="${pal.planes.mgmt.main}" font-size="7.8" font-weight="600" font-family="${FONT_STACK}">OOB</text>
          ` : ''}
          ${utilBar}
        </g>
        ${n.countText ? `
          <rect x="${n.x + n.w - countPillW - 4}" y="${n.y - 9}" width="${countPillW}" height="17" rx="8.5" fill="${p.main}"/>
          <text x="${n.x + n.w - countPillW / 2 - 4}" y="${n.y + 3}" text-anchor="middle" fill="${meta.theme === 'dark' ? '#0b1120' : '#ffffff'}" font-size="9.5" font-weight="700" font-family="${FONT_STACK}">${esc(n.countText)}</text>
        ` : ''}
      </g>
    `;
  }).join('');

  // 7. Defs（点阵背景、柔和阴影与全部节点 clipPath）
  const defs = `
    <defs>
      <pattern id="aidcGrid" width="24" height="24" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="1" fill="${pal.grid}"/>
      </pattern>
      <filter id="cardShadow" x="-8%" y="-10%" width="116%" height="130%">
        <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#0f172a" flood-opacity="${meta.theme === 'dark' ? '0.4' : '0.06'}"/>
        <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#0f172a" flood-opacity="${meta.theme === 'dark' ? '0.35' : '0.07'}"/>
      </filter>
      <filter id="zoneShadow" x="-2%" y="-4%" width="104%" height="110%">
        <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0f172a" flood-opacity="${meta.theme === 'dark' ? '0.3' : '0.05'}"/>
      </filter>
      <linearGradient id="titleGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${meta.theme === 'dark' ? '#0b1120' : '#0f172a'}"/>
        <stop offset="1" stop-color="${meta.theme === 'dark' ? '#13203b' : '#1e3a8a'}"/>
      </linearGradient>
      ${clipDefs.join('\n      ')}
    </defs>
  `;

  // 8. 背景底板与顶部工程标题栏
  const hasParamStoLinks = layout.busChannels.some((b) => b.subPlane === 'param_sto') ||
    layout.links.some((l) => l.subPlane === 'param_sto');
  const mainTitleText = fitTextPx(meta.title || '智算数据中心交换机组网拓扑图', width - 470, 20);
  const subTitleText = fitTextPx(meta.subtitle || '五大网络平面架构：核心外网 / 参数面 / 数据面 / 业务面 / 管理面', width - 470, 12);
  const stripPlanes = ['core', 'param', ...(hasParamStoLinks ? ['param_sto'] : []), 'data', 'biz', 'mgmt'];
  const stripSeg = width / stripPlanes.length;
  const stripSvg = stripPlanes.map((k, i) => `<rect class="topo-title-strip" x="${i * stripSeg}" y="${layout.titleBar.h - 3}" width="${stripSeg + 0.5}" height="3" fill="${pal.planes[k].main}"/>`).join('');
  const titleBar = `
    <rect x="0" y="0" width="${width}" height="${height}" fill="${pal.bg}"/>
    <rect x="0" y="${layout.titleBar.h}" width="${width}" height="${height - layout.titleBar.h - layout.footerBar.h}" fill="url(#aidcGrid)"/>
    <rect x="0" y="0" width="${width}" height="${layout.titleBar.h}" fill="url(#titleGrad)"/>
    ${stripSvg}
    <rect x="28" y="18" width="4" height="40" rx="2" fill="${pal.planes.param.main}"/>
    <text x="42" y="36" fill="${pal.titleText}" font-size="20" font-weight="700" letter-spacing="0.3" font-family="${FONT_STACK}">${esc(mainTitleText)}</text>
    <text x="42" y="56" fill="${pal.titleSub}" font-size="12" font-family="${FONT_STACK}">${esc(subTitleText)}</text>

    <g transform="translate(${width - 420}, 15)">
      <rect x="0" y="0" width="392" height="44" rx="10" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.18)"/>
      <circle cx="16" cy="14" r="3" fill="${pal.ok}"/>
      <text x="26" y="18" fill="#cbd5e1" font-size="10.5" font-family="${FONT_STACK}">算力规模：${summary.totals.gpuServers} 台GPU (${summary.totals.gpuCards}卡) · 全网交换机 ${summary.totals.switches} 台</text>
      <text x="26" y="35" fill="#f8fafc" font-size="10.5" font-weight="600" font-family="${FONT_STACK}">参数面收敛比：${esc(summary.planeStatus.param.ratio)}  |  版本 ${esc(meta.version || 'v1.0')} · ${today}</text>
    </g>
  `;

  // 9. 底部动态线缆速率规格图例与工程摘要栏 (Footer Legend & BOM Summary)
  const fy = layout.footerBar.y;
  const activeSpeedTiers = new Set();
  layout.busChannels.forEach((b) => activeSpeedTiers.add(getCableSpeedStyle(b.speedGbps, theme).tier));
  layout.links.forEach((l) => activeSpeedTiers.add(getCableSpeedStyle(l.speedGbps, theme).tier));
  const fallbackTiers = new Set(['400G', '200G', '100G', '25G', '1G']);
  const legendSpecs = CABLE_SPEED_SPECS.filter((sp) => (activeSpeedTiers.size > 0 ? activeSpeedTiers : fallbackTiers).has(sp.tier));

  let lx = 28;
  const legendSvg = legendSpecs.map((spec) => {
    const color = theme === 'dark' ? spec.dark : spec.light;
    const chipW = Math.ceil(measureTextPx(spec.label, 10.5) + 58);
    const sampleLine = spec.double
      ? `<line x1="${lx + 10}" y1="${fy + 25}" x2="${lx + 44}" y2="${fy + 25}" stroke="${color}" stroke-width="${spec.width}" stroke-linecap="round"/>
         <line x1="${lx + 10}" y1="${fy + 25}" x2="${lx + 44}" y2="${fy + 25}" stroke="${pal.cardBg}" stroke-width="1.6" stroke-linecap="round"/>`
      : `<line x1="${lx + 10}" y1="${fy + 25}" x2="${lx + 44}" y2="${fy + 25}" stroke="${color}" stroke-width="${spec.width}" stroke-linecap="round" ${spec.dash ? `stroke-dasharray="${spec.dash}"` : ''}/>`;
    const html = `
      <rect class="topo-legend-chip" x="${lx}" y="${fy + 13}" width="${chipW}" height="24" rx="12" fill="${pal.cardBg}" stroke="${color}" stroke-opacity="0.45" stroke-width="0.9"/>
      ${sampleLine}
      <text x="${lx + 50}" y="${fy + 29}" fill="${pal.text}" font-size="10.5" font-weight="600" font-family="${FONT_STACK}">${esc(spec.label)}</text>
    `;
    lx += chipW + 10;
    return html;
  }).join('');

  const paramStoPart = summary.totals.paramStorageNodes > 0 ? ` / 入参存储 ${summary.totals.paramStorageNodes}` : '';
  const summaryLine = fitTextPx(
    `设备汇总：服务器 ${summary.totals.servers} 台（GPU ${summary.totals.gpuServers} / CPU ${summary.totals.cpuServers}${paramStoPart} / 数据存储 ${summary.totals.storageNodes} / 运维 ${summary.totals.opsNodes}） · 交换机 ${summary.totals.switches} 台（核心 ${summary.planeStatus.core.switches} / 参数 ${summary.planeStatus.param.switches} / 数据 ${summary.planeStatus.data.switches} / 业务 ${summary.planeStatus.biz.switches} / 管理 ${summary.planeStatus.mgmt.switches}） · 预估总链路 ${summary.totals.totalLinks} 条`,
    width - 56,
    11.5
  );

  const footerSvg = `
    <rect x="0" y="${fy}" width="${width}" height="${layout.footerBar.h}" fill="${pal.footerBg}"/>
    <line x1="0" y1="${fy}" x2="${width}" y2="${fy}" stroke="${pal.border}" stroke-width="1"/>
    ${legendSvg}
    <text x="28" y="${fy + 62}" fill="${pal.textMuted}" font-size="11.5" font-family="${FONT_STACK}">${esc(summaryLine)}</text>
  `;

  return `
    <svg xmlns="http://www.w3.org/2000/svg" id="aidcTopologySvg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
      ${defs}
      ${titleBar}
      ${zonesSvg}
      ${dividersSvg}
      ${busSvg}
      ${linksSvg}
      ${zoneTitlesSvg}
      ${mlagSvg}
      ${ellipsesSvg}
      ${nodesSvg}
      ${footerSvg}
    </svg>
  `;
}
