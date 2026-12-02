/**
 * 确定性分区泳道布局引擎 (Deterministic Zone-Tier Layout Engine)
 * 采用「内容驱动最小宽度 + 严格边界约束」策略，确保任何规模与展示粒度下，
 * 各平面卡片、省略胶囊与 M-LAG 标识均严格位于所属泳道内，绝不跨平面重叠。
 */

function makeDisplaySlots(count, displayMode, opts = {}) {
  const {
    maxExpanded = 6,
    prefix = '#',
    railMode = false,
    railsCount = 8,
    compactRepresentative = false
  } = opts;
  const n = Math.max(0, Number(count) || 0);
  if (n === 0) return [];

  if (displayMode === 'stacked') {
    return [{
      kind: 'stacked',
      indexLabel: `×${n} 台`,
      count: n,
      railLabel: railMode ? `${railsCount} 轨聚合` : null
    }];
  }

  if (displayMode === 'expanded' && n <= maxExpanded) {
    return Array.from({ length: n }, (_, i) => ({
      kind: 'single',
      indexLabel: railMode
        ? `Rail-${(i % railsCount) + 1} ${prefix}${String(i + 1).padStart(2, '0')}`
        : `${prefix}${String(i + 1).padStart(2, '0')}`,
      count: 1
    }));
  }

  // Representative 首尾省略模式（严格保持左右轴对称，避免左2右1不美观）
  if (n <= 2) {
    return Array.from({ length: n }, (_, i) => ({
      kind: 'single',
      indexLabel: railMode
        ? `R${(i % railsCount) + 1} ${prefix}${String(i + 1).padStart(2, '0')}`
        : `${prefix}${String(i + 1).padStart(2, '0')}`,
      count: 1
    }));
  }

  // 对称 4 卡省略模式（仅用于 Param-Leaf 底层接入：左2 + 省略 + 右2，与上方 2 台 Spine 形成对称梯形 Clos）
  if (!compactRepresentative && n >= 5) {
    const rPrev = Math.max(1, railsCount - 1);
    return [
      {
        kind: 'single',
        indexLabel: railMode ? `Rail-1 ${prefix}01` : `${prefix}01`,
        count: 1
      },
      {
        kind: 'single',
        indexLabel: railMode ? `Rail-2 ${prefix}02` : `${prefix}02`,
        count: 1
      },
      {
        kind: 'ellipsis',
        indexLabel: `··· 共${n}台`,
        count: n - 4
      },
      {
        kind: 'single',
        indexLabel: railMode
          ? `Rail-${rPrev} ${prefix}${String(n - 1).padStart(2, '0')}`
          : `${prefix}${String(n - 1).padStart(2, '0')}`,
        count: 1
      },
      {
        kind: 'single',
        indexLabel: railMode
          ? `Rail-${railsCount} ${prefix}${String(n).padStart(2, '0')}`
          : `${prefix}${String(n).padStart(2, '0')}`,
        count: 1
      }
    ];
  }

  // 对称 2 卡省略模式（用于 Spine、Core、数据面、业务面、管理面：#01 ··· 共N台 ··· #N）
  return [
    {
      kind: 'single',
      indexLabel: railMode ? `Rail-1 ${prefix}01` : `${prefix}01`,
      count: 1
    },
    {
      kind: 'ellipsis',
      indexLabel: `··· 共${n}台`,
      count: n - 2
    },
    {
      kind: 'single',
      indexLabel: railMode
        ? `Rail-${railsCount} ${prefix}${String(n).padStart(2, '0')}`
        : `${prefix}${String(n).padStart(2, '0')}`,
      count: 1
    }
  ];
}

function calcRowMinWidth(slots, minCardW, ellipsisW, gap, padInner = 18) {
  if (!slots || slots.length === 0) return 220;
  const contentW = slots.reduce((acc, s) => acc + (s.kind === 'ellipsis' ? ellipsisW : minCardW), 0) +
    Math.max(0, slots.length - 1) * gap;
  return contentW + padInner * 2;
}

function distributeRow(slots, zoneX, zoneW, y, cardW, cardH, gap = 14, ellipsisW = 68) {
  const totalW = slots.reduce((acc, s) => acc + (s.kind === 'ellipsis' ? ellipsisW : cardW), 0) +
    Math.max(0, slots.length - 1) * gap;
  let curX = zoneX + (zoneW - totalW) / 2;
  return slots.map((s) => {
    const w = s.kind === 'ellipsis' ? ellipsisW : cardW;
    const item = { ...s, x: curX, y, w, h: cardH };
    curX += w + gap;
    return item;
  });
}

/**
 * 构建完整确定性拓扑布局模型
 */
export function buildTopologyLayout(config, summary) {
  const meta = config.projectMeta || {};
  const visible = config.visiblePlanes || { core: true, param: true, data: true, biz: true, mgmt: true };
  const policy = config.architecturePolicy || {};
  const net = config.networkDevices || {};
  const servers = (config.servers || []).filter((s) => Number(s.count) > 0);
  const displayMode = meta.displayMode || 'representative';
  const linkStyle = meta.linkStyle || 'clos';
  const mgmtLinkStyle = meta.mgmtLinkStyle || 'bus_dashed';

  const padX = 28;
  const titleH = 74;
  const footerH = 88;
  const zoneGapX = 22;
  const zoneGapY = 24;

  const isRail = Boolean(policy.paramPlaneTopology?.includes('rail'));
  const has3TierParam = visible.param &&
    (policy.paramPlaneTopology === 'rail_optimized_3tier' || net.paramPlane?.core?.enabled) &&
    Number(net.paramPlane?.core?.count) > 0;

  // =========================================================================
  // 1. 预先构造四个中部平面的层级定义与槽位，基于真实内容精确计算各泳道最小所需宽度
  // =========================================================================
  const planeTierSpecs = {};

  if (visible.biz) {
    const tiers = [];
    if (net.bizPlane?.agg?.enabled && Number(net.bizPlane.agg.count) > 0) {
      tiers.push({
        roleKey: 'agg',
        title: 'Biz-Agg',
        tooltipRole: '业务汇聚交换机',
        model: net.bizPlane.agg.model,
        count: net.bizPlane.agg.count,
        showMlag: true,
        maxExpanded: 2,
        compactRepresentative: true,
        detail: `${net.bizPlane.agg.downlinkPorts}下 + ${net.bizPlane.agg.uplinkPorts}上 (${net.bizPlane.agg.speedGbps}GE)`
      });
    }
    tiers.push({
      roleKey: 'leaf',
      title: 'Biz-ToR',
      tooltipRole: '业务接入 ToR 交换机',
      model: net.bizPlane?.leaf?.model || '48×25GE+8×100GE',
      count: net.bizPlane?.leaf?.count || 0,
      showMlag: true,
      maxExpanded: 3,
      compactRepresentative: true,
      utilPct: summary.planeStatus.biz.utilPct,
      uplinkLabel: `${net.bizPlane?.leaf?.uplinkPorts || 8}×${net.bizPlane?.leaf?.uplinkSpeed || 100}GE`,
      detail: `下行 ${net.bizPlane?.leaf?.downlinkPorts}×${net.bizPlane?.leaf?.downlinkSpeed}GE，端口利用率 ${summary.planeStatus.biz.utilPct}%`
    });
    planeTierSpecs.biz = {
      title: policy.storagePlaneMode === 'converged' ? '二、业务与存储融合面' : '二、业务面（前端业务网）',
      badge: summary.planeStatus.biz.summary,
      status: summary.planeStatus.biz.state,
      minBaseW: displayMode === 'stacked' ? 280 : 350,
      tiers
    };
  }

  if (visible.param) {
    const tiers = [];
    if (has3TierParam) {
      tiers.push({
        roleKey: 'core',
        title: 'Param-Core',
        tooltipRole: '参数面超大规模 Core 交换机',
        model: net.paramPlane.core.model,
        count: net.paramPlane.core.count,
        maxExpanded: 4,
        compactRepresentative: true,
        detail: `${net.paramPlane.core.ports}×${net.paramPlane.core.speedGbps}GE 无损转发`
      });
    }
    if (Number(net.paramPlane?.spine?.count) > 0) {
      tiers.push({
        roleKey: 'spine',
        title: 'Param-Spine',
        tooltipRole: '参数面 Spine 交换机',
        model: net.paramPlane.spine.model,
        count: net.paramPlane.spine.count,
        maxExpanded: 4,
        compactRepresentative: true,
        uplinkLabel: `${net.paramPlane.core?.speedGbps || net.paramPlane.spine.speedGbps}GE Clos`,
        detail: `${net.paramPlane.spine.ports}×${net.paramPlane.spine.speedGbps}GE 无阻塞核心`
      });
    }
    tiers.push({
      roleKey: 'leaf',
      title: 'Param-Leaf',
      tooltipRole: '参数面 Leaf 交换机',
      model: net.paramPlane?.leaf?.model || '64×400GE',
      count: net.paramPlane?.leaf?.count || 0,
      railMode: isRail,
      maxExpanded: 4,
      compactRepresentative: false,
      utilPct: summary.planeStatus.param.utilPct,
      uplinkLabel: `${net.paramPlane?.leaf?.uplinkPorts || 32}×${net.paramPlane?.leaf?.speedGbps || 400}GE RoCEv2`,
      detail: `下行 ${net.paramPlane?.leaf?.downlinkPorts}×${net.paramPlane?.leaf?.speedGbps}GE · 收敛比 ${summary.planeStatus.param.ratio}`
    });
    planeTierSpecs.param = {
      title: `三、参数面 / 智算 RDMA 计算网${isRail ? `（${policy.railsCount || 8}轨）` : ''}`,
      badge: summary.planeStatus.param.summary,
      status: summary.planeStatus.param.state,
      highlight: true,
      minBaseW: displayMode === 'stacked' ? 380 : 540,
      tiers
    };
  }

  if (visible.data && policy.storagePlaneMode !== 'converged') {
    const tiers = [];
    if (policy.storagePlaneMode === 'dedicated' && Number(net.dataPlane?.spine?.count) > 0) {
      tiers.push({
        roleKey: 'spine',
        title: 'Sto-Spine',
        tooltipRole: '存储核心 Spine 交换机',
        model: net.dataPlane.spine.model,
        count: net.dataPlane.spine.count,
        maxExpanded: 2,
        compactRepresentative: true,
        detail: `${net.dataPlane.spine.ports}×${net.dataPlane.spine.speedGbps}GE 高速存储核心`
      });
    }
    tiers.push({
      roleKey: 'leaf',
      title: 'Sto-Leaf',
      tooltipRole: '存储接入 Leaf 交换机',
      model: net.dataPlane?.leaf?.model || '48×200GE',
      count: net.dataPlane?.leaf?.count || 0,
      showMlag: policy.storagePlaneMode === 'single_tier',
      maxExpanded: 4,
      compactRepresentative: true,
      utilPct: summary.planeStatus.data.utilPct,
      uplinkLabel: `${net.dataPlane?.leaf?.uplinkPorts || 16}×${net.dataPlane?.leaf?.speedGbps || 200}GE`,
      detail: `下行 ${net.dataPlane?.leaf?.downlinkPorts}×${net.dataPlane?.leaf?.speedGbps}GE · 利用率 ${summary.planeStatus.data.utilPct}%`
    });
    planeTierSpecs.data = {
      title: '四、数据面（高速并行存储网）',
      badge: summary.planeStatus.data.summary,
      status: summary.planeStatus.data.state,
      minBaseW: displayMode === 'stacked' ? 290 : 390,
      tiers
    };
  }

  if (visible.mgmt) {
    const tiers = [];
    if (net.mgmtPlane?.agg?.enabled && Number(net.mgmtPlane.agg.count) > 0) {
      tiers.push({
        roleKey: 'agg',
        title: 'Mgmt-Agg',
        tooltipRole: '带外管理汇聚交换机',
        model: net.mgmtPlane.agg.model,
        count: net.mgmtPlane.agg.count,
        showMlag: true,
        maxExpanded: 2,
        compactRepresentative: true,
        detail: `${net.mgmtPlane.agg.downlinkPorts}×${net.mgmtPlane.agg.downlinkSpeed}GE 汇聚`
      });
    }
    tiers.push({
      roleKey: 'leaf',
      title: 'OOB-ToR',
      tooltipRole: '带外管理接入交换机',
      model: net.mgmtPlane?.leaf?.model || '48×1GE+4×10GE',
      count: net.mgmtPlane?.leaf?.count || 0,
      maxExpanded: 2,
      compactRepresentative: true,
      utilPct: summary.planeStatus.mgmt.utilPct,
      uplinkLabel: `${net.mgmtPlane?.leaf?.uplinkPorts || 4}×${net.mgmtPlane?.leaf?.uplinkSpeed || 10}GE`,
      detail: `含服务器 BMC(${summary.planeStatus.mgmt.srvBmcPorts}) + 网元 Mgmt(${summary.planeStatus.mgmt.netMgmtPorts})`
    });
    planeTierSpecs.mgmt = {
      title: '五、管理面（带外 OOB）',
      badge: summary.planeStatus.mgmt.summary,
      status: summary.planeStatus.mgmt.state,
      minBaseW: displayMode === 'stacked' ? 250 : 310,
      tiers
    };
  }

  const activeMidPlanes = ['biz', 'param', 'data', 'mgmt'].filter((k) => Boolean(planeTierSpecs[k]));
  const ellipsisW = 68;
  const requiredPlaneWidths = {};

  for (const k of activeMidPlanes) {
    const spec = planeTierSpecs[k];
    let needW = spec.minBaseW;
    for (const tier of spec.tiers) {
      const slots = makeDisplaySlots(tier.count, displayMode, {
        maxExpanded: tier.maxExpanded,
        prefix: tier.prefix || '#',
        railMode: tier.railMode,
        railsCount: policy.railsCount || 8,
        compactRepresentative: tier.compactRepresentative
      });
      tier._slots = slots;
      const gap = tier.showMlag && displayMode !== 'stacked' ? 22 : 12;
      const minCardW = displayMode === 'stacked' ? 190 : 114;
      const rowNeed = calcRowMinWidth(slots, minCardW, ellipsisW, gap, 18);
      if (rowNeed > needW) needW = rowNeed;
    }
    requiredPlaneWidths[k] = Math.ceil(needW);
  }

  const midRequiredTotalW = activeMidPlanes.reduce((acc, k) => acc + requiredPlaneWidths[k], 0) +
    Math.max(0, activeMidPlanes.length - 1) * zoneGapX;
  const canvasW = Math.max(1520, midRequiredTotalW + padX * 2);
  const innerW = canvasW - padX * 2;

  // 若画布因最小宽度有富余空间，按比例加宽各可见平面（绝不缩窄小于 requiredPlaneWidths）
  const planeWidths = {};
  if (activeMidPlanes.length > 0) {
    const extra = Math.max(0, innerW - midRequiredTotalW);
    const totalReq = activeMidPlanes.reduce((acc, k) => acc + requiredPlaneWidths[k], 0) || 1;
    let allocated = 0;
    activeMidPlanes.forEach((k, idx) => {
      if (idx === activeMidPlanes.length - 1) {
        planeWidths[k] = requiredPlaneWidths[k] + (extra - allocated);
      } else {
        const share = Math.floor((requiredPlaneWidths[k] / totalReq) * extra);
        planeWidths[k] = requiredPlaneWidths[k] + share;
        allocated += share;
      }
    });
  }

  const zones = [];
  const nodes = [];
  const ellipses = [];
  const links = [];
  const mlagPairs = [];
  const busChannels = [];

  let cursorY = titleH + 22;

  // =========================================================================
  // 区块一：北向核心汇聚与外网出口区 (Northbound Core & WAN)
  // =========================================================================
  const wan = net.wanAndCore || {};
  let coreNodes = [];
  if (visible.core) {
    const coreZoneH = 158;
    const coreZone = {
      id: 'zone_core',
      plane: 'core',
      title: '一、核心汇聚与外网出口区（Northbound Core & WAN Edge）',
      badge: `${summary.planeStatus.core.summary} · ${policy.coreRedundancy === 'stack' ? '堆叠' : 'M-LAG 双活'}`,
      x: padX,
      y: cursorY,
      w: innerW,
      h: coreZoneH
    };
    zones.push(coreZone);

    const chain = [];
    if (policy.enableWanZone !== false) {
      chain.push({
        id: 'node_wan_cloud',
        plane: 'core',
        icon: 'cloud',
        title: '外网 / 运营商专线',
        subtitle: wan.wanType || '互联网 BGP + 云专线',
        countText: 'WAN',
        w: 170,
        h: 72,
        tooltip: { role: '外部网络接入边界', model: wan.wanType, detail: '承载南北向业务访问与跨地域数据同步' }
      });
    }
    if (wan.routers?.enabled && Number(wan.routers.count) > 0) {
      chain.push({
        id: 'node_wan_router',
        plane: 'core',
        icon: 'router',
        title: '出口路由器',
        subtitle: wan.routers.model,
        countText: `×${wan.routers.count}`,
        w: 168,
        h: 72,
        isRedundant: Number(wan.routers.count) >= 2,
        tooltip: { role: 'WAN 边界出口路由', model: wan.routers.model, count: wan.routers.count, detail: `${wan.routers.uplinkSpeed || 100}GE 上联外网，BGP 多线接入` }
      });
    }
    if (wan.firewalls?.enabled && Number(wan.firewalls.count) > 0) {
      chain.push({
        id: 'node_wan_fw',
        plane: 'core',
        icon: 'firewall',
        title: '安全防火墙 FW',
        subtitle: wan.firewalls.model,
        countText: `×${wan.firewalls.count}`,
        w: 168,
        h: 72,
        isRedundant: Number(wan.firewalls.count) >= 2,
        tooltip: { role: '南北向安全边界防护', model: wan.firewalls.model, count: wan.firewalls.count, detail: '主备/双活 HA 串接防护' }
      });
    }

    const cCount = Number(wan.coreSwitches?.count || 0);
    if (cCount > 0) {
      chain.push({
        id: 'node_core_sw',
        plane: 'core',
        icon: 'core_switch',
        title: '核心交换机 Core',
        subtitle: wan.coreSwitches.model,
        countText: `×${cCount}`,
        w: 210,
        h: 76,
        isRedundant: cCount >= 2,
        mlagLabel: policy.coreRedundancy === 'stack' ? 'STACK' : 'M-LAG',
        tooltip: { role: '数据中心核心汇聚', model: wan.coreSwitches.model, count: cCount, detail: `每台 ${wan.coreSwitches.downlinkPorts}×${wan.coreSwitches.downlinkSpeed}GE 下行汇聚口` }
      });
    }

    if (wan.loadBalancers?.enabled && Number(wan.loadBalancers.count) > 0) {
      chain.push({
        id: 'node_wan_lb',
        plane: 'core',
        icon: 'lb',
        title: '负载均衡 LB (旁挂)',
        subtitle: wan.loadBalancers.model,
        countText: `×${wan.loadBalancers.count}`,
        w: 166,
        h: 72,
        bypass: true,
        tooltip: { role: '应用交付与推理 API 负载均衡', model: wan.loadBalancers.model, count: wan.loadBalancers.count, detail: '旁挂于核心交换机集群' }
      });
    }

    const gapC = 54;
    const totalChainW = chain.reduce((acc, item) => acc + item.w, 0) + Math.max(0, chain.length - 1) * gapC;
    let cx = coreZone.x + (coreZone.w - totalChainW) / 2;
    const cy = coreZone.y + 56;

    const positionedChain = chain.map((item) => {
      const node = { ...item, x: cx, y: cy };
      cx += item.w + gapC;
      nodes.push(node);
      return node;
    });

    for (let i = 0; i < positionedChain.length - 1; i++) {
      const a = positionedChain[i];
      const b = positionedChain[i + 1];
      links.push({
        id: `link_core_${i}`,
        plane: 'core',
        fromId: a.id,
        toId: b.id,
        path: `M ${a.x + a.w} ${a.y + a.h / 2} L ${b.x} ${b.y + b.h / 2}`,
        label: b.bypass ? '旁挂 2×100GE' : `${wan.routers?.uplinkSpeed || 100}GE`,
        labelX: (a.x + a.w + b.x) / 2,
        labelY: a.y + a.h / 2 - 8,
        doubleLine: true
      });
    }

    const coreSw = positionedChain.find((n) => n.id === 'node_core_sw');
    if (coreSw) coreNodes.push(coreSw);

    cursorY += coreZoneH + zoneGapY;
  }

  // =========================================================================
  // 区块二至五：中部四大网络平面（横向泳道分区）
  // =========================================================================
  const midZoneH = has3TierParam ? 390 : 304;
  const midY = cursorY;

  let mx = padX;
  const planeLeafAnchors = { biz: [], param: [], data: [], mgmt: [] };
  const planeTopAnchors = { biz: [], mgmt: [] };

  function layoutPlaneTiers(planeKey, zone, tiersConfig) {
    const tierCount = tiersConfig.length;
    const headerOffset = 52;
    const usableH = zone.h - headerOffset - 18;
    const cardH = tierCount === 3 ? 68 : 74;
    const vGap = tierCount > 1 ? Math.floor((usableH - tierCount * cardH) / (tierCount - 1)) : 0;

    const placedByTier = [];

    tiersConfig.forEach((tier, tIdx) => {
      const y = tierCount === 1
        ? zone.y + headerOffset + (usableH - cardH) / 2
        : zone.y + headerOffset + tIdx * (cardH + vGap);

      const slots = tier._slots || [];
      const countNodes = slots.filter((s) => s.kind !== 'ellipsis').length;
      const hasEllipsis = slots.some((s) => s.kind === 'ellipsis');
      const gap = tier.showMlag && displayMode !== 'stacked' ? 22 : 12;

      // 严格限制在泳道内部安全宽度内，绝不越界
      const innerSafeW = zone.w - 32;
      const availForCards = innerSafeW - (hasEllipsis ? ellipsisW : 0) - Math.max(0, slots.length - 1) * gap;
      const maxPerCard = Math.floor(availForCards / Math.max(1, countNodes));
      const cardW = displayMode === 'stacked'
        ? Math.min(220, maxPerCard)
        : Math.min(138, Math.max(84, maxPerCard));

      const row = distributeRow(slots, zone.x, zone.w, y, cardW, cardH, gap, ellipsisW);
      const tierNodes = [];

      row.forEach((item, idx) => {
        if (item.kind === 'ellipsis') {
          ellipses.push({
            id: `ell_${planeKey}_${tier.roleKey}_${idx}`,
            plane: planeKey,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
            text: item.indexLabel
          });
        } else {
          const node = {
            id: `node_${planeKey}_${tier.roleKey}_${idx}`,
            plane: planeKey,
            roleKey: tier.roleKey,
            icon: tier.icon || 'switch',
            title: `${tier.title} ${item.indexLabel}`,
            subtitle: tier.model,
            countText: item.kind === 'stacked' ? `×${tier.count}` : '',
            stacked: item.kind === 'stacked',
            railLabel: item.railLabel,
            utilPct: tier.utilPct,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
            oobBadge: mgmtLinkStyle === 'badge' && planeKey !== 'mgmt',
            tooltip: {
              role: tier.tooltipRole,
              model: tier.model,
              count: tier.count,
              detail: tier.detail
            }
          };
          nodes.push(node);
          tierNodes.push(node);
        }
      });

      // 仅当相邻两节点之间没有省略胶囊阻隔时，绘制 M-LAG 成对心跳环
      if (tier.showMlag && row.length >= 2 && row[0].kind !== 'ellipsis' && row[1].kind !== 'ellipsis' && displayMode !== 'stacked') {
        mlagPairs.push({
          plane: planeKey,
          x1: tierNodes[0].x + tierNodes[0].w,
          x2: tierNodes[1].x,
          y: tierNodes[0].y + tierNodes[0].h / 2,
          label: 'M-LAG'
        });
      }

      placedByTier.push({ tier, nodes: tierNodes });
    });

    for (let t = 0; t < placedByTier.length - 1; t++) {
      const upper = placedByTier[t].nodes;
      const lower = placedByTier[t + 1].nodes;
      if (upper.length === 0 || lower.length === 0) continue;

      const linkLabel = placedByTier[t + 1].tier.uplinkLabel || '';

      if (linkStyle === 'bus' && (upper.length > 1 || lower.length > 1)) {
        const midLineY = (upper[0].y + upper[0].h + lower[0].y) / 2;
        const allX = [...upper, ...lower].map((n) => n.x + n.w / 2);
        const minX = Math.min(...allX);
        const maxX = Math.max(...allX);

        links.push({
          id: `link_bus_${planeKey}_${t}`,
          plane: planeKey,
          fromId: upper[0].id,
          toId: lower[0].id,
          relatedIds: [...upper.map((n) => n.id), ...lower.map((n) => n.id)],
          path: `M ${minX} ${midLineY} L ${maxX} ${midLineY}`,
          label: linkLabel,
          labelX: (minX + maxX) / 2,
          labelY: midLineY - 7,
          thick: true
        });
        upper.forEach((u, i) => {
          const ux = u.x + u.w / 2;
          links.push({
            id: `link_bus_u_${planeKey}_${t}_${i}`,
            plane: planeKey,
            fromId: u.id,
            toId: lower[0].id,
            relatedIds: [u.id, ...lower.map((n) => n.id)],
            path: `M ${ux} ${u.y + u.h} L ${ux} ${midLineY}`
          });
        });
        lower.forEach((l, i) => {
          const lx = l.x + l.w / 2;
          links.push({
            id: `link_bus_l_${planeKey}_${t}_${i}`,
            plane: planeKey,
            fromId: upper[0].id,
            toId: l.id,
            relatedIds: [l.id, ...upper.map((n) => n.id)],
            path: `M ${lx} ${midLineY} L ${lx} ${l.y}`
          });
        });
      } else {
        let labeled = false;
        upper.forEach((u, ui) => {
          lower.forEach((l, li) => {
            const x1 = u.x + u.w / 2;
            const y1 = u.y + u.h;
            const x2 = l.x + l.w / 2;
            const y2 = l.y;
            const isCenter = !labeled && ui === Math.floor(upper.length / 2) && li === Math.floor(lower.length / 2);
            if (isCenter) labeled = true;
            links.push({
              id: `link_clos_${planeKey}_${t}_${ui}_${li}`,
              plane: planeKey,
              fromId: u.id,
              toId: l.id,
              path: `M ${x1} ${y1} L ${x2} ${y2}`,
              label: isCenter ? linkLabel : '',
              labelX: (x1 + x2) / 2,
              labelY: (y1 + y2) / 2 - 5,
              dashed: planeKey === 'mgmt'
            });
          });
        });
      }
    }

    return placedByTier;
  }

  for (const planeKey of activeMidPlanes) {
    const spec = planeTierSpecs[planeKey];
    const w = planeWidths[planeKey];
    const z = {
      id: `zone_${planeKey}`,
      plane: planeKey,
      title: spec.title,
      badge: spec.badge,
      status: spec.status,
      highlight: spec.highlight,
      x: mx,
      y: midY,
      w,
      h: midZoneH
    };
    zones.push(z);

    const placed = layoutPlaneTiers(planeKey, z, spec.tiers);
    if (placed.length > 0) {
      if (planeKey === 'biz' || planeKey === 'mgmt') {
        planeTopAnchors[planeKey] = placed[0].nodes;
      }
      planeLeafAnchors[planeKey] = placed[placed.length - 1].nodes;
    }

    mx += w + zoneGapX;
  }

  // 核心交换机 -> 业务面 & 管理面 上联连线（正交折线）
  if (coreNodes.length > 0) {
    const coreSw = coreNodes[0];
    const coreBottomY = coreSw.y + coreSw.h;
    const coreMidX = coreSw.x + coreSw.w / 2;
    const northBusY = midY - 12;

    if (planeTopAnchors.biz.length > 0) {
      planeTopAnchors.biz.forEach((bNode, i) => {
        const bx = bNode.x + bNode.w / 2;
        const startX = coreMidX - 36 + i * 14;
        links.push({
          id: `link_core_to_biz_${i}`,
          plane: 'core',
          fromId: coreSw.id,
          toId: bNode.id,
          path: `M ${startX} ${coreBottomY} L ${startX} ${northBusY - 4} L ${bx} ${northBusY - 4} L ${bx} ${bNode.y}`,
          label: i === 0 ? `${net.bizPlane?.agg?.enabled ? (net.bizPlane.agg.speedGbps || 100) : (net.bizPlane?.leaf?.uplinkSpeed || 100)}GE 业务上联` : '',
          labelX: (startX + bx) / 2,
          labelY: northBusY - 10
        });
      });
    }

    if (planeTopAnchors.mgmt.length > 0) {
      planeTopAnchors.mgmt.forEach((mNode, i) => {
        const mxPos = mNode.x + mNode.w / 2;
        const startX = coreMidX + 36 + i * 12;
        links.push({
          id: `link_core_to_mgmt_${i}`,
          plane: 'mgmt',
          fromId: coreSw.id,
          toId: mNode.id,
          dashed: true,
          path: `M ${startX} ${coreBottomY} L ${startX} ${northBusY + 3} L ${mxPos} ${northBusY + 3} L ${mxPos} ${mNode.y}`,
          label: i === 0 ? '管理上联 (带外/运维)' : '',
          labelX: (startX + mxPos) / 2,
          labelY: northBusY - 2
        });
      });
    }
  }

  cursorY = midY + midZoneH;

  // =========================================================================
  // 跨平面正交汇流走廊 (Horizontal Bus Channels)
  // =========================================================================
  const corridorH = 74;
  const corridorTopY = cursorY + 10;
  const laneOffsets = {
    biz: corridorTopY + 10,
    param: corridorTopY + 26,
    data: corridorTopY + 42,
    mgmt: corridorTopY + 58
  };

  cursorY += corridorH + 14;

  // =========================================================================
  // 区块六：南向算力、通用计算与存储资源池 (Southbound Infrastructure Pools)
  // =========================================================================
  const poolZoneH = 192;
  const poolZone = {
    id: 'zone_pool',
    plane: 'pool',
    title: '六、南向基础设施资源池（AI 算力 / 通用计算 / 高性能存储 / 运维管控）',
    badge: `总计 ${summary.totals.servers} 台服务器 · 约 ${summary.totals.gpuCards} 张加速卡`,
    x: padX,
    y: cursorY,
    w: innerW,
    h: poolZoneH
  };
  zones.push(poolZone);

  const catOrder = { cpu_server: 1, gpu_server: 2, storage_node: 3, ops_node: 4 };
  const sortedServers = [...servers].sort((a, b) => (catOrder[a.category] || 9) - (catOrder[b.category] || 9));

  const poolGap = 18;
  const poolInnerX = poolZone.x + 16;
  const poolInnerW = poolZone.w - 32;
  const weightSum = sortedServers.reduce((acc, s) => acc + (s.category === 'gpu_server' ? 2.1 : 1.15), 0) || 1;

  let sx = poolInnerX;
  const serverNodes = [];

  sortedServers.forEach((s, idx) => {
    const availW = poolInnerW - Math.max(0, sortedServers.length - 1) * poolGap;
    const w = idx === sortedServers.length - 1
      ? Math.max(185, poolInnerX + poolInnerW - sx)
      : Math.max(185, Math.floor(((s.category === 'gpu_server' ? 2.1 : 1.15) / weightSum) * availW));
    const node = {
      id: `node_srv_${s.id}`,
      plane: 'pool',
      isServer: true,
      category: s.category,
      icon: s.category,
      title: s.name,
      subtitle: s.model,
      countText: `×${s.count} 台`,
      stacked: Number(s.count) > 1,
      nics: s.nics || {},
      oobBadge: mgmtLinkStyle === 'badge',
      x: sx,
      y: poolZone.y + 48,
      w,
      h: 124,
      tooltip: {
        role: s.name,
        model: s.model,
        count: s.count,
        detail: `参数:${s.nics?.param?.ports || 0}×${s.nics?.param?.speedGbps || 0}G | 数据:${s.nics?.data?.ports || 0}×${s.nics?.data?.speedGbps || 0}G | 业务:${s.nics?.biz?.ports || 0}×${s.nics?.biz?.speedGbps || 0}G | BMC:${s.nics?.mgmt?.ports || 0}×1G`
      }
    };
    nodes.push(node);
    serverNodes.push(node);
    sx += node.w + poolGap;
  });

  // 生成各平面 Leaf -> 正交汇流走廊 -> 目标服务器对应彩色网卡锚点端子
  const nicAnchorRatios = { biz: 0.2, param: 0.42, data: 0.65, mgmt: 0.85 };

  function connectPlaneToServers(planeKey) {
    if (planeKey === 'mgmt' && mgmtLinkStyle === 'badge') return;
    const leafList = planeLeafAnchors[planeKey] || [];
    if (leafList.length === 0) return;

    const targetServers = serverNodes.filter((sn) => {
      if (planeKey === 'biz' && policy.storagePlaneMode === 'converged') {
        return Number(sn.nics?.biz?.ports) > 0 || Number(sn.nics?.data?.ports) > 0;
      }
      return Number(sn.nics?.[planeKey]?.ports) > 0;
    });
    if (targetServers.length === 0) return;

    const laneY = laneOffsets[planeKey];
    const leafXs = leafList.map((n) => n.x + n.w / 2);
    const srvAnchors = targetServers.map((sn) => ({
      node: sn,
      x: sn.x + sn.w * nicAnchorRatios[planeKey],
      y: sn.y,
      ports: Number(sn.nics?.[planeKey]?.ports || 0),
      speed: Number(sn.nics?.[planeKey]?.speedGbps || (planeKey === 'mgmt' ? 1 : 0))
    }));

    const allXs = [...leafXs, ...srvAnchors.map((a) => a.x)];
    const minX = Math.min(...allXs);
    const maxX = Math.max(...allXs);
    const relatedIds = [...leafList.map((n) => n.id), ...targetServers.map((n) => n.id)];

    busChannels.push({
      id: `bus_${planeKey}`,
      plane: planeKey,
      x1: minX,
      x2: maxX,
      y: laneY,
      dashed: planeKey === 'mgmt',
      relatedIds
    });

    leafList.forEach((leaf, idx) => {
      const lx = leaf.x + leaf.w / 2;
      links.push({
        id: `link_leaf_bus_${planeKey}_${idx}`,
        plane: planeKey,
        fromId: leaf.id,
        toId: targetServers[0].id,
        relatedIds: [leaf.id, ...targetServers.map((n) => n.id)],
        dashed: planeKey === 'mgmt',
        path: `M ${lx} ${leaf.y + leaf.h} L ${lx} ${laneY}`
      });
    });

    srvAnchors.forEach((sa, idx) => {
      const portLabel = planeKey === 'mgmt'
        ? `${sa.ports}×1G BMC`
        : `${sa.ports}×${sa.speed}GE`;
      links.push({
        id: `link_bus_srv_${planeKey}_${idx}`,
        plane: planeKey,
        fromId: leafList[0].id,
        toId: sa.node.id,
        relatedIds: [...leafList.map((n) => n.id), sa.node.id],
        dashed: planeKey === 'mgmt',
        path: `M ${sa.x} ${laneY} L ${sa.x} ${sa.y}`,
        label: portLabel,
        labelX: sa.x + 4,
        labelY: sa.y - 8,
        alignLeft: true
      });
    });
  }

  ['biz', 'param', 'data', 'mgmt'].forEach(connectPlaneToServers);

  const canvasH = poolZone.y + poolZone.h + 22 + footerH;

  return {
    width: canvasW,
    height: canvasH,
    titleBar: { x: 0, y: 0, w: canvasW, h: titleH },
    footerBar: { x: 0, y: canvasH - footerH, w: canvasW, h: footerH },
    zones,
    nodes,
    ellipses,
    links,
    mlagPairs,
    busChannels
  };
}
