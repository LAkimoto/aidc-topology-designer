/**
 * AIDC 智算数据中心交换机组网拓扑生成工具 - 主交互控制器
 */

import { SERVER_TEMPLATES, SWITCH_PRESETS, CATEGORY_META } from './data/device-catalog.js';
import { PRESET_SCENARIOS, cloneConfig } from './data/presets.js';
import { validateAndSummarize, autoBalanceSwitches } from './engine/validator.js';
import { buildTopologyLayout } from './engine/layout-engine.js';
import { renderTopologySVG } from './render/svg-renderer.js';
import { ViewportController } from './render/viewport.js';
import { exportSVGFile, exportPNGFile } from './export/export-image.js';
import { exportDrawioFile } from './export/export-drawio.js';
import { exportConfigJSON, exportBomCSV } from './export/export-bom.js';

function normalizeConfig(cfg) {
  cfg.projectMeta = cfg.projectMeta || {};
  cfg.visiblePlanes = Object.assign({ core: true, param: true, data: true, biz: true, mgmt: true }, cfg.visiblePlanes || {});
  cfg.architecturePolicy = Object.assign({
    paramPlaneTopology: 'rail_optimized_2tier',
    railsCount: 8,
    podSize: 64,
    paramStorageMode: 'dedicated',
    storagePlaneMode: 'dedicated',
    autoHideEmptyDataPlane: true,
    coreRedundancy: 'mlag',
    enableWanZone: true
  }, cfg.architecturePolicy || {});

  cfg.networkDevices = cfg.networkDevices || {};
  cfg.networkDevices.paramPlane = cfg.networkDevices.paramPlane || {};
  const leafSpeed = Number(cfg.networkDevices.paramPlane.leaf?.speedGbps) || 400;
  cfg.networkDevices.paramPlane.storageLeaf = Object.assign({
    enabled: false,
    model: `32×${leafSpeed}GE 无损存储接入交换机`,
    count: 0,
    downlinkPorts: 16,
    uplinkPorts: 16,
    speedGbps: leafSpeed,
    mlag: true
  }, cfg.networkDevices.paramPlane.storageLeaf || {});

  return cfg;
}

let state = normalizeConfig(cloneConfig(PRESET_SCENARIOS.medium_512gpu.config));
let latestSummary = null;
let latestLayout = null;
let latestSvgMarkup = '';

const $ = (id) => document.getElementById(id);

const viewport = new ViewportController($('canvasContainer'), $('zoomLabel'), $('nodeTooltip'));

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function escAttr(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function applyTheme() {
  const theme = state.projectMeta.theme || 'light';
  document.documentElement.setAttribute('data-theme', theme);
  $('btnToggleTheme').textContent = theme === 'dark' ? '☀ 浅色标书' : '🌙 深色大屏';
}

/**
 * 仅刷新拓扑图、状态徽标与底部 BOM（不销毁正在输入的左侧表单 DOM）
 */
function renderGraphAndMetrics(fitView = false) {
  applyTheme();
  latestSummary = validateAndSummarize(state);
  latestLayout = buildTopologyLayout(state, latestSummary);
  latestSvgMarkup = renderTopologySVG(latestLayout, state, latestSummary);

  $('svgMount').innerHTML = latestSvgMarkup;
  viewport.setLayout(latestLayout);
  if (fitView) {
    requestAnimationFrame(() => viewport.fitToView());
  }

  // 更新左侧五平面状态徽标
  ['core', 'param', 'data', 'biz', 'mgmt'].forEach((k) => {
    const badge = document.getElementById(`statusBadge_${k}`);
    if (!badge) return;
    const st = latestSummary.planeStatus[k];
    badge.className = `status-badge status-${st.state}`;
    badge.textContent = st.summary;
  });

  renderBottomDrawer();
}

/**
 * 渲染底部端口校验告警与设备/光模块 BOM 抽屉
 */
function renderBottomDrawer() {
  const s = latestSummary;
  const errCount = s.alerts.filter((a) => a.level === 'err').length;
  const warnCount = s.alerts.filter((a) => a.level === 'warn').length;

  $('drawerSummaryPills').innerHTML = `
    <span class="status-badge ${errCount > 0 ? 'status-err' : warnCount > 0 ? 'status-warn' : 'status-ok'}">
      ${errCount > 0 ? `✖ ${errCount} 项端口缺口` : warnCount > 0 ? `⚠ ${warnCount} 项架构建议` : '✔ 全网端口校验通过'}
    </span>
    <span style="font-size:12px;color:var(--ui-text-muted);">服务器 <strong>${s.totals.servers}</strong> 台 (${s.totals.gpuCards}卡)</span>
    <span style="font-size:12px;color:var(--ui-text-muted);">交换机 <strong>${s.totals.switches}</strong> 台</span>
    <span style="font-size:12px;color:var(--ui-text-muted);">参数面收敛比 <strong>${s.planeStatus.param.ratio}</strong></span>
    <span style="font-size:12px;color:var(--ui-text-muted);">预估链路 <strong>${s.totals.totalLinks}</strong> 条</span>
  `;

  const alertsHtml = s.alerts.map((a) => `
    <div class="alert-item ${a.level}">
      <strong>[${a.plane}]</strong>
      <span>${a.message}</span>
    </div>
  `).join('');

  const bomRows = s.deviceBom.map((item) => `
    <tr>
      <td>${item.domain}</td>
      <td><strong>${item.role}</strong></td>
      <td>${item.model}</td>
      <td><strong>${item.count}</strong></td>
      <td style="color:var(--ui-text-subtle);">${item.note}</td>
    </tr>
  `).join('');

  const cableRows = s.cableBom.map((c) => `
    <tr>
      <td>${c.plane}</td>
      <td><strong>${c.speedGbps}GE</strong></td>
      <td>${c.links} 条</td>
      <td>${c.speedGbps >= 10 ? `${c.transceivers} 只` : '-'}</td>
      <td style="color:var(--ui-text-subtle);">${c.media}</td>
    </tr>
  `).join('');

  $('drawerBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:8px;">
      <div style="font-weight:700;font-size:12px;">端口容量与架构合规校验结果</div>
      <div class="alert-list">${alertsHtml}</div>
      <div style="font-weight:700;font-size:12px;margin-top:4px;">光模块与高速线缆预估（BOM）</div>
      <table class="data-table">
        <thead><tr><th>所属平面</th><th>速率</th><th>链路数</th><th>光模块</th><th>推荐介质</th></tr></thead>
        <tbody>${cableRows}</tbody>
      </table>
    </div>
    <div>
      <div style="font-weight:700;font-size:12px;margin-bottom:6px;">全网硬件设备汇总清单</div>
      <table class="data-table">
        <thead><tr><th>架构域</th><th>角色</th><th>款型规格</th><th>数量</th><th>关键参数</th></tr></thead>
        <tbody>${bomRows}</tbody>
      </table>
    </div>
  `;
}

/**
 * 渲染 Tab 1：服务器与存储节点列表
 */
function renderServerList() {
  const container = $('serverListContainer');
  container.innerHTML = state.servers.map((srv, idx) => {
    const isParamSto = srv.category === 'param_storage';
    const badgeColor = isParamSto ? 'var(--plane-param-sto)' : 'var(--ui-accent)';
    return `
    <div class="server-item" data-srv-idx="${idx}" ${isParamSto ? 'style="border-color:var(--plane-param-sto-border);"' : ''}>
      <div class="server-item-head">
        <span style="font-weight:700;font-size:12px;color:${badgeColor};">${CATEGORY_META[srv.category]?.short || '节点组'}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <label style="font-size:11px;color:var(--ui-text-subtle);">数量</label>
          <input type="number" min="0" max="4096" value="${srv.count}" data-srv-field="count" style="width:72px;font-weight:700;" />
          <button class="btn btn-sm btn-danger-ghost" data-del-srv="${idx}" title="移除该节点组">✕</button>
        </div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label>节点名称</label>
          <input type="text" value="${escAttr(srv.name)}" data-srv-field="name" />
        </div>
        <div class="field">
          <label>节点分类</label>
          <select data-srv-field="category">
            <option value="gpu_server" ${srv.category === 'gpu_server' ? 'selected' : ''}>AI GPU 算力节点</option>
            <option value="param_storage" ${srv.category === 'param_storage' ? 'selected' : ''}>高性能入参存储节点</option>
            <option value="cpu_server" ${srv.category === 'cpu_server' ? 'selected' : ''}>通用 CPU 节点</option>
            <option value="storage_node" ${srv.category === 'storage_node' ? 'selected' : ''}>数据面存储节点</option>
            <option value="ops_node" ${srv.category === 'ops_node' ? 'selected' : ''}>运维管控节点</option>
          </select>
        </div>
        <div class="field full">
          <label>款型规格（支持自由填写厂商型号）</label>
          <input type="text" value="${escAttr(srv.model)}" data-srv-field="model" />
        </div>
      </div>
      <div class="nic-strip">
        <div class="nic-cell ${isParamSto ? 'param-sto' : 'param'}">
          <div class="nic-title">${isParamSto ? '入参 RDMA 网卡（口数 × 速率）' : '参数面网卡（口数 × 速率）'}</div>
          <div class="nic-pair">
            <input type="number" min="0" max="32" value="${srv.nics?.param?.ports ?? 0}" data-nic="param.ports" title="端口数" />
            <span>口 ×</span>
            <input type="number" min="0" max="800" value="${srv.nics?.param?.speedGbps ?? 0}" data-nic="param.speedGbps" title="单口速率(Gbps)" />
            <span>G</span>
          </div>
        </div>
        <div class="nic-cell data">
          <div class="nic-title">数据面网卡（口数 × 速率）</div>
          <div class="nic-pair">
            <input type="number" min="0" max="16" value="${srv.nics?.data?.ports ?? 0}" data-nic="data.ports" title="端口数" />
            <span>口 ×</span>
            <input type="number" min="0" max="800" value="${srv.nics?.data?.speedGbps ?? 0}" data-nic="data.speedGbps" title="单口速率(Gbps)" />
            <span>G</span>
          </div>
        </div>
        <div class="nic-cell biz">
          <div class="nic-title">业务面网卡（口数 × 速率）</div>
          <div class="nic-pair">
            <input type="number" min="0" max="16" value="${srv.nics?.biz?.ports ?? 0}" data-nic="biz.ports" title="端口数" />
            <span>口 ×</span>
            <input type="number" min="0" max="400" value="${srv.nics?.biz?.speedGbps ?? 0}" data-nic="biz.speedGbps" title="单口速率(Gbps)" />
            <span>G</span>
          </div>
        </div>
        <div class="nic-cell mgmt">
          <div class="nic-title">带外管理 BMC（电口）</div>
          <div class="nic-pair">
            <input type="number" min="0" max="4" value="${srv.nics?.mgmt?.ports ?? 1}" data-nic="mgmt.ports" title="BMC 端口数" />
            <span>口 × 1GE</span>
          </div>
        </div>
      </div>
    </div>
  `;
  }).join('');

  container.querySelectorAll('.server-item').forEach((card) => {
    const idx = Number(card.getAttribute('data-srv-idx'));
    card.querySelectorAll('[data-srv-field]').forEach((input) => {
      const evt = input.tagName === 'SELECT' ? 'change' : 'input';
      input.addEventListener(evt, () => {
        const f = input.getAttribute('data-srv-field');
        state.servers[idx][f] = input.type === 'number' ? Number(input.value) : input.value;
        if (f === 'category') {
          renderServerList();
        }
        renderGraphAndMetrics(false);
      });
    });
    card.querySelectorAll('[data-nic]').forEach((input) => {
      input.addEventListener('input', () => {
        const [plane, prop] = input.getAttribute('data-nic').split('.');
        state.servers[idx].nics[plane][prop] = Number(input.value);
        renderGraphAndMetrics(false);
      });
    });
  });

  container.querySelectorAll('[data-del-srv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-del-srv'));
      state.servers.splice(idx, 1);
      renderServerList();
      renderGraphAndMetrics(false);
    });
  });
}

function presetOptions(list) {
  return `<option value="">-- 套用预设交换机款型 --</option>` +
    list.map((p, i) => `<option value="${i}">${p.label}</option>`).join('');
}

/**
 * 渲染 Tab 2：五大网络平面交换机配置
 */
function renderSwitchConfig() {
  const net = state.networkDevices;
  const policy = state.architecturePolicy;
  const container = $('switchConfigContainer');

  container.innerHTML = `
    <!-- 1. 核心汇聚与外网出口 -->
    <div class="card">
      <div class="card-header" data-collapse>
        <div class="card-title"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:var(--plane-core);"></span>一、核心汇聚与外网出口</div>
        <span class="status-badge status-ok" id="statusBadge_core"></span>
      </div>
      <div class="card-body">
        <div class="field">
          <label>外网 / 专线接入描述</label>
          <input type="text" value="${escAttr(net.wanAndCore.wanType)}" data-net="wanAndCore.wanType" />
        </div>
        <div class="form-grid">
          <label class="checkbox-row"><input type="checkbox" ${net.wanAndCore.routers.enabled ? 'checked' : ''} data-net-bool="wanAndCore.routers.enabled" /> 启用出口路由器</label>
          <div class="field"><label>路由器数量</label><input type="number" min="0" value="${net.wanAndCore.routers.count}" data-net-num="wanAndCore.routers.count" /></div>
          <label class="checkbox-row"><input type="checkbox" ${net.wanAndCore.firewalls.enabled ? 'checked' : ''} data-net-bool="wanAndCore.firewalls.enabled" /> 启用安全防火墙</label>
          <div class="field"><label>防火墙数量</label><input type="number" min="0" value="${net.wanAndCore.firewalls.count}" data-net-num="wanAndCore.firewalls.count" /></div>
          <label class="checkbox-row"><input type="checkbox" ${net.wanAndCore.loadBalancers.enabled ? 'checked' : ''} data-net-bool="wanAndCore.loadBalancers.enabled" /> 启用旁挂 LB</label>
          <div class="field"><label>LB 数量</label><input type="number" min="0" value="${net.wanAndCore.loadBalancers.count}" data-net-num="wanAndCore.loadBalancers.count" /></div>
        </div>
        <div class="field">
          <label>核心交换机款型</label>
          <select data-apply-preset="core">${presetOptions(SWITCH_PRESETS.core)}</select>
          <input type="text" value="${escAttr(net.wanAndCore.coreSwitches.model)}" data-net="wanAndCore.coreSwitches.model" />
        </div>
        <div class="form-grid-3">
          <div class="field"><label>核心台数</label><input type="number" min="0" value="${net.wanAndCore.coreSwitches.count}" data-net-num="wanAndCore.coreSwitches.count" /></div>
          <div class="field"><label>单台下行口</label><input type="number" min="1" value="${net.wanAndCore.coreSwitches.downlinkPorts}" data-net-num="wanAndCore.coreSwitches.downlinkPorts" /></div>
          <div class="field"><label>速率(G)</label><input type="number" min="10" value="${net.wanAndCore.coreSwitches.downlinkSpeed}" data-net-num="wanAndCore.coreSwitches.downlinkSpeed" /></div>
        </div>
      </div>
    </div>

    <!-- 2. 参数面交换机 -->
    <div class="card">
      <div class="card-header" data-collapse>
        <div class="card-title"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:var(--plane-param);"></span>二、参数面（RDMA 计算与入参存储网）</div>
        <span class="status-badge status-ok" id="statusBadge_param"></span>
      </div>
      <div class="card-body">
        <div class="field">
          <label>存储入参接入模式</label>
          <select id="paramStorageModeSelect">
            <option value="dedicated" ${policy.paramStorageMode !== 'shared' ? 'selected' : ''}>独立参数面存储 Leaf 分池 (Param-Sto-Leaf，推荐)</option>
            <option value="shared" ${policy.paramStorageMode === 'shared' ? 'selected' : ''}>与计算 Leaf 混插合用</option>
          </select>
        </div>
        <div class="field">
          <label>快速套用参数面交换机款型</label>
          <select data-apply-preset="param">${presetOptions(SWITCH_PRESETS.param)}</select>
        </div>
        ${policy.paramPlaneTopology === 'rail_optimized_3tier' ? `
          <div class="form-grid-3">
            <div class="field"><label>Core 台数</label><input type="number" min="0" value="${net.paramPlane.core.count}" data-net-num="paramPlane.core.count" /></div>
            <div class="field"><label>单台口数</label><input type="number" min="1" value="${net.paramPlane.core.ports}" data-net-num="paramPlane.core.ports" /></div>
            <div class="field"><label>速率(G)</label><input type="number" min="100" value="${net.paramPlane.core.speedGbps}" data-net-num="paramPlane.core.speedGbps" /></div>
          </div>
        ` : ''}
        <div class="field">
          <label>Spine 交换机款型</label>
          <input type="text" value="${escAttr(net.paramPlane.spine.model)}" data-net="paramPlane.spine.model" />
        </div>
        <div class="form-grid-3">
          <div class="field"><label>Spine 台数</label><input type="number" min="0" value="${net.paramPlane.spine.count}" data-net-num="paramPlane.spine.count" /></div>
          <div class="field"><label>总端口数</label><input type="number" min="1" value="${net.paramPlane.spine.ports}" data-net-num="paramPlane.spine.ports" /></div>
          <div class="field"><label>速率(G)</label><input type="number" min="100" value="${net.paramPlane.spine.speedGbps}" data-net-num="paramPlane.spine.speedGbps" /></div>
        </div>
        <div class="field">
          <label>计算 Leaf 交换机款型</label>
          <input type="text" value="${escAttr(net.paramPlane.leaf.model)}" data-net="paramPlane.leaf.model" />
        </div>
        <div class="form-grid-3">
          <div class="field"><label>计算 Leaf 台数</label><input type="number" min="0" value="${net.paramPlane.leaf.count}" data-net-num="paramPlane.leaf.count" /></div>
          <div class="field"><label>下行口数</label><input type="number" min="1" value="${net.paramPlane.leaf.downlinkPorts}" data-net-num="paramPlane.leaf.downlinkPorts" /></div>
          <div class="field"><label>上行口数</label><input type="number" min="0" value="${net.paramPlane.leaf.uplinkPorts}" data-net-num="paramPlane.leaf.uplinkPorts" /></div>
        </div>
        ${policy.paramStorageMode !== 'shared' ? `
          <div class="subpool-box">
            <div class="subpool-title">
              <span>参数面存储 Leaf (Param-Sto-Leaf)</span>
              <span style="font-size:10.5px;font-weight:500;">独立入参子池</span>
            </div>
            <div class="field">
              <label>独立套用入参存储 Leaf 款型</label>
              <select data-apply-preset="paramStoLeaf">${presetOptions(SWITCH_PRESETS.param)}</select>
              <input type="text" value="${escAttr(net.paramPlane.storageLeaf.model)}" data-net="paramPlane.storageLeaf.model" />
            </div>
            <div class="form-grid-3">
              <div class="field"><label>存储 Leaf 台数</label><input type="number" min="0" value="${net.paramPlane.storageLeaf.count}" data-net-num="paramPlane.storageLeaf.count" /></div>
              <div class="field"><label>下行口数</label><input type="number" min="1" value="${net.paramPlane.storageLeaf.downlinkPorts}" data-net-num="paramPlane.storageLeaf.downlinkPorts" /></div>
              <div class="field"><label>上行口数</label><input type="number" min="0" value="${net.paramPlane.storageLeaf.uplinkPorts}" data-net-num="paramPlane.storageLeaf.uplinkPorts" /></div>
            </div>
            <div class="form-grid">
              <div class="field"><label>端口速率(G)</label><input type="number" min="100" value="${net.paramPlane.storageLeaf.speedGbps}" data-net-num="paramPlane.storageLeaf.speedGbps" /></div>
              <label class="checkbox-row" style="align-self:end;padding-bottom:6px;"><input type="checkbox" ${net.paramPlane.storageLeaf.mlag !== false ? 'checked' : ''} data-net-bool="paramPlane.storageLeaf.mlag" /> M-LAG 双归标识</label>
            </div>
          </div>
        ` : '<div style="font-size:11.5px;color:var(--ui-text-subtle);">当前已设为与计算 Leaf 混插合用模式，入参存储端口合并计入计算 Leaf 下行口核算。</div>'}
      </div>
    </div>

    <!-- 3. 数据面（存储网） -->
    <div class="card">
      <div class="card-header" data-collapse>
        <div class="card-title"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:var(--plane-data);"></span>三、数据面（高速存储网）</div>
        <span class="status-badge status-ok" id="statusBadge_data"></span>
      </div>
      <div class="card-body">
        <div class="field">
          <label>存储网架构形态</label>
          <select id="storagePlaneModeSelect">
            <option value="dedicated" ${policy.storagePlaneMode === 'dedicated' ? 'selected' : ''}>独立二层存储网 (Spine-Leaf)</option>
            <option value="single_tier" ${policy.storagePlaneMode === 'single_tier' ? 'selected' : ''}>独立单层存储交换机 (M-LAG/直连)</option>
            <option value="converged" ${policy.storagePlaneMode === 'converged' ? 'selected' : ''}>与业务面融合部署</option>
            <option value="none" ${policy.storagePlaneMode === 'none' ? 'selected' : ''}>不建独立数据面（全量存储入参）</option>
          </select>
        </div>
        ${policy.storagePlaneMode !== 'converged' && policy.storagePlaneMode !== 'none' ? `
          <div class="field">
            <label>快速套用存储交换机款型</label>
            <select data-apply-preset="data">${presetOptions(SWITCH_PRESETS.data)}</select>
          </div>
          ${policy.storagePlaneMode === 'dedicated' ? `
            <div class="form-grid-3">
              <div class="field"><label>Spine 台数</label><input type="number" min="0" value="${net.dataPlane.spine.count}" data-net-num="dataPlane.spine.count" /></div>
              <div class="field"><label>总端口数</label><input type="number" min="1" value="${net.dataPlane.spine.ports}" data-net-num="dataPlane.spine.ports" /></div>
              <div class="field"><label>速率(G)</label><input type="number" min="25" value="${net.dataPlane.spine.speedGbps}" data-net-num="dataPlane.spine.speedGbps" /></div>
            </div>
          ` : ''}
          <div class="field">
            <label>存储 Leaf 交换机款型</label>
            <input type="text" value="${escAttr(net.dataPlane.leaf.model)}" data-net="dataPlane.leaf.model" />
          </div>
          <div class="form-grid-3">
            <div class="field"><label>Leaf 台数</label><input type="number" min="0" value="${net.dataPlane.leaf.count}" data-net-num="dataPlane.leaf.count" /></div>
            <div class="field"><label>下行口数</label><input type="number" min="1" value="${net.dataPlane.leaf.downlinkPorts}" data-net-num="dataPlane.leaf.downlinkPorts" /></div>
            <div class="field"><label>速率(G)</label><input type="number" min="25" value="${net.dataPlane.leaf.speedGbps}" data-net-num="dataPlane.leaf.speedGbps" /></div>
          </div>
        ` : policy.storagePlaneMode === 'none'
          ? '<div style="font-size:11.5px;color:var(--plane-param-sto);">当前已设为全量存储入参模式，不建设独立数据面，画布自动收起数据面泳道。</div>'
          : '<div style="font-size:11.5px;color:var(--ui-text-subtle);">当前已切换为业务与存储融合模式，存储口自动计入业务面 ToR 核算。</div>'}
      </div>
    </div>

    <!-- 4. 业务面交换机 -->
    <div class="card">
      <div class="card-header" data-collapse>
        <div class="card-title"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:var(--plane-biz);"></span>四、业务面（前端业务网）</div>
        <span class="status-badge status-ok" id="statusBadge_biz"></span>
      </div>
      <div class="card-body">
        <div class="form-grid">
          <label class="checkbox-row"><input type="checkbox" ${net.bizPlane.agg.enabled ? 'checked' : ''} data-net-bool="bizPlane.agg.enabled" /> 启用业务汇聚层</label>
          <div class="field"><label>汇聚台数</label><input type="number" min="0" value="${net.bizPlane.agg.count}" data-net-num="bizPlane.agg.count" /></div>
        </div>
        <div class="field">
          <label>业务接入 ToR 款型</label>
          <select data-apply-preset="bizLeaf">${presetOptions(SWITCH_PRESETS.bizLeaf)}</select>
          <input type="text" value="${escAttr(net.bizPlane.leaf.model)}" data-net="bizPlane.leaf.model" />
        </div>
        <div class="form-grid-3">
          <div class="field"><label>ToR 台数</label><input type="number" min="0" value="${net.bizPlane.leaf.count}" data-net-num="bizPlane.leaf.count" /></div>
          <div class="field"><label>下行口数</label><input type="number" min="1" value="${net.bizPlane.leaf.downlinkPorts}" data-net-num="bizPlane.leaf.downlinkPorts" /></div>
          <div class="field"><label>上行口数</label><input type="number" min="1" value="${net.bizPlane.leaf.uplinkPorts}" data-net-num="bizPlane.leaf.uplinkPorts" /></div>
        </div>
      </div>
    </div>

    <!-- 5. 管理面（带外 OOB） -->
    <div class="card">
      <div class="card-header" data-collapse>
        <div class="card-title"><span class="dot" style="width:8px;height:8px;border-radius:50%;background:var(--plane-mgmt);"></span>五、管理面（带外 OOB 网）</div>
        <span class="status-badge status-ok" id="statusBadge_mgmt"></span>
      </div>
      <div class="card-body">
        <div class="form-grid">
          <label class="checkbox-row"><input type="checkbox" ${net.mgmtPlane.agg.enabled ? 'checked' : ''} data-net-bool="mgmtPlane.agg.enabled" /> 启用管理汇聚层</label>
          <div class="field"><label>汇聚台数</label><input type="number" min="0" value="${net.mgmtPlane.agg.count}" data-net-num="mgmtPlane.agg.count" /></div>
        </div>
        <div class="field">
          <label>带外 OOB ToR 款型</label>
          <select data-apply-preset="mgmtLeaf">${presetOptions(SWITCH_PRESETS.mgmtLeaf)}</select>
          <input type="text" value="${escAttr(net.mgmtPlane.leaf.model)}" data-net="mgmtPlane.leaf.model" />
        </div>
        <div class="form-grid-3">
          <div class="field"><label>OOB 台数</label><input type="number" min="0" value="${net.mgmtPlane.leaf.count}" data-net-num="mgmtPlane.leaf.count" /></div>
          <div class="field"><label>1GE口数</label><input type="number" min="1" value="${net.mgmtPlane.leaf.downlinkPorts}" data-net-num="mgmtPlane.leaf.downlinkPorts" /></div>
          <div class="field"><label>上联口数</label><input type="number" min="1" value="${net.mgmtPlane.leaf.uplinkPorts}" data-net-num="mgmtPlane.leaf.uplinkPorts" /></div>
        </div>
      </div>
    </div>
  `;

  function setByPath(root, path, val) {
    const parts = path.split('.');
    let obj = root;
    for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
    obj[parts[parts.length - 1]] = val;
  }

  container.querySelectorAll('[data-collapse]').forEach((hdr) => {
    hdr.addEventListener('click', () => hdr.parentElement.classList.toggle('collapsed'));
  });

  container.querySelectorAll('[data-net]').forEach((el) => {
    el.addEventListener('input', () => {
      setByPath(state.networkDevices, el.getAttribute('data-net'), el.value);
      renderGraphAndMetrics(false);
    });
  });

  container.querySelectorAll('[data-net-num]').forEach((el) => {
    el.addEventListener('input', () => {
      setByPath(state.networkDevices, el.getAttribute('data-net-num'), Number(el.value));
      renderGraphAndMetrics(false);
    });
  });

  container.querySelectorAll('[data-net-bool]').forEach((el) => {
    el.addEventListener('change', () => {
      setByPath(state.networkDevices, el.getAttribute('data-net-bool'), el.checked);
      renderGraphAndMetrics(false);
    });
  });

  const paramStoSel = $('paramStorageModeSelect');
  if (paramStoSel) {
    paramStoSel.addEventListener('change', () => {
      state.architecturePolicy.paramStorageMode = paramStoSel.value;
      renderSwitchConfig();
      renderGraphAndMetrics(false);
    });
  }

  const stoSel = $('storagePlaneModeSelect');
  if (stoSel) {
    stoSel.addEventListener('change', () => {
      state.architecturePolicy.storagePlaneMode = stoSel.value;
      renderSwitchConfig();
      renderGraphAndMetrics(false);
    });
  }

  // 快速套用交换机预设款型
  container.querySelectorAll('[data-apply-preset]').forEach((sel) => {
    sel.addEventListener('change', () => {
      if (sel.value === '') return;
      const type = sel.getAttribute('data-apply-preset');
      const presetList = type === 'paramStoLeaf' ? SWITCH_PRESETS.param : SWITCH_PRESETS[type];
      const preset = presetList?.[Number(sel.value)];
      if (!preset) return;
      if (type === 'param') {
        Object.assign(state.networkDevices.paramPlane.spine, { model: preset.model, ports: preset.ports, speedGbps: preset.speedGbps });
        Object.assign(state.networkDevices.paramPlane.leaf, { model: preset.model, downlinkPorts: preset.downlinkPorts, uplinkPorts: preset.uplinkPorts, speedGbps: preset.speedGbps });
      } else if (type === 'paramStoLeaf') {
        Object.assign(state.networkDevices.paramPlane.storageLeaf, { model: preset.model, downlinkPorts: preset.downlinkPorts, uplinkPorts: preset.uplinkPorts, speedGbps: preset.speedGbps });
      } else if (type === 'data') {
        Object.assign(state.networkDevices.dataPlane.spine, { model: preset.model, ports: preset.ports, speedGbps: preset.speedGbps });
        Object.assign(state.networkDevices.dataPlane.leaf, { model: preset.model, downlinkPorts: preset.downlinkPorts, uplinkPorts: preset.uplinkPorts, speedGbps: preset.speedGbps });
      } else if (type === 'bizLeaf') {
        Object.assign(state.networkDevices.bizPlane.leaf, preset);
      } else if (type === 'mgmtLeaf') {
        Object.assign(state.networkDevices.mgmtPlane.leaf, preset);
      } else if (type === 'core') {
        Object.assign(state.networkDevices.wanAndCore.coreSwitches, preset);
      }
      renderSwitchConfig();
      renderGraphAndMetrics(false);
      showToast(`已套用款型：${preset.label}`);
    });
  });
}

/**
 * 渲染 Tab 3：全局架构策略与图纸样式
 */
function renderPolicyConfig() {
  const meta = state.projectMeta;
  const policy = state.architecturePolicy;
  const container = $('policyConfigContainer');

  container.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">图纸标题栏信息</div></div>
      <div class="card-body">
        <div class="field">
          <label>主标题</label>
          <input type="text" value="${escAttr(meta.title)}" id="polTitle" />
        </div>
        <div class="field">
          <label>副标题 / 架构说明</label>
          <input type="text" value="${escAttr(meta.subtitle)}" id="polSubtitle" />
        </div>
        <div class="field">
          <label>图纸版本号</label>
          <input type="text" value="${escAttr(meta.version)}" id="polVersion" />
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">参数面与拓扑路由风格</div></div>
      <div class="card-body">
        <div class="field">
          <label>参数面组网层级</label>
          <select id="polParamTopo">
            <option value="rail_optimized_2tier" ${policy.paramPlaneTopology === 'rail_optimized_2tier' ? 'selected' : ''}>二层 Spine-Leaf（Rail-Optimized 轨优化）</option>
            <option value="standard_2tier" ${policy.paramPlaneTopology === 'standard_2tier' ? 'selected' : ''}>二层标准 Spine-Leaf</option>
            <option value="rail_optimized_3tier" ${policy.paramPlaneTopology === 'rail_optimized_3tier' ? 'selected' : ''}>三层 Core-Spine-Leaf（超大规模多Pod）</option>
          </select>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Rail 轨数 (典型为 8)</label>
            <input type="number" min="2" max="16" value="${policy.railsCount || 8}" id="polRails" />
          </div>
          <div class="field">
            <label>核心冗余模式</label>
            <select id="polCoreRed">
              <option value="mlag" ${policy.coreRedundancy === 'mlag' ? 'selected' : ''}>M-LAG 双活</option>
              <option value="stack" ${policy.coreRedundancy === 'stack' ? 'selected' : ''}>CSS / IRF 堆叠</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>Spine-Leaf 层间连线风格</label>
          <select id="polLinkStyle">
            <option value="clos" ${meta.linkStyle === 'clos' ? 'selected' : ''}>Clos 对称交叉直线束（推荐）</option>
            <option value="bus" ${meta.linkStyle === 'bus' ? 'selected' : ''}>正交水平汇流母线（极简）</option>
          </select>
        </div>
        <div class="field">
          <label>管理面连线防杂乱模式</label>
          <select id="polMgmtStyle">
            <option value="bus_dashed" ${meta.mgmtLinkStyle === 'bus_dashed' ? 'selected' : ''}>完整正交虚线母线接入</option>
            <option value="badge" ${meta.mgmtLinkStyle === 'badge' ? 'selected' : ''}>轻量化 OOB 徽标引用（主画面最清爽）</option>
          </select>
        </div>
        <label class="checkbox-row"><input type="checkbox" ${meta.showLinkLabels !== false ? 'checked' : ''} id="polShowLabels" /> 显示链路速率与端口标签</label>
        <label class="checkbox-row"><input type="checkbox" ${policy.autoHideEmptyDataPlane !== false ? 'checked' : ''} id="polAutoHideData" /> 当数据面端口需求为 0 时自动收起数据面泳道</label>
      </div>
    </div>
  `;

  $('polTitle').addEventListener('input', (e) => { state.projectMeta.title = e.target.value; renderGraphAndMetrics(false); });
  $('polSubtitle').addEventListener('input', (e) => { state.projectMeta.subtitle = e.target.value; renderGraphAndMetrics(false); });
  $('polVersion').addEventListener('input', (e) => { state.projectMeta.version = e.target.value; renderGraphAndMetrics(false); });
  $('polParamTopo').addEventListener('change', (e) => {
    state.architecturePolicy.paramPlaneTopology = e.target.value;
    state.networkDevices.paramPlane.core.enabled = e.target.value === 'rail_optimized_3tier';
    if (e.target.value === 'rail_optimized_3tier' && state.networkDevices.paramPlane.core.count === 0) {
      state.networkDevices.paramPlane.core.count = 8;
    }
    renderSwitchConfig();
    renderGraphAndMetrics(false);
  });
  $('polRails').addEventListener('input', (e) => { state.architecturePolicy.railsCount = Number(e.target.value); renderGraphAndMetrics(false); });
  $('polCoreRed').addEventListener('change', (e) => { state.architecturePolicy.coreRedundancy = e.target.value; renderGraphAndMetrics(false); });
  $('polLinkStyle').addEventListener('change', (e) => { state.projectMeta.linkStyle = e.target.value; renderGraphAndMetrics(false); });
  $('polMgmtStyle').addEventListener('change', (e) => { state.projectMeta.mgmtLinkStyle = e.target.value; renderGraphAndMetrics(false); });
  $('polShowLabels').addEventListener('change', (e) => { state.projectMeta.showLinkLabels = e.target.checked; renderGraphAndMetrics(false); });
  $('polAutoHideData').addEventListener('change', (e) => { state.architecturePolicy.autoHideEmptyDataPlane = e.target.checked; renderGraphAndMetrics(false); });
}

function syncToolbarControls() {
  document.querySelectorAll('#displayModeSeg button').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-mode') === state.projectMeta.displayMode);
  });
  document.querySelectorAll('#planeToggles .plane-chip').forEach((btn) => {
    const p = btn.getAttribute('data-plane');
    btn.classList.toggle('active', state.visiblePlanes[p] !== false);
  });
}

function fullRefresh(fitView = true) {
  syncToolbarControls();
  renderServerList();
  renderSwitchConfig();
  renderPolicyConfig();
  renderGraphAndMetrics(fitView);
}

// =========================================================================
// 初始化绑定所有全局交互事件
// =========================================================================
function init() {
  // 初始化服务器模板下拉框
  $('newServerTemplateSelect').innerHTML = SERVER_TEMPLATES.map((t, i) => `<option value="${i}">${t.label}</option>`).join('');

  $('btnAddServer').addEventListener('click', () => {
    const tpl = SERVER_TEMPLATES[Number($('newServerTemplateSelect').value)];
    if (!tpl) return;
    state.servers.push({
      id: `srv_${Date.now()}`,
      category: tpl.category,
      name: tpl.name,
      model: tpl.model,
      count: tpl.category === 'gpu_server' ? 16 : 4,
      nics: JSON.parse(JSON.stringify(tpl.nics))
    });
    if (
      tpl.category === 'param_storage' &&
      state.architecturePolicy.paramStorageMode !== 'shared' &&
      Number(state.networkDevices.paramPlane.storageLeaf?.count || 0) === 0
    ) {
      state.networkDevices.paramPlane.storageLeaf.enabled = true;
      state.networkDevices.paramPlane.storageLeaf.count = 2;
      renderSwitchConfig();
    }
    renderServerList();
    renderGraphAndMetrics(false);
    showToast(`已添加：${tpl.name}`);
  });

  // 左侧 Tab 切换
  document.querySelectorAll('.sidebar-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      $(`tab-${tab.getAttribute('data-tab')}`).classList.add('active');
    });
  });

  // 预设场景切换
  $('presetSelect').addEventListener('change', (e) => {
    const preset = PRESET_SCENARIOS[e.target.value];
    if (!preset) return;
    state = normalizeConfig(cloneConfig(preset.config));
    fullRefresh(true);
    showToast(`已加载预设方案：${preset.label}`);
  });

  // 智能配平交换机数量
  $('btnAutoBalance').addEventListener('click', () => {
    autoBalanceSwitches(state);
    renderSwitchConfig();
    renderGraphAndMetrics(false);
    showToast('已按当前服务器规模与端口规格完成全网五平面交换机智能配平');
  });

  // 展示粒度切换
  document.querySelectorAll('#displayModeSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.projectMeta.displayMode = btn.getAttribute('data-mode');
      syncToolbarControls();
      renderGraphAndMetrics(true);
    });
  });

  // 平面显隐切换
  document.querySelectorAll('#planeToggles .plane-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.getAttribute('data-plane');
      state.visiblePlanes[p] = !state.visiblePlanes[p];
      syncToolbarControls();
      renderGraphAndMetrics(true);
    });
  });

  // 主题切换
  $('btnToggleTheme').addEventListener('click', () => {
    state.projectMeta.theme = state.projectMeta.theme === 'dark' ? 'light' : 'dark';
    renderGraphAndMetrics(false);
  });

  // 侧边栏与底部抽屉折叠
  $('btnToggleSidebar').addEventListener('click', () => {
    $('sidebar').classList.toggle('collapsed');
    setTimeout(() => viewport.fitToView(), 220);
  });

  $('drawerToggle').addEventListener('click', () => {
    const drawer = $('bottomDrawer');
    drawer.classList.toggle('collapsed');
    $('drawerToggleHint').textContent = drawer.classList.contains('collapsed')
      ? '▲ 展开端口校验与 BOM 物料清单'
      : '▼ 收起端口校验与 BOM 物料清单';
  });

  // 画布缩放按钮
  $('btnZoomIn').addEventListener('click', () => viewport.zoomBy(1.18));
  $('btnZoomOut').addEventListener('click', () => viewport.zoomBy(0.84));
  $('btnZoomFit').addEventListener('click', () => viewport.fitToView());

  // 导出下拉菜单
  const dropdown = $('exportDropdown');
  $('btnExportMenu').addEventListener('click', (e) => {
    e.stopPropagation();
    dropdown.classList.toggle('open');
  });
  document.addEventListener('click', () => dropdown.classList.remove('open'));

  dropdown.querySelectorAll('[data-export]').forEach((item) => {
    item.addEventListener('click', async () => {
      const action = item.getAttribute('data-export');
      const title = state.projectMeta.title;
      dropdown.classList.remove('open');

      if (action === 'svg') {
        exportSVGFile(latestSvgMarkup, title);
        showToast('已导出无损矢量 SVG 文件');
      } else if (action === 'png2x' || action === 'png4x') {
        const scale = action === 'png4x' ? 4 : 2;
        const bgColor = state.projectMeta.theme === 'dark' ? '#0b1120' : '#ffffff';
        try {
          await exportPNGFile(latestSvgMarkup, latestLayout.width, latestLayout.height, title, scale, bgColor);
          showToast(`已导出 ${scale}× 高清 PNG 拓扑图`);
        } catch (err) {
          showToast(`PNG 导出失败：${err.message}`);
        }
      } else if (action === 'drawio') {
        exportDrawioFile(latestLayout, state);
        showToast('已导出 Draw.io (.drawio) 可编辑拓扑文件');
      } else if (action === 'bom') {
        exportBomCSV(state, latestSummary);
        showToast('已导出硬件与光模块线缆 BOM 清单 (CSV)');
      } else if (action === 'json') {
        exportConfigJSON(state);
        showToast('已保存当前拓扑配置方案 (JSON)');
      } else if (action === 'import') {
        $('jsonImportInput').click();
      }
    });
  });

  // JSON 导入
  $('jsonImportInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed.servers || !parsed.networkDevices) {
          throw new Error('缺少 servers 或 networkDevices 字段');
        }
        state = normalizeConfig(parsed);
        fullRefresh(true);
        showToast(`已成功导入方案：${parsed.projectMeta?.title || file.name}`);
      } catch (err) {
        showToast(`JSON 导入失败：${err.message}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // 首次渲染
  fullRefresh(true);
  window.addEventListener('resize', () => viewport.fitToView());
}

init();
