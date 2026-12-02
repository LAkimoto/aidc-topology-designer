/**
 * 纯离线 SVG 无损导出与 2x / 4x 超清 PNG 导出
 * 使用 UTF-8 安全的 Base64 Data URI 加载 SVG，彻底规避本地 file:// 协议下的 Blob CORS/Tainted Canvas 问题，
 * 并内置背景铺底、最大分辨率保护及 toDataURL 双保险回退。
 */

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function downloadDataUrl(dataUrl, filename) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function safeFileName(title, ext) {
  const clean = String(title || 'aidc-topology')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .slice(0, 60);
  return `${clean}.${ext}`;
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function exportSVGFile(svgMarkup, title) {
  const fullSvg = `<?xml version="1.0" encoding="UTF-8"?>\n${svgMarkup.trim()}`;
  const blob = new Blob([fullSvg], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, safeFileName(title, 'svg'));
}

export function exportPNGFile(svgMarkup, width, height, title, scale = 2, bgColor = '#ffffff') {
  return new Promise((resolve, reject) => {
    // 防止超大画布在 4x 下超出浏览器 Canvas 单边纹理上限导致静默失败
    const maxEdge = 6400;
    const safeScale = Math.min(scale, maxEdge / Math.max(width, height));
    const outW = Math.round(width * safeScale);
    const outH = Math.round(height * safeScale);

    // 使用 Base64 Data URI 替代 Blob URL，确保 file:// 离线环境零 Tainted Canvas 报错
    const cleanSvg = svgMarkup.trim();
    const dataUri = `data:image/svg+xml;base64,${utf8ToBase64(cleanSvg)}`;

    const img = new Image();
    img.decoding = 'async';

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('无法初始化 Canvas 2D 上下文'));
          return;
        }
        // 先铺主题底色，防止某些图片查看器透明底显示发黑
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, outW, outH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, outW, outH);

        const filename = safeFileName(`${title}_${scale}x`, 'png');
        if (typeof canvas.toBlob === 'function') {
          canvas.toBlob((blob) => {
            if (blob) {
              downloadBlob(blob, filename);
              resolve();
            } else {
              // 自动回退到 toDataURL
              try {
                downloadDataUrl(canvas.toDataURL('image/png'), filename);
                resolve();
              } catch (e2) {
                reject(new Error('PNG 编码失败：' + e2.message));
              }
            }
          }, 'image/png');
        } else {
          downloadDataUrl(canvas.toDataURL('image/png'), filename);
          resolve();
        }
      } catch (err) {
        reject(new Error('PNG 渲染失败：' + (err?.message || String(err))));
      }
    };

    img.onerror = () => {
      reject(new Error('SVG 光栅化加载失败，请检查标题或型号中是否包含异常控制字符'));
    };

    img.src = dataUri;
  });
}
