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
  const hasParamStoLeaf = visible.param &&
    policy.paramStorageMode !== 'shared' &&
    Number(net.paramPlane?.storageLeaf?.count) > 0;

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
      uplinkSpeedGbps: Number(net.bizPlane?.leaf?.uplinkSpeed) || 100,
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
      const spineUpSpeed = Number(net.paramPlane.core?.speedGbps) || Number(net.paramPlane.spine.speedGbps) || 400;
      tiers.push({
        roleKey: 'spine',
        title: 'Param-Spine',
        tooltipRole: '参数面 Spine 交换机',
        model: net.paramPlane.spine.model,
        count: net.paramPlane.spine.count,
        maxExpanded: 4,
        compactRepresentative: true,
        uplinkSpeedGbps: spineUpSpeed,
        uplinkLabel: `${spineUpSpeed}GE Clos`,
        detail: `${net.paramPlane.spine.ports}×${net.paramPlane.spine.speedGbps}GE 无阻塞核心`
      });
    }

    const calcLeafSpeed = Number(net.paramPlane?.leaf?.speedGbps) || 400;
    const calcLeafSpec = {
      roleKey: 'leaf',
      title: 'Param-Leaf',
      tooltipRole: '参数面计算 Leaf 交换机',
      model: net.paramPlane?.leaf?.model || '64×400GE',
      count: net.paramPlane?.leaf?.count || 0,
      railMode: isRail,
      maxExpanded: 4,
      compactRepresentative: hasParamStoLeaf,
      utilPct: hasParamStoLeaf ? summary.planeStatus.param.calcUtilPct : summary.planeStatus.param.utilPct,
      uplinkSpeedGbps: calcLeafSpeed,
      uplinkLabel: `${net.paramPlane?.leaf?.uplinkPorts || 32}×${calcLeafSpeed}GE RoCEv2`,
      detail: `下行 ${net.paramPlane?.leaf?.downlinkPorts}×${calcLeafSpeed}GE · 收敛比 ${summary.planeStatus.param.ratio}`
    };

    if (hasParamStoLeaf) {
      const stoCfg = net.paramPlane.storageLeaf;
      const stoCount = Number(stoCfg.count) || 0;
      const stoLeafSpeed = Number(stoCfg.speedGbps) || calcLeafSpeed;
      const stoLeafSpec = {
        roleKey: 'sto_leaf',
        subPlane: 'param_sto',
        title: 'Param-Sto-Leaf',
        tooltipRole: '参数面高性能入参存储 Leaf 交换机',
        model: stoCfg.model || '32×400GE 无损存储接入交换机',
        count: stoCount,
        railMode: false,
        showMlag: stoCfg.mlag !== false && stoCount >= 2,
        maxExpanded: 2,
        compactRepresentative: true,
        utilPct: summary.planeStatus.param.stoUtilPct,
        uplinkSpeedGbps: stoLeafSpeed,
        uplinkLabel: `${stoCfg.uplinkPorts || 16}×${stoLeafSpeed}GE 入参上联`,
        detail: `入参存储专池：下行 ${stoCfg.downlinkPorts || 16}×${stoLeafSpeed}GE · 利用率 ${summary.planeStatus.param.stoUtilPct}%`
      };
      tiers.push({
        dualSubPools: true,
        roleKey: 'leaf_dual',
        uplinkLabel: calcLeafSpec.uplinkLabel,
        leftPool: calcLeafSpec,
        rightPool: stoLeafSpec
      });
    } else {
      tiers.push(calcLeafSpec);
    }

    planeTierSpecs.param = {
      title: `三、参数面 / 智算 RDMA ${hasParamStoLeaf ? '算存' : '计算'}网${isRail ? `（${policy.railsCount || 8}轨）` : ''}`,
      badge: summary.planeStatus.param.summary,
      status: summary.planeStatus.param.state,
      highlight: true,
      minBaseW: displayMode === 'stacked' ? (hasParamStoLeaf ? 480 : 380) : 540,
      tiers
    };
  }

  const showDataZone = visible.data &&
    policy.storagePlaneMode !== 'converged' &&
    policy.storagePlaneMode !== 'none' &&
    !(policy.autoHideEmptyDataPlane !== false &&
      summary.planeStatus.data.reqPorts === 0 &&
      Number(net.dataPlane?.leaf?.count || 0) === 0);

  if (showDataZone) {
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
    const dataLeafSpeed = Number(net.dataPlane?.leaf?.speedGbps) || 200;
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
      uplinkSpeedGbps: dataLeafSpeed,
      uplinkLabel: `${net.dataPlane?.leaf?.uplinkPorts || 16}×${dataLeafSpeed}GE`,
      detail: `下行 ${net.dataPlane?.leaf?.downlinkPorts}×${dataLeafSpeed}GE · 利用率 ${summary.planeStatus.data.utilPct}%`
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
    const mgmtLeafUpSpeed = Number(net.mgmtPlane?.leaf?.uplinkSpeed) || 10;
    tiers.push({
      roleKey: 'leaf',
      title: 'OOB-ToR',
      tooltipRole: '带外管理接入交换机',
      model: net.mgmtPlane?.leaf?.model || '48×1GE+4×10GE',
      count: net.mgmtPlane?.leaf?.count || 0,
      maxExpanded: 2,
      compactRepresentative: true,
      utilPct: summary.planeStatus.mgmt.utilPct,
      uplinkSpeedGbps: mgmtLeafUpSpeed,
      uplinkLabel: `${net.mgmtPlane?.leaf?.uplinkPorts || 4}×${mgmtLeafUpSpeed}GE`,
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
  const subPoolGap = 28;
  const requiredPlaneWidths = {};

  for (const k of activeMidPlanes) {
    const spec = planeTierSpecs[k];
    let needW = spec.minBaseW;
    const minCardW = displayMode === 'stacked' ? 190 : 114;
    for (const tier of spec.tiers) {
      if (tier.dualSubPools) {
        const leftSlots = makeDisplaySlots(tier.leftPool.count, displayMode, {
          maxExpanded: tier.leftPool.maxExpanded,
          prefix: tier.leftPool.prefix || '#',
          railMode: tier.leftPool.railMode,
          railsCount: policy.railsCount || 8,
          compactRepresentative: tier.leftPool.compactRepresentative
        });
        const rightSlots = makeDisplaySlots(tier.rightPool.count, displayMode, {
          maxExpanded: tier.rightPool.maxExpanded,
          prefix: tier.rightPool.prefix || '#',
          railMode: false,
          railsCount: policy.railsCount || 8,
          compactRepresentative: tier.rightPool.compactRepresentative
        });
        tier.leftPool._slots = leftSlots;
        tier.rightPool._slots = rightSlots;
        const gapCalc = tier.leftPool.showMlag && displayMode !== 'stacked' ? 22 : 12;
        const gapSto = tier.rightPool.showMlag && displayMode !== 'stacked' ? 22 : 12;
        const wCalc = leftSlots.length > 0 ? calcRowMinWidth(leftSlots, minCardW, ellipsisW, gapCalc, 0) : 0;
        const wSto = rightSlots.length > 0 ? calcRowMinWidth(rightSlots, minCardW, ellipsisW, gapSto, 0) : 0;
        const rowNeed = wCalc + (wCalc > 0 && wSto > 0 ? subPoolGap : 0) + wSto + 36;
        if (rowNeed > needW) needW = rowNeed;
      } else {
        const slots = makeDisplaySlots(tier.count, displayMode, {
          maxExpanded: tier.maxExpanded,
          prefix: tier.prefix || '#',
          railMode: tier.railMode,
          railsCount: policy.railsCount || 8,
          compactRepresentative: tier.compactRepresentative
        });
        tier._slots = slots;
        const gap = tier.showMlag && displayMode !== 'stacked' ? 22 : 12;
        const rowNeed = calcRowMinWidth(slots, minCardW, ellipsisW, gap, 18);
        if (rowNeed > needW) needW = rowNeed;
      }
    }
    requiredPlaneWidths[k] = Math.ceil(needW);
  }

  const catOrder = { cpu_server: 1, gpu_server: 2, param_storage: 3, storage_node: 4, ops_node: 5 };
  const sortedServers = [...servers].sort((a, b) => (catOrder[a.category] || 9) - (catOrder[b.category] || 9));
  const getServerWeight = (s) => (s.category === 'gpu_server' ? 2.1 : s.category === 'param_storage' ? 1.3 : 1.15);
  const poolGap = 18;
  const minServerW = 185;
  const weightSum = sortedServers.reduce((acc, s) => acc + getServerWeight(s), 0) || 1;
  const minWeight = sortedServers.length > 0 ? Math.min(...sortedServers.map(getServerWeight)) : 1;
  const poolRequiredW = sortedServers.length > 0
    ? Math.max(sortedServers.length * minServerW, Math.ceil((minServerW * weightSum) / minWeight)) +
      Math.max(0, sortedServers.length - 1) * poolGap + 32
    : 0;

  const midRequiredTotalW = activeMidPlanes.reduce((acc, k) => acc + requiredPlaneWidths[k], 0) +
    Math.max(0, activeMidPlanes.length - 1) * zoneGapX;
  const canvasW = Math.max(1520, midRequiredTotalW + padX * 2, poolRequiredW + padX * 2);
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
  const subPoolDividers = [];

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
      const coreLinkSpeed = b.bypass
        ? (Number(wan.coreSwitches?.downlinkSpeed) || 100)
        : (Number(wan.routers?.uplinkSpeed) || Number(wan.coreSwitches?.downlinkSpeed) || 100);
      links.push({
        id: `link_core_${i}`,
        plane: 'core',
        speedGbps: coreLinkSpeed,
        fromId: a.id,
        toId: b.id,
        path: `M ${a.x + a.w} ${a.y + a.h / 2} L ${b.x} ${b.y + b.h / 2}`,
        label: b.bypass ? `旁挂 2×${coreLinkSpeed}GE` : `${coreLinkSpeed}GE`,
        labelX: (a.x + a.w + b.x) / 2,
        labelY: a.y + a.h / 2 - 8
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
  const planeLeafAnchors = { biz: [], param: [], param_sto: [], data: [], mgmt: [] };
  const planeTopAnchors = { biz: [], mgmt: [] };

  function emitRowNodes(planeKey, tierSpec, row, tierNodes) {
    row.forEach((item, idx) => {
      if (item.kind === 'ellipsis') {
        ellipses.push({
          id: `ell_${planeKey}_${tierSpec.roleKey}_${idx}`,
          plane: planeKey,
          subPlane: tierSpec.subPlane || undefined,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          text: item.indexLabel
        });
      } else {
        const node = {
          id: `node_${planeKey}_${tierSpec.roleKey}_${idx}`,
          plane: planeKey,
          subPlane: tierSpec.subPlane || undefined,
          roleKey: tierSpec.roleKey,
          icon: tierSpec.icon || 'switch',
          title: `${tierSpec.title} ${item.indexLabel}`,
          subtitle: tierSpec.model,
          countText: item.kind === 'stacked' ? `×${tierSpec.count}` : '',
          stacked: item.kind === 'stacked',
          railLabel: item.railLabel,
          utilPct: tierSpec.utilPct,
          uplinkSpeedGbps: tierSpec.uplinkSpeedGbps,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          oobBadge: mgmtLinkStyle === 'badge' && planeKey !== 'mgmt',
          tooltip: {
            role: tierSpec.tooltipRole,
            model: tierSpec.model,
            count: tierSpec.count,
            detail: tierSpec.detail
          }
        };
        nodes.push(node);
        tierNodes.push(node);
      }
    });

    // 仅当相邻两节点之间没有省略胶囊阻隔时，绘制 M-LAG 成对心跳环
    if (tierSpec.showMlag && row.length >= 2 && row[0].kind !== 'ellipsis' && row[1].kind !== 'ellipsis' && displayMode !== 'stacked') {
      mlagPairs.push({
        plane: planeKey,
        x1: tierNodes[0].x + tierNodes[0].w,
        x2: tierNodes[1].x,
        y: tierNodes[0].y + tierNodes[0].h / 2,
        label: 'M-LAG'
      });
    }
  }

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

      if (tier.dualSubPools) {
        const leftSpec = tier.leftPool;
        const rightSpec = tier.rightPool;
        const leftSlots = leftSpec._slots || [];
        const rightSlots = rightSpec._slots || [];
        const gapCalc = leftSpec.showMlag && displayMode !== 'stacked' ? 22 : 12;
        const gapSto = rightSpec.showMlag && displayMode !== 'stacked' ? 22 : 12;

        const leftCardCount = leftSlots.filter((s) => s.kind !== 'ellipsis').length;
        const rightCardCount = rightSlots.filter((s) => s.kind !== 'ellipsis').length;
        const leftHasEll = leftSlots.some((s) => s.kind === 'ellipsis');
        const rightHasEll = rightSlots.some((s) => s.kind === 'ellipsis');

        const innerSafeW = zone.w - 32;
        const totalGaps = Math.max(0, leftSlots.length - 1) * gapCalc +
          Math.max(0, rightSlots.length - 1) * gapSto +
          (leftSlots.length > 0 && rightSlots.length > 0 ? subPoolGap : 0);
        const totalEllW = (leftHasEll ? ellipsisW : 0) + (rightHasEll ? ellipsisW : 0);
        const availForCards = innerSafeW - totalEllW - totalGaps;
        const maxPerCard = Math.floor(availForCards / Math.max(1, leftCardCount + rightCardCount));
        const cardW = displayMode === 'stacked'
          ? Math.min(200, maxPerCard)
          : Math.min(132, Math.max(84, maxPerCard));

        const leftActualW = leftSlots.length > 0 ? calcRowMinWidth(leftSlots, cardW, ellipsisW, gapCalc, 0) : 0;
        const rightActualW = rightSlots.length > 0 ? calcRowMinWidth(rightSlots, cardW, ellipsisW, gapSto, 0) : 0;
        const combinedW = leftActualW + (leftActualW > 0 && rightActualW > 0 ? subPoolGap : 0) + rightActualW;
        const startX = zone.x + (zone.w - combinedW) / 2;

        const leftNodes = [];
        const rightNodes = [];
        if (leftSlots.length > 0) {
          const leftRow = distributeRow(leftSlots, startX, leftActualW, y, cardW, cardH, gapCalc, ellipsisW);
          emitRowNodes(planeKey, leftSpec, leftRow, leftNodes);
        }
        if (rightSlots.length > 0) {
          const rightStartX = startX + (leftActualW > 0 ? leftActualW + subPoolGap : 0);
          const rightRow = distributeRow(rightSlots, rightStartX, rightActualW, y, cardW, cardH, gapSto, ellipsisW);
          emitRowNodes(planeKey, rightSpec, rightRow, rightNodes);
        }

        if (leftNodes.length > 0 && rightNodes.length > 0) {
          const divX = startX + leftActualW + subPoolGap / 2;
          subPoolDividers.push({
            plane: planeKey,
            x: divX,
            y1: Math.max(zone.y + 42, y - 16),
            y2: y + cardH + 2,
            leftCenterX: startX + leftActualW / 2,
            rightCenterX: startX + leftActualW + subPoolGap + rightActualW / 2,
            labelY: Math.max(zone.y + 48, y - 10),
            leftLabel: '计算 Leaf 池',
            rightLabel: '入参存储 Leaf 池'
          });
        }

        placedByTier.push({
          tier,
          nodes: [...leftNodes, ...rightNodes],
          leftNodes,
          rightNodes
        });
        return;
      }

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
      emitRowNodes(planeKey, tier, row, tierNodes);

      placedByTier.push({ tier, nodes: tierNodes });
    });

    for (let t = 0; t < placedByTier.length - 1; t++) {
      const upper = placedByTier[t].nodes;
      const lowerTier = placedByTier[t + 1];
      const lower = lowerTier.nodes;
      if (upper.length === 0 || lower.length === 0) continue;

      const isDualLower = Boolean(lowerTier.tier.dualSubPools);
      const leftNodes = isDualLower ? (lowerTier.leftNodes || []) : lower;
      const rightNodes = isDualLower ? (lowerTier.rightNodes || []) : [];
      const leftUplinkLabel = isDualLower ? (lowerTier.tier.leftPool.uplinkLabel || '') : (lowerTier.tier.uplinkLabel || '');
      const rightUplinkLabel = isDualLower ? (lowerTier.tier.rightPool.uplinkLabel || '') : '';
      const busLabel = isDualLower
        ? [leftNodes.length > 0 ? leftUplinkLabel : '', rightNodes.length > 0 ? rightUplinkLabel : ''].filter(Boolean).join(' / ')
        : leftUplinkLabel;

      if (linkStyle === 'bus' && (upper.length > 1 || lower.length > 1)) {
        const midLineY = (upper[0].y + upper[0].h + lower[0].y) / 2;
        const allX = [...upper, ...lower].map((n) => n.x + n.w / 2);
        const minX = Math.min(...allX);
        const maxX = Math.max(...allX);
        const busSpeed = Math.max(...lower.map((n) => Number(n.uplinkSpeedGbps) || 1), 1);

        links.push({
          id: `link_bus_${planeKey}_${t}`,
          plane: planeKey,
          speedGbps: busSpeed,
          fromId: upper[0].id,
          toId: lower[0].id,
          relatedIds: [...upper.map((n) => n.id), ...lower.map((n) => n.id)],
          path: `M ${minX} ${midLineY} L ${maxX} ${midLineY}`,
          label: busLabel,
          labelX: (minX + maxX) / 2,
          labelY: midLineY - 7,
          thick: true
        });
        upper.forEach((u, i) => {
          const ux = u.x + u.w / 2;
          links.push({
            id: `link_bus_u_${planeKey}_${t}_${i}`,
            plane: planeKey,
            speedGbps: busSpeed,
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
            subPlane: l.subPlane || undefined,
            speedGbps: Number(l.uplinkSpeedGbps) || busSpeed,
            fromId: upper[0].id,
            toId: l.id,
            relatedIds: [l.id, ...upper.map((n) => n.id)],
            path: `M ${lx} ${midLineY} L ${lx} ${l.y}`
          });
        });
      } else {
        const centerUpperIdx = Math.floor(upper.length / 2);
        const leftCenterId = leftNodes.length > 0 ? leftNodes[Math.floor(leftNodes.length / 2)].id : null;
        const rightCenterId = rightNodes.length > 0 ? rightNodes[Math.floor(rightNodes.length / 2)].id : null;
        let leftLabeled = false;
        let rightLabeled = false;
        upper.forEach((u, ui) => {
          lower.forEach((l, li) => {
            const x1 = u.x + u.w / 2;
            const y1 = u.y + u.h;
            const x2 = l.x + l.w / 2;
            const y2 = l.y;
            let lbl = '';
            if (ui === centerUpperIdx && !leftLabeled && l.id === leftCenterId) {
              lbl = leftUplinkLabel;
              leftLabeled = true;
            } else if (isDualLower && ui === centerUpperIdx && !rightLabeled && l.id === rightCenterId) {
              lbl = rightUplinkLabel;
              rightLabeled = true;
            }
            links.push({
              id: `link_clos_${planeKey}_${t}_${ui}_${li}`,
              plane: planeKey,
              subPlane: l.subPlane || undefined,
              speedGbps: Number(l.uplinkSpeedGbps) || 1,
              fromId: u.id,
              toId: l.id,
              path: `M ${x1} ${y1} L ${x2} ${y2}`,
              label: lbl,
              labelX: (x1 + x2) / 2,
              labelY: (y1 + y2) / 2 - 5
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
      const bottom = placed[placed.length - 1];
      if (planeKey === 'param' && bottom.tier.dualSubPools) {
        planeLeafAnchors.param = bottom.leftNodes || [];
        planeLeafAnchors.param_sto = bottom.rightNodes || [];
      } else {
        planeLeafAnchors[planeKey] = bottom.nodes;
      }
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
      const bizUpSpeed = (net.bizPlane?.agg?.enabled && Number(net.bizPlane.agg.count) > 0)
        ? (Number(net.bizPlane.agg.speedGbps) || 100)
        : (Number(net.bizPlane?.leaf?.uplinkSpeed) || 100);
      planeTopAnchors.biz.forEach((bNode, i) => {
        const bx = bNode.x + bNode.w / 2;
        const startX = coreMidX - 36 + i * 14;
        links.push({
          id: `link_core_to_biz_${i}`,
          plane: 'core',
          speedGbps: bizUpSpeed,
          fromId: coreSw.id,
          toId: bNode.id,
          path: `M ${startX} ${coreBottomY} L ${startX} ${northBusY - 4} L ${bx} ${northBusY - 4} L ${bx} ${bNode.y}`,
          label: i === 0 ? `${bizUpSpeed}GE 业务上联` : '',
          labelX: (startX + bx) / 2,
          labelY: northBusY - 10
        });
      });
    }

    if (planeTopAnchors.mgmt.length > 0) {
      const mgmtUpSpeed = (net.mgmtPlane?.agg?.enabled && Number(net.mgmtPlane.agg.count) > 0)
        ? (Number(net.mgmtPlane.agg.uplinkSpeed) || Number(net.mgmtPlane.agg.downlinkSpeed) || 25)
        : (Number(net.mgmtPlane?.leaf?.uplinkSpeed) || 10);
      planeTopAnchors.mgmt.forEach((mNode, i) => {
        const mxPos = mNode.x + mNode.w / 2;
        const startX = coreMidX + 36 + i * 12;
        links.push({
          id: `link_core_to_mgmt_${i}`,
          plane: 'mgmt',
          speedGbps: mgmtUpSpeed,
          fromId: coreSw.id,
          toId: mNode.id,
          path: `M ${startX} ${coreBottomY} L ${startX} ${northBusY + 3} L ${mxPos} ${northBusY + 3} L ${mxPos} ${mNode.y}`,
          label: i === 0 ? `${mgmtUpSpeed}GE 管理上联` : '',
          labelX: (startX + mxPos) / 2,
          labelY: northBusY - 2
        });
      });
    }
  }

  cursorY = midY + midZoneH;

  // =========================================================================
  // 跨平面正交汇流走廊 (Horizontal Bus Channels: 4 轨 / 5 轨动态自适应)
  // =========================================================================
  const hasParamStorageServers = servers.some(
    (s) => (s.category === 'param_storage' || s.category === 'storage_node') && Number(s.nics?.param?.ports) > 0
  );
  const corridorH = hasParamStorageServers ? 88 : 74;
  const corridorTopY = cursorY + 10;
  const laneOffsets = hasParamStorageServers
    ? {
        biz: corridorTopY + 10,
        param: corridorTopY + 24,
        param_sto: corridorTopY + 38,
        data: corridorTopY + 52,
        mgmt: corridorTopY + 66
      }
    : {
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

  const poolInnerX = poolZone.x + 16;
  const poolInnerW = poolZone.w - 32;

  let sx = poolInnerX;
  const serverNodes = [];

  sortedServers.forEach((s, idx) => {
    const availW = poolInnerW - Math.max(0, sortedServers.length - 1) * poolGap;
    const remainingMinW = (sortedServers.length - 1 - idx) * (minServerW + poolGap);
    const maxAllowedW = Math.max(minServerW, poolInnerX + poolInnerW - sx - remainingMinW);
    const rawW = idx === sortedServers.length - 1
      ? (poolInnerX + poolInnerW - sx)
      : Math.floor((getServerWeight(s) / weightSum) * availW);
    const w = Math.min(maxAllowedW, Math.max(minServerW, rawW));
    const isParamStoSrv = (s.category === 'param_storage' || s.category === 'storage_node') && Number(s.nics?.param?.ports) > 0;
    const paramPrefix = isParamStoSrv ? '入参' : '参数';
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
        detail: `${paramPrefix}:${s.nics?.param?.ports || 0}×${s.nics?.param?.speedGbps || 0}G | 数据:${s.nics?.data?.ports || 0}×${s.nics?.data?.speedGbps || 0}G | 业务:${s.nics?.biz?.ports || 0}×${s.nics?.biz?.speedGbps || 0}G | BMC:${s.nics?.mgmt?.ports || 0}×1G`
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

    const isParamStoLane = planeKey === 'param_sto';
    const leafList = isParamStoLane
      ? (policy.paramStorageMode === 'shared' ? planeLeafAnchors.param : planeLeafAnchors.param_sto)
      : (planeLeafAnchors[planeKey] || []);
    if (leafList.length === 0) return;

    const targetServers = serverNodes.filter((sn) => {
      const isStoParamSrv = (sn.category === 'param_storage' || sn.category === 'storage_node') && Number(sn.nics?.param?.ports) > 0;
      if (isParamStoLane) return isStoParamSrv;
      if (planeKey === 'param') return !isStoParamSrv && Number(sn.nics?.param?.ports) > 0;
      if (planeKey === 'biz' && policy.storagePlaneMode === 'converged') {
        return Number(sn.nics?.biz?.ports) > 0 || Number(sn.nics?.data?.ports) > 0;
      }
      return Number(sn.nics?.[planeKey]?.ports) > 0;
    });
    if (targetServers.length === 0) return;

    const laneY = laneOffsets[planeKey];
    const nicKey = isParamStoLane ? 'param' : planeKey;
    const basePlane = isParamStoLane ? 'param' : planeKey;
    const subPlane = isParamStoLane ? 'param_sto' : undefined;

    const leafXs = leafList.map((n) => n.x + n.w / 2);
    const isConvergedBiz = planeKey === 'biz' && policy.storagePlaneMode === 'converged';
    const srvAnchors = targetServers.map((sn) => {
      const rawPorts = Number(sn.nics?.[nicKey]?.ports || 0);
      const ports = isConvergedBiz ? (rawPorts + Number(sn.nics?.data?.ports || 0)) : rawPorts;
      const speed = nicKey === 'mgmt'
        ? 1
        : isConvergedBiz
          ? (rawPorts > 0
              ? (Number(sn.nics?.biz?.speedGbps) || Number(sn.nics?.data?.speedGbps) || 25)
              : (Number(sn.nics?.data?.speedGbps) || 25))
          : (Number(sn.nics?.[nicKey]?.speedGbps) || 1);
      return {
        node: sn,
        x: sn.x + sn.w * nicAnchorRatios[nicKey],
        y: sn.y,
        ports,
        speed
      };
    });

    const laneSpeed = Math.max(...srvAnchors.map((a) => a.speed), 1);
    const allXs = [...leafXs, ...srvAnchors.map((a) => a.x)];
    const minX = Math.min(...allXs);
    const maxX = Math.max(...allXs);
    const relatedIds = [...leafList.map((n) => n.id), ...targetServers.map((n) => n.id)];

    busChannels.push({
      id: `bus_${planeKey}`,
      plane: basePlane,
      subPlane,
      speedGbps: laneSpeed,
      x1: minX,
      x2: maxX,
      y: laneY,
      relatedIds
    });

    leafList.forEach((leaf, idx) => {
      const lx = leaf.x + leaf.w / 2;
      links.push({
        id: `link_leaf_bus_${planeKey}_${idx}`,
        plane: basePlane,
        subPlane,
        speedGbps: laneSpeed,
        fromId: leaf.id,
        toId: targetServers[0].id,
        relatedIds: [leaf.id, ...targetServers.map((n) => n.id)],
        path: `M ${lx} ${leaf.y + leaf.h} L ${lx} ${laneY}`
      });
    });

    srvAnchors.forEach((sa, idx) => {
      const portLabel = planeKey === 'mgmt'
        ? `${sa.ports}×1G BMC`
        : isParamStoLane
          ? `${sa.ports}×${sa.speed}GE 入参`
          : `${sa.ports}×${sa.speed}GE`;
      links.push({
        id: `link_bus_srv_${planeKey}_${idx}`,
        plane: basePlane,
        subPlane,
        speedGbps: sa.speed,
        fromId: leafList[0].id,
        toId: sa.node.id,
        relatedIds: [...leafList.map((n) => n.id), sa.node.id],
        path: `M ${sa.x} ${laneY} L ${sa.x} ${sa.y}`,
        label: portLabel,
        labelX: sa.x + 4,
        labelY: sa.y - 8,
        alignLeft: true
      });
    });
  }

  const lanesToConnect = hasParamStorageServers
    ? ['biz', 'param', 'param_sto', 'data', 'mgmt']
    : ['biz', 'param', 'data', 'mgmt'];
  lanesToConnect.forEach(connectPlaneToServers);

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
    busChannels,
    subPoolDividers
  };
}
