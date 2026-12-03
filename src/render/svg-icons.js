/**
 * 内置精致矢量网络设备 SVG 图元库（24x24 坐标系）
 */

export function renderDeviceIcon(iconType, x, y, size, strokeColor, fillSoft) {
  const s = size / 24;
  let inner = '';

  switch (iconType) {
    case 'cloud':
      inner = `
        <path d="M6.5 18h11a4 4 0 0 0 .8-7.92A5.5 5.5 0 0 0 7.6 8.3 4.2 4.2 0 0 0 6.5 18z" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.8" stroke-linejoin="round"/>
      `;
      break;
    case 'router':
      inner = `
        <circle cx="12" cy="12" r="9.5" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.8"/>
        <path d="M12 5v5m0 0l-2-2m2 2l2-2M12 19v-5m0 0l-2 2m2-2l2 2M5 12h5m0 0l-2-2m2 2l-2 2M19 12h-5m0 0l2-2m-2 2l2 2" stroke="${strokeColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      `;
      break;
    case 'firewall':
      inner = `
        <rect x="3" y="4" width="18" height="16" rx="2" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.8"/>
        <path d="M3 9.5h18M3 14.5h18M9 4v5.5M15 4v5.5M12 9.5v5M9 14.5V20M15 14.5V20" stroke="${strokeColor}" stroke-width="1.4"/>
      `;
      break;
    case 'lb':
      inner = `
        <rect x="3" y="4" width="18" height="16" rx="3" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.8"/>
        <path d="M6 12h4l3-4h5m0 0l-2-2m2 2l-2 2M10 12l3 4h5m0 0l-2-2m2 2l-2 2" fill="none" stroke="${strokeColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      `;
      break;
    case 'core_switch':
      inner = `
        <rect x="2.5" y="3" width="19" height="8" rx="1.8" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.7"/>
        <rect x="2.5" y="13" width="19" height="8" rx="1.8" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.7"/>
        <path d="M6 7h12M6 17h12M8 5.5L6 7l2 1.5M16 5.5L18 7l-2 1.5M8 15.5L6 17l2 1.5M16 15.5L18 17l-2 1.5" stroke="${strokeColor}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
      `;
      break;
    case 'gpu_server':
      inner = `
        <rect x="2.5" y="3" width="19" height="18" rx="2.5" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.7"/>
        <rect x="6" y="6.5" width="5" height="4.5" rx="1" fill="${strokeColor}" opacity="0.85"/>
        <rect x="13" y="6.5" width="5" height="4.5" rx="1" fill="${strokeColor}" opacity="0.85"/>
        <rect x="6" y="13" width="5" height="4.5" rx="1" fill="${strokeColor}" opacity="0.55"/>
        <rect x="13" y="13" width="5" height="4.5" rx="1" fill="${strokeColor}" opacity="0.55"/>
      `;
      break;
    case 'param_storage':
      inner = `
        <ellipse cx="10.5" cy="6" rx="7" ry="2.6" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.6"/>
        <path d="M3.5 6v10.5c0 1.45 3.13 2.6 7 2.6s7-1.15 7-2.6V6" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.6"/>
        <path d="M3.5 11.2c0 1.45 3.13 2.6 7 2.6s7-1.15 7-2.6" fill="none" stroke="${strokeColor}" stroke-width="1.35"/>
        <path d="M18.8 9.2l-3.6 5.2h2.7l-1.4 4.8 4.4-6.2h-2.8l.7-3.8z" fill="${strokeColor}" stroke="#ffffff" stroke-width="0.6" stroke-linejoin="round"/>
      `;
      break;
    case 'storage_node':
      inner = `
        <ellipse cx="12" cy="6.5" rx="8" ry="3" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.7"/>
        <path d="M4 6.5v11c0 1.66 3.58 3 8 3s8-1.34 8-3v-11" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.7"/>
        <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" fill="none" stroke="${strokeColor}" stroke-width="1.5"/>
      `;
      break;
    case 'cpu_server':
    case 'ops_node':
      inner = `
        <rect x="3" y="3.5" width="18" height="5" rx="1.2" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.6"/>
        <rect x="3" y="10" width="18" height="5" rx="1.2" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.6"/>
        <rect x="3" y="16.5" width="18" height="4.5" rx="1.2" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.6"/>
        <circle cx="6.5" cy="6" r="1" fill="${strokeColor}"/>
        <circle cx="6.5" cy="12.5" r="1" fill="${strokeColor}"/>
        <circle cx="6.5" cy="18.7" r="1" fill="${strokeColor}"/>
      `;
      break;
    default: // standard switch
      inner = `
        <rect x="2.5" y="5" width="19" height="14" rx="2.2" fill="${fillSoft}" stroke="${strokeColor}" stroke-width="1.7"/>
        <path d="M6.5 9.5h11m0 0l-2.5-2m2.5 2l-2.5 2M17.5 14.5h-11m0 0l2.5-2m-2.5 2l2.5 2" stroke="${strokeColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      `;
  }

  return `<g transform="translate(${x}, ${y}) scale(${s})">${inner}</g>`;
}
