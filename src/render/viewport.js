/**
 * 交互式 SVG 画布缩放、平移与悬停链路高亮控制器
 */

export class ViewportController {
  constructor(containerEl, zoomLabelEl, tooltipEl) {
    this.container = containerEl;
    this.zoomLabel = zoomLabelEl;
    this.tooltip = tooltipEl;
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.svgW = 1460;
    this.svgH = 900;
    this.isPanning = false;
    this.startX = 0;
    this.startY = 0;
    this.nodeMap = new Map();

    this._bindEvents();
  }

  setLayout(layout) {
    this.svgW = layout.width;
    this.svgH = layout.height;
    this.nodeMap.clear();
    layout.nodes.forEach((n) => this.nodeMap.set(n.id, n));
    this._bindSvgHover();
    this._applyTransform();
  }

  fitToView() {
    const rect = this.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pad = 28;
    const sx = (rect.width - pad * 2) / this.svgW;
    const sy = (rect.height - pad * 2) / this.svgH;
    this.scale = Math.max(0.2, Math.min(1.25, Math.min(sx, sy)));
    this.tx = (rect.width - this.svgW * this.scale) / 2;
    this.ty = (rect.height - this.svgH * this.scale) / 2;
    this._applyTransform();
  }

  zoomBy(factor, clientX, clientY) {
    const rect = this.container.getBoundingClientRect();
    const cx = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const cy = clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const nextScale = Math.max(0.2, Math.min(3.5, this.scale * factor));
    const ratio = nextScale / this.scale;
    this.tx = cx - (cx - this.tx) * ratio;
    this.ty = cy - (cy - this.ty) * ratio;
    this.scale = nextScale;
    this._applyTransform();
  }

  resetZoom() {
    this.scale = 1;
    const rect = this.container.getBoundingClientRect();
    this.tx = (rect.width - this.svgW) / 2;
    this.ty = 16;
    this._applyTransform();
  }

  _applyTransform() {
    const svg = this.container.querySelector('svg');
    if (svg) {
      svg.style.transformOrigin = '0 0';
      svg.style.transform = `translate(${this.tx}px, ${this.ty}px) scale(${this.scale})`;
      svg.style.width = `${this.svgW}px`;
      svg.style.height = `${this.svgH}px`;
    }
    if (this.zoomLabel) {
      this.zoomLabel.textContent = `${Math.round(this.scale * 100)}%`;
    }
  }

  _bindEvents() {
    this.container.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      this.zoomBy(factor, e.clientX, e.clientY);
    }, { passive: false });

    this.container.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.isPanning = true;
      this.startX = e.clientX - this.tx;
      this.startY = e.clientY - this.ty;
      this.container.classList.add('panning');
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isPanning) {
        this.tx = e.clientX - this.startX;
        this.ty = e.clientY - this.startY;
        this._applyTransform();
      }
      if (this.tooltip.classList.contains('visible')) {
        const rect = this.container.getBoundingClientRect();
        const left = Math.min(rect.width - 310, Math.max(10, e.clientX - rect.left + 16));
        const top = Math.min(rect.height - 130, Math.max(10, e.clientY - rect.top + 16));
        this.tooltip.style.left = `${left}px`;
        this.tooltip.style.top = `${top}px`;
      }
    });

    window.addEventListener('mouseup', () => {
      this.isPanning = false;
      this.container.classList.remove('panning');
    });
  }

  _bindSvgHover() {
    const svg = this.container.querySelector('svg');
    if (!svg) return;

    const allNodes = svg.querySelectorAll('.topo-node');
    const allLinks = svg.querySelectorAll('.topo-link');

    allNodes.forEach((el) => {
      const nodeId = el.getAttribute('data-node-id');
      el.addEventListener('mouseenter', () => {
        const node = this.nodeMap.get(nodeId);
        if (!node) return;
        svg.classList.add('has-hover');

        const connectedIds = new Set([nodeId]);
        allLinks.forEach((lk) => {
          const rel = (lk.getAttribute('data-related') || '').split(',');
          if (rel.includes(nodeId)) {
            lk.classList.add('highlighted');
            lk.classList.remove('dimmed');
            rel.forEach((id) => connectedIds.add(id));
          } else {
            lk.classList.add('dimmed');
            lk.classList.remove('highlighted');
          }
        });

        allNodes.forEach((nd) => {
          const id = nd.getAttribute('data-node-id');
          if (connectedIds.has(id)) {
            nd.classList.remove('dimmed');
          } else {
            nd.classList.add('dimmed');
          }
        });

        // 显示详情浮窗
        if (node.tooltip) {
          this.tooltip.innerHTML = `
            <h4>${node.title}</h4>
            <div class="tt-row"><span>设备角色</span><strong>${node.tooltip.role || '-'}</strong></div>
            <div class="tt-row"><span>设备款型</span><strong>${node.tooltip.model || '-'}</strong></div>
            ${node.tooltip.count ? `<div class="tt-row"><span>规划数量</span><strong>${node.tooltip.count} 台</strong></div>` : ''}
            ${node.tooltip.detail ? `<div style="margin-top:5px;padding-top:5px;border-top:1px dashed var(--ui-border-soft);color:var(--ui-text-subtle);">${node.tooltip.detail}</div>` : ''}
          `;
          this.tooltip.classList.add('visible');
        }
      });

      el.addEventListener('mouseleave', () => {
        svg.classList.remove('has-hover');
        allNodes.forEach((nd) => nd.classList.remove('dimmed'));
        allLinks.forEach((lk) => lk.classList.remove('dimmed', 'highlighted'));
        this.tooltip.classList.remove('visible');
      });
    });
  }
}
