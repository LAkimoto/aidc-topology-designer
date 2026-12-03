/**
 * 智算数据中心端口配比校验、收敛比计算、一键智能配平与光模块 BOM 估算器
 */

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function formatRatio(downBw, upBw) {
  if (downBw <= 0) return 'N/A';
  if (upBw <= 0) return '无上联';
  const r = downBw / upBw;
  if (r <= 1.02) return '1 : 1.0 (无收敛)';
  return `1 : ${r.toFixed(2)}`;
}

/**
 * 汇总分析整个拓扑配置的端口、收敛比、告警与 BOM 清单
 */
export function validateAndSummarize(config) {
  const servers = config.servers || [];
  const net = config.networkDevices || {};
  const policy = config.architecturePolicy || {};

  // 1. 汇总各类服务器数量与各平面端口需求
  let totalServers = 0;
  let totalGpuServers = 0;
  let totalGpuCards = 0;
  let totalCpuServers = 0;
  let totalParamStorageNodes = 0;
  let totalStorageNodes = 0;
  let totalOpsNodes = 0;

  let reqParamCalcPorts = 0;
  let reqParamCalcBw = 0;
  let reqParamStoPorts = 0;
  let reqParamStoBw = 0;
  let reqDataPorts = 0;
  let reqDataBw = 0;
  let reqBizPorts = 0;
  let reqBizBw = 0;
  let reqSrvMgmtPorts = 0;

  const cableStats = {}; // key: `${plane}_${speedGbps}` -> { speedGbps, plane, links, transceivers, media }

  function addLinks(plane, speedGbps, count, mediaHint) {
    if (!count || count <= 0 || !speedGbps) return;
    const key = `${plane}_${speedGbps}`;
    if (!cableStats[key]) {
      cableStats[key] = {
        plane,
        speedGbps,
        links: 0,
        transceivers: 0,
        media: mediaHint || inferMedia(speedGbps)
      };
    }
    cableStats[key].links += count;
    cableStats[key].transceivers += count * 2;
  }

  function inferMedia(speedGbps) {
    if (speedGbps >= 400) return `${speedGbps}G OSFP/QSFP-DD 光模块 + 单/多模光纤`;
    if (speedGbps >= 100) return `${speedGbps}G QSFP28/QSFP56 光模块/AOC`;
    if (speedGbps >= 25) return `${speedGbps}G SFP28 光模块/DAC`;
    if (speedGbps >= 10) return `${speedGbps}G SFP+ 光模块/DAC`;
    return '1GE RJ45 超六类网线 (Cat6A)';
  }

  for (const s of servers) {
    const c = num(s.count);
    if (c <= 0) continue;
    totalServers += c;
    if (s.category === 'gpu_server') {
      totalGpuServers += c;
      // 若参数口为8则按8卡估算，否则按参数口或4卡估算
      const pPorts = num(s.nics?.param?.ports);
      totalGpuCards += c * (pPorts >= 8 ? 8 : pPorts >= 4 ? 4 : pPorts > 0 ? pPorts * 2 : 8);
    } else if (s.category === 'cpu_server') {
      totalCpuServers += c;
    } else if (s.category === 'param_storage') {
      totalParamStorageNodes += c;
    } else if (s.category === 'storage_node') {
      totalStorageNodes += c;
    } else {
      totalOpsNodes += c;
    }

    const pP = num(s.nics?.param?.ports);
    const pS = num(s.nics?.param?.speedGbps);
    const dP = num(s.nics?.data?.ports);
    const dS = num(s.nics?.data?.speedGbps);
    const bP = num(s.nics?.biz?.ports);
    const bS = num(s.nics?.biz?.speedGbps);
    const mP = num(s.nics?.mgmt?.ports);

    const isParamStorageNode = (s.category === 'param_storage' || s.category === 'storage_node') && pP > 0;
    if (isParamStorageNode) {
      reqParamStoPorts += c * pP;
      reqParamStoBw += c * pP * pS;
      addLinks('高性能存储入参接入', pS, c * pP);
    } else if (pP > 0) {
      reqParamCalcPorts += c * pP;
      reqParamCalcBw += c * pP * pS;
      addLinks('参数面计算接入', pS, c * pP);
    }

    if (policy.storagePlaneMode === 'converged') {
      reqBizPorts += c * (bP + dP);
      reqBizBw += c * (bP * bS + dP * dS);
      addLinks('业务/存储融合接入', bS || dS, c * (bP + dP));
    } else {
      reqDataPorts += c * dP;
      reqDataBw += c * dP * dS;
      reqBizPorts += c * bP;
      reqBizBw += c * bP * bS;
      if (policy.storagePlaneMode !== 'none') {
        addLinks('数据面接入', dS, c * dP);
      }
      addLinks('业务面接入', bS, c * bP);
    }

    reqSrvMgmtPorts += c * mP;
    addLinks('带外管理(BMC)', 1, c * mP);
  }

  const reqParamPorts = reqParamCalcPorts + reqParamStoPorts;
  const reqParamBw = reqParamCalcBw + reqParamStoBw;

  // 2. 统计网络设备总数（同时用于管理面 Mgmt 端口自动核算）
  const wan = net.wanAndCore || {};
  const param = net.paramPlane || {};
  const data = net.dataPlane || {};
  const biz = net.bizPlane || {};
  const mgmt = net.mgmtPlane || {};

  const paramStorageMode = policy.paramStorageMode === 'shared' ? 'shared' : 'dedicated';

  const routerCount = wan.routers?.enabled ? num(wan.routers.count) : 0;
  const fwCount = wan.firewalls?.enabled ? num(wan.firewalls.count) : 0;
  const lbCount = wan.loadBalancers?.enabled ? num(wan.loadBalancers.count) : 0;
  const coreCount = num(wan.coreSwitches?.count);

  const paramCoreCount = (policy.paramPlaneTopology === 'rail_optimized_3tier' || param.core?.enabled) ? num(param.core?.count) : 0;
  const paramSpineCount = num(param.spine?.count);
  const paramLeafCount = num(param.leaf?.count);
  const paramStoLeafCount = paramStorageMode === 'dedicated' ? num(param.storageLeaf?.count) : 0;

  const dataSpineCount = policy.storagePlaneMode === 'dedicated' ? num(data.spine?.count) : 0;
  const dataLeafCount = (policy.storagePlaneMode === 'converged' || policy.storagePlaneMode === 'none') ? 0 : num(data.leaf?.count);

  const bizAggCount = biz.agg?.enabled ? num(biz.agg.count) : 0;
  const bizLeafCount = num(biz.leaf?.count);

  const mgmtAggCount = mgmt.agg?.enabled ? num(mgmt.agg.count) : 0;
  const mgmtLeafCount = num(mgmt.leaf?.count);

  const totalSwitches =
    coreCount +
    paramCoreCount + paramSpineCount + paramLeafCount + paramStoLeafCount +
    dataSpineCount + dataLeafCount +
    bizAggCount + bizLeafCount +
    mgmtAggCount + mgmtLeafCount;

  const totalNetMgmtPorts =
    routerCount + fwCount + lbCount + coreCount +
    paramCoreCount + paramSpineCount + paramLeafCount + paramStoLeafCount +
    dataSpineCount + dataLeafCount +
    bizAggCount + bizLeafCount + mgmtAggCount;

  const totalMgmtReqPorts = reqSrvMgmtPorts + totalNetMgmtPorts;
  addLinks('带外管理(网元Mgmt)', 1, totalNetMgmtPorts);

  const alerts = [];
  const planeStatus = {};

  // 3. 参数面校验（支持计算 Leaf 与独立 Param-Sto-Leaf 分池 / 混插双模式）
  const pLeafDownCap = paramLeafCount * num(param.leaf?.downlinkPorts, 32);
  const pLeafUpCap = paramLeafCount * num(param.leaf?.uplinkPorts, 32);
  const pLeafSpeed = num(param.leaf?.speedGbps, 400);

  const pStoLeafDownCap = paramStoLeafCount * num(param.storageLeaf?.downlinkPorts, 16);
  const pStoLeafUpCap = paramStoLeafCount * num(param.storageLeaf?.uplinkPorts, 16);
  const pStoLeafSpeed = num(param.storageLeaf?.speedGbps, pLeafSpeed);

  const pSpinePorts = num(param.spine?.ports, 64);
  const pSpineSpeed = num(param.spine?.speedGbps, pLeafSpeed);
  const pSpineCap = paramSpineCount * pSpinePorts;

  const pTotalDownCap = paramStorageMode === 'dedicated' ? (pLeafDownCap + pStoLeafDownCap) : pLeafDownCap;
  const bwUpPlan = paramStorageMode === 'dedicated'
    ? (pLeafUpCap * pLeafSpeed + pStoLeafUpCap * pStoLeafSpeed)
    : (pLeafUpCap * pLeafSpeed);
  const bwSpine = pSpineCap * pSpineSpeed;
  const pRatio = formatRatio(reqParamBw, Math.min(bwUpPlan, bwSpine));

  const calcReqTarget = paramStorageMode === 'dedicated' ? reqParamCalcPorts : reqParamPorts;
  const pCalcUtil = pLeafDownCap > 0 ? Math.round((calcReqTarget / pLeafDownCap) * 100) : 0;
  const pStoUtil = pStoLeafDownCap > 0 ? Math.round((reqParamStoPorts / pStoLeafDownCap) * 100) : 0;
  const pUtil = pTotalDownCap > 0 ? Math.round((reqParamPorts / pTotalDownCap) * 100) : 0;

  let pState = 'ok';
  let pDeficit = 0;

  if (reqParamPorts > 0 || paramStoLeafCount > 0) {
    if (pLeafDownCap < calcReqTarget) {
      pState = 'err';
      pDeficit += (calcReqTarget - pLeafDownCap);
      alerts.push({
        level: 'err',
        plane: '参数面',
        message: paramStorageMode === 'shared'
          ? `参数面 Leaf（计算+入参混插）下行端口不足：需要 ${calcReqTarget} 口（计算${reqParamCalcPorts}+入参${reqParamStoPorts}），当前仅 ${pLeafDownCap} 口（缺口 ${calcReqTarget - pLeafDownCap} 口）。`
          : `参数面计算 Leaf 下行端口不足：需要 ${calcReqTarget} 口，当前仅 ${pLeafDownCap} 口（缺口 ${calcReqTarget - pLeafDownCap} 口）。`
      });
    }

    if (paramStorageMode === 'dedicated') {
      if (reqParamStoPorts > 0 && pStoLeafDownCap < reqParamStoPorts) {
        pState = 'err';
        pDeficit += (reqParamStoPorts - pStoLeafDownCap);
        alerts.push({
          level: 'err',
          plane: '参数面',
          message: `参数面存储 Leaf (Param-Sto-Leaf) 下行端口不足：需要 ${reqParamStoPorts} 口，当前仅 ${pStoLeafDownCap} 口（缺口 ${reqParamStoPorts - pStoLeafDownCap} 口）。`
        });
      }
      if (paramStoLeafCount > 0 && paramStoLeafCount % 2 !== 0) {
        if (pState === 'ok') pState = 'warn';
        alerts.push({
          level: 'warn',
          plane: '参数面',
          message: `参数面存储 Leaf (Param-Sto-Leaf) 数量为奇数（${paramStoLeafCount}台），建议成对偶数部署（≥2 台）以满足存储双归 M-LAG / 多路径高可用。`
        });
      }
    }

    if (paramSpineCount > 0 && bwSpine < bwUpPlan) {
      if (pState !== 'err') pState = 'warn';
      alerts.push({
        level: 'warn',
        plane: '参数面',
        message: `参数面 Spine 总上联带宽（${bwSpine}G）小于 Leaf 规划总上联带宽（${bwUpPlan}G），实际联合收敛比为 ${pRatio}。`
      });
    }

    const totalParamLeaves = paramLeafCount + paramStoLeafCount;
    if (paramCoreCount === 0 && paramSpineCount > 0 && totalParamLeaves > 0 && pSpinePorts < totalParamLeaves) {
      if (pState !== 'err') pState = 'warn';
      alerts.push({
        level: 'warn',
        plane: '参数面',
        message: `单台参数面 Spine 端口数（${pSpinePorts}）小于 Leaf 总数（${totalParamLeaves}台），二层架构无法实现全互联单跳直达，建议升级高密 Spine 或启用三层 Core-Spine-Leaf。`
      });
    }

    // Rail 轨整除校验：严格仅针对计算 Leaf 台数，不混入独立 Param-Sto-Leaf 台数
    const rails = num(policy.railsCount, 8);
    if (policy.paramPlaneTopology?.includes('rail') && rails > 0 && paramLeafCount > 0 && paramLeafCount % rails !== 0) {
      if (pState === 'ok') pState = 'warn';
      alerts.push({
        level: 'warn',
        plane: '参数面',
        message: `已开启 ${rails} 轨 Rail-Optimized 架构，但参数面计算 Leaf 数量（${paramLeafCount}台）不是 ${rails} 的整数倍，建议调整为 ${Math.ceil(paramLeafCount / rails) * rails} 台。`
      });
    }

    if (paramSpineCount > 0) {
      const pFabricCalcLinks = Math.min(pLeafUpCap, pSpineCap);
      addLinks('参数面 Spine-Leaf 互联', pLeafSpeed, pFabricCalcLinks);
      if (paramStorageMode === 'dedicated' && paramStoLeafCount > 0) {
        const remSpine = Math.max(0, pSpineCap - pFabricCalcLinks);
        const pFabricStoLinks = remSpine > 0 ? Math.min(pStoLeafUpCap, remSpine) : Math.min(pStoLeafUpCap, pSpineCap);
        addLinks('高性能存储入参 Spine-StoLeaf 互联', pStoLeafSpeed, pFabricStoLinks);
      }
      if (paramCoreCount > 0) {
        const pCoreLinks = Math.min(paramCoreCount * num(param.core?.ports, 64), Math.floor(pSpineCap / 2));
        addLinks('参数面 Core-Spine 互联', num(param.core?.speedGbps, pLeafSpeed), pCoreLinks);
      }
    }
  }

  planeStatus.param = {
    state: pState,
    reqPorts: reqParamPorts,
    reqCalcPorts: reqParamCalcPorts,
    reqStoPorts: reqParamStoPorts,
    capPorts: pTotalDownCap,
    capCalcPorts: pLeafDownCap,
    capStoPorts: pStoLeafDownCap,
    utilPct: pUtil,
    calcUtilPct: pCalcUtil,
    stoUtilPct: pStoUtil,
    ratio: pRatio,
    switches: paramCoreCount + paramSpineCount + paramLeafCount + paramStoLeafCount,
    summary: pState === 'err'
      ? `缺口 ${pDeficit} 口`
      : `${pUtil}% · ${pRatio.split(' ')[0] === '1' ? pRatio.replace(' (无收敛)', '') : pRatio}`
  };

  // 4. 数据面校验（支持独立二层 / 单层 / 融合 / 全量入参免建 none）
  let dState = 'ok';
  const dLeafDownCap = dataLeafCount * num(data.leaf?.downlinkPorts, 32);
  const dLeafUpCap = dataLeafCount * num(data.leaf?.uplinkPorts, 16);
  const dSpineCap = dataSpineCount * num(data.spine?.ports, 64);
  const dSpeed = num(data.leaf?.speedGbps, 200);
  const isDataAutoHidden = policy.storagePlaneMode === 'none' ||
    (policy.autoHideEmptyDataPlane !== false && reqDataPorts === 0 && dataLeafCount === 0);
  const dFabricLinks = policy.storagePlaneMode === 'dedicated' ? Math.min(dLeafUpCap, dSpineCap) : 0;
  const dRatio = policy.storagePlaneMode === 'converged'
    ? '已融合至业务面'
    : (isDataAutoHidden && reqDataPorts === 0)
      ? '全量入参免建'
      : policy.storagePlaneMode === 'dedicated'
        ? formatRatio(reqDataBw, dFabricLinks * dSpeed)
        : policy.storagePlaneMode === 'single_tier'
          ? '单层直连'
          : '全量入参免建';
  const dUtil = dLeafDownCap > 0 ? Math.round((reqDataPorts / dLeafDownCap) * 100) : 0;

  if (policy.storagePlaneMode === 'none') {
    if (reqDataPorts > 0) {
      dState = 'warn';
      alerts.push({
        level: 'warn',
        plane: '数据面',
        message: `数据面已设为「不建独立数据面（全量存储入参）」，但当前仍有 ${reqDataPorts} 个数据面网卡口未清零，建议将存储迁移至参数面入参或恢复独立数据面。`
      });
    }
  } else if (policy.storagePlaneMode !== 'converged' && reqDataPorts > 0) {
    if (dLeafDownCap < reqDataPorts) {
      dState = 'err';
      alerts.push({
        level: 'err',
        plane: '数据面',
        message: `数据面存储 Leaf 下行端口不足：需要 ${reqDataPorts} 口，当前仅 ${dLeafDownCap} 口（缺口 ${reqDataPorts - dLeafDownCap} 口）。`
      });
    }
    if (policy.storagePlaneMode === 'dedicated' && dataSpineCount > 0 && dSpineCap < dLeafUpCap) {
      if (dState !== 'err') dState = 'warn';
      alerts.push({
        level: 'warn',
        plane: '数据面',
        message: `存储 Spine 总端口（${dSpineCap}）小于存储 Leaf 上联口总数（${dLeafUpCap}），实际收敛比 ${dRatio}。`
      });
    }
    addLinks('数据面 Spine-Leaf 互联', dSpeed, dFabricLinks);
  }
  planeStatus.data = {
    state: dState,
    reqPorts: reqDataPorts,
    capPorts: dLeafDownCap,
    utilPct: dUtil,
    ratio: dRatio,
    switches: dataSpineCount + dataLeafCount,
    summary: policy.storagePlaneMode === 'converged'
      ? '融合模式'
      : (isDataAutoHidden && reqDataPorts === 0)
        ? '全量入参免建'
        : policy.storagePlaneMode === 'none'
          ? '免建(有待迁移口)'
          : (dState === 'err' ? `缺口 ${reqDataPorts - dLeafDownCap} 口` : `${dUtil}% · ${dRatio}`)
  };

  // 5. 业务面校验
  let bState = 'ok';
  const bLeafDownCap = bizLeafCount * num(biz.leaf?.downlinkPorts, 48);
  const bLeafUpCap = bizLeafCount * num(biz.leaf?.uplinkPorts, 8);
  const bUpSpeed = num(biz.leaf?.uplinkSpeed, 100);
  const bAggCap = bizAggCount * num(biz.agg?.downlinkPorts, 28);
  const bCoreCap = coreCount * num(wan.coreSwitches?.downlinkPorts, 32);
  const bUpperCap = bizAggCount > 0 ? bAggCap : bCoreCap;
  const bUpperLinks = Math.min(bLeafUpCap, bUpperCap);
  const bRatio = formatRatio(reqBizBw, bUpperLinks * bUpSpeed);
  const bUtil = bLeafDownCap > 0 ? Math.round((reqBizPorts / bLeafDownCap) * 100) : 0;

  if (reqBizPorts > 0) {
    if (bLeafDownCap < reqBizPorts) {
      bState = 'err';
      alerts.push({
        level: 'err',
        plane: '业务面',
        message: `业务面 ToR 下行端口不足：需要 ${reqBizPorts} 口，当前仅 ${bLeafDownCap} 口（缺口 ${reqBizPorts - bLeafDownCap} 口）。`
      });
    }
    if (bizLeafCount > 0 && bizLeafCount % 2 !== 0) {
      if (bState === 'ok') bState = 'warn';
      alerts.push({
        level: 'warn',
        plane: '业务面',
        message: `业务接入 ToR 数量为奇数（${bizLeafCount}台），建议成对配置（偶数）以支持 M-LAG 双活接入。`
      });
    }
    addLinks('业务面 ToR 上联', bUpSpeed, bUpperLinks);
    if (bizAggCount > 0) {
      addLinks('业务汇聚上联核心', num(biz.agg?.speedGbps, 100), bizAggCount * num(biz.agg?.uplinkPorts, 4));
    }
  }
  planeStatus.biz = {
    state: bState,
    reqPorts: reqBizPorts,
    capPorts: bLeafDownCap,
    utilPct: bUtil,
    ratio: bRatio,
    switches: bizAggCount + bizLeafCount,
    summary: bState === 'err' ? `缺口 ${reqBizPorts - bLeafDownCap} 口` : `${bUtil}% · ${bRatio.replace(' (无收敛)', '')}`
  };

  // 6. 管理面校验（服务器 BMC + 全网交换机/安全设备 Mgmt 口）
  let mState = 'ok';
  const mLeafDownCap = mgmtLeafCount * num(mgmt.leaf?.downlinkPorts, 48);
  const mUtil = mLeafDownCap > 0 ? Math.round((totalMgmtReqPorts / mLeafDownCap) * 100) : 0;
  if (mLeafDownCap < totalMgmtReqPorts) {
    mState = 'err';
    alerts.push({
      level: 'err',
      plane: '管理面',
      message: `带外管理 OOB ToR 端口不足：服务器BMC(${reqSrvMgmtPorts}) + 网元Mgmt(${totalNetMgmtPorts}) 共需 ${totalMgmtReqPorts} 口，当前仅 ${mLeafDownCap} 口。`
    });
  }
  addLinks('管理面 ToR 上联', num(mgmt.leaf?.uplinkSpeed, 10), mgmtLeafCount * Math.min(2, num(mgmt.leaf?.uplinkPorts, 4)));

  planeStatus.mgmt = {
    state: mState,
    reqPorts: totalMgmtReqPorts,
    srvBmcPorts: reqSrvMgmtPorts,
    netMgmtPorts: totalNetMgmtPorts,
    capPorts: mLeafDownCap,
    utilPct: mUtil,
    switches: mgmtAggCount + mgmtLeafCount,
    summary: mState === 'err' ? `缺口 ${totalMgmtReqPorts - mLeafDownCap} 口` : `${mUtil}% (${totalMgmtReqPorts}/${mLeafDownCap})`
  };

  // 核心与外网区状态
  const coreTotalDevices = routerCount + fwCount + lbCount + coreCount;
  if (coreCount < 2) {
    alerts.push({
      level: 'warn',
      plane: '核心外网',
      message: '核心交换机数量少于 2 台，生产级智算中心建议至少配置 2 台组成 M-LAG/堆叠冗余。'
    });
  }
  planeStatus.core = {
    state: coreCount < 2 ? 'warn' : 'ok',
    switches: coreCount,
    totalDevices: coreTotalDevices,
    summary: `${coreCount} 核心 + ${routerCount + fwCount + lbCount} 边界`
  };

  if (alerts.length === 0) {
    alerts.push({
      level: 'ok',
      plane: '全网校验',
      message: '全部五大网络平面端口容量、M-LAG 成对约束及收敛比校验通过，可直接导出交付拓扑图。'
    });
  }

  // 7. 生成设备 BOM 列表
  const deviceBom = [];
  for (const s of servers) {
    if (num(s.count) > 0) {
      const isParamStoSrv = (s.category === 'param_storage' || s.category === 'storage_node') && num(s.nics?.param?.ports) > 0;
      const paramLabel = isParamStoSrv ? '入参' : '参数';
      deviceBom.push({
        domain: '南向资源池',
        role: s.name,
        model: s.model,
        count: num(s.count),
        note: `${paramLabel}${num(s.nics?.param?.ports)}×${num(s.nics?.param?.speedGbps)}G / 数据${num(s.nics?.data?.ports)}×${num(s.nics?.data?.speedGbps)}G / 业务${num(s.nics?.biz?.ports)}×${num(s.nics?.biz?.speedGbps)}G`
      });
    }
  }
  if (routerCount > 0) deviceBom.push({ domain: '核心与外网', role: '出口路由器', model: wan.routers.model, count: routerCount, note: `${wan.routers.uplinkSpeed}GE 外网互联` });
  if (fwCount > 0) deviceBom.push({ domain: '核心与外网', role: '边界防火墙', model: wan.firewalls.model, count: fwCount, note: 'HA 双机热备' });
  if (lbCount > 0) deviceBom.push({ domain: '核心与外网', role: '负载均衡 LB', model: wan.loadBalancers.model, count: lbCount, note: '旁挂集群' });
  if (coreCount > 0) deviceBom.push({ domain: '核心与外网', role: '核心交换机', model: wan.coreSwitches.model, count: coreCount, note: 'M-LAG/堆叠核心' });

  if (paramCoreCount > 0) deviceBom.push({ domain: '参数面', role: '参数面 Core', model: param.core.model, count: paramCoreCount, note: `${param.core.ports}×${param.core.speedGbps}GE` });
  if (paramSpineCount > 0) deviceBom.push({ domain: '参数面', role: '参数面 Spine', model: param.spine.model, count: paramSpineCount, note: `${param.spine.ports}×${param.spine.speedGbps}GE` });
  if (paramLeafCount > 0) deviceBom.push({ domain: '参数面', role: '参数面 Leaf', model: param.leaf.model, count: paramLeafCount, note: `${param.leaf.downlinkPorts}下+${param.leaf.uplinkPorts}上 (${param.leaf.speedGbps}GE)` });
  if (paramStoLeafCount > 0) deviceBom.push({ domain: '参数面', role: '参数面存储 Leaf (Param-Sto-Leaf)', model: param.storageLeaf?.model || '32×400GE 无损存储接入交换机', count: paramStoLeafCount, note: `${num(param.storageLeaf?.downlinkPorts, 16)}下+${num(param.storageLeaf?.uplinkPorts, 16)}上 (${num(param.storageLeaf?.speedGbps, pLeafSpeed)}GE)` });

  if (dataSpineCount > 0) deviceBom.push({ domain: '数据面', role: '存储 Spine', model: data.spine.model, count: dataSpineCount, note: `${data.spine.ports}×${data.spine.speedGbps}GE` });
  if (dataLeafCount > 0) deviceBom.push({ domain: '数据面', role: '存储 Leaf', model: data.leaf.model, count: dataLeafCount, note: `${data.leaf.downlinkPorts}下+${data.leaf.uplinkPorts}上 (${data.leaf.speedGbps}GE)` });

  if (bizAggCount > 0) deviceBom.push({ domain: '业务面', role: '业务汇聚 Agg', model: biz.agg.model, count: bizAggCount, note: `${biz.agg.downlinkPorts}下+${biz.agg.uplinkPorts}上 (${biz.agg.speedGbps}GE)` });
  if (bizLeafCount > 0) deviceBom.push({ domain: '业务面', role: '业务接入 ToR', model: biz.leaf.model, count: bizLeafCount, note: `${biz.leaf.downlinkPorts}×${biz.leaf.downlinkSpeed}G + ${biz.leaf.uplinkPorts}×${biz.leaf.uplinkSpeed}G` });

  if (mgmtAggCount > 0) deviceBom.push({ domain: '管理面', role: '管理汇聚 Agg', model: mgmt.agg.model, count: mgmtAggCount, note: `${mgmt.agg.downlinkPorts}×${mgmt.agg.downlinkSpeed}G` });
  if (mgmtLeafCount > 0) deviceBom.push({ domain: '管理面', role: '带外 OOB ToR', model: mgmt.leaf.model, count: mgmtLeafCount, note: `${mgmt.leaf.downlinkPorts}×1GE + ${mgmt.leaf.uplinkPorts}×${mgmt.leaf.uplinkSpeed}G` });

  const cableBom = Object.values(cableStats).sort((a, b) => b.speedGbps - a.speedGbps);

  return {
    totals: {
      servers: totalServers,
      gpuServers: totalGpuServers,
      gpuCards: totalGpuCards,
      cpuServers: totalCpuServers,
      paramStorageNodes: totalParamStorageNodes,
      storageNodes: totalStorageNodes,
      opsNodes: totalOpsNodes,
      switches: totalSwitches,
      securityAndWan: routerCount + fwCount + lbCount,
      totalLinks: cableBom.reduce((acc, c) => acc + c.links, 0)
    },
    planeStatus,
    alerts,
    deviceBom,
    cableBom
  };
}

/**
 * 智能推算配平算法：根据当前服务器规模与各平面交换机单台端口规格，一键自动推算推荐交换机数量
 */
export function autoBalanceSwitches(config) {
  const summary = validateAndSummarize(config);
  const net = config.networkDevices;
  const policy = config.architecturePolicy;

  if (!net.paramPlane.storageLeaf) {
    net.paramPlane.storageLeaf = {
      enabled: false,
      model: '32×400GE 无损存储接入交换机',
      count: 0,
      downlinkPorts: 16,
      uplinkPorts: 16,
      speedGbps: num(net.paramPlane.leaf?.speedGbps, 400),
      mlag: true
    };
  }

  // 1. 参数面配平（支持独立 Param-Sto-Leaf 分池与混插合用双模式，联合推算共享 Spine）
  const paramStorageMode = policy.paramStorageMode === 'shared' ? 'shared' : 'dedicated';
  const reqParamTotal = summary.planeStatus.param.reqPorts;
  const reqCalc = summary.planeStatus.param.reqCalcPorts;
  const reqSto = summary.planeStatus.param.reqStoPorts;

  if (reqParamTotal > 0) {
    const leafDown = Math.max(1, num(net.paramPlane.leaf.downlinkPorts, 32));
    const leafUp = Math.max(1, num(net.paramPlane.leaf.uplinkPorts, 32));
    const stoLeafDown = Math.max(1, num(net.paramPlane.storageLeaf.downlinkPorts, 16));
    const stoLeafUp = Math.max(1, num(net.paramPlane.storageLeaf.uplinkPorts, 16));
    const spinePorts = Math.max(1, num(net.paramPlane.spine.ports, 64));
    const rails = policy.paramPlaneTopology?.includes('rail') ? Math.max(1, num(policy.railsCount, 8)) : 2;

    const calcTarget = paramStorageMode === 'shared' ? reqParamTotal : reqCalc;
    let calcLeaf = 0;
    if (calcTarget > 0) {
      calcLeaf = Math.ceil(calcTarget / leafDown);
      if (calcLeaf < rails && calcTarget >= rails) {
        calcLeaf = rails;
      } else if (calcLeaf > rails) {
        calcLeaf = Math.ceil(calcLeaf / rails) * rails;
      } else {
        calcLeaf = Math.max(2, calcLeaf % 2 === 0 ? calcLeaf : calcLeaf + 1);
      }
    }

    let calcStoLeaf = 0;
    if (paramStorageMode === 'dedicated' && reqSto > 0) {
      calcStoLeaf = Math.max(2, Math.ceil(reqSto / stoLeafDown));
      if (calcStoLeaf % 2 !== 0) calcStoLeaf += 1;
      net.paramPlane.storageLeaf.enabled = true;
      net.paramPlane.storageLeaf.count = calcStoLeaf;
    } else {
      net.paramPlane.storageLeaf.enabled = false;
      net.paramPlane.storageLeaf.count = 0;
    }

    const leafSpeed = Math.max(1, num(net.paramPlane.leaf.speedGbps, 400));
    const stoLeafSpeed = Math.max(1, num(net.paramPlane.storageLeaf.speedGbps, leafSpeed));
    const spineSpeed = Math.max(1, num(net.paramPlane.spine.speedGbps, leafSpeed));
    const totalUpLinks = calcLeaf * leafUp + calcStoLeaf * stoLeafUp;
    const bwUpPlan = calcLeaf * leafUp * leafSpeed + calcStoLeaf * stoLeafUp * stoLeafSpeed;
    let calcSpine = totalUpLinks > 0
      ? Math.max(2, Math.ceil(totalUpLinks / spinePorts), Math.ceil(bwUpPlan / (spinePorts * spineSpeed)))
      : 0;
    if (calcSpine > 0 && calcSpine % 2 !== 0) calcSpine += 1;

    net.paramPlane.leaf.count = calcLeaf;
    net.paramPlane.spine.count = calcSpine;

    if (policy.paramPlaneTopology === 'rail_optimized_3tier') {
      net.paramPlane.core.enabled = true;
      const corePorts = Math.max(1, num(net.paramPlane.core.ports, 64));
      let calcCore = Math.max(4, Math.ceil((calcSpine * (spinePorts / 2)) / corePorts));
      if (calcCore % 2 !== 0) calcCore += 1;
      net.paramPlane.core.count = calcCore;
    } else {
      net.paramPlane.core.enabled = false;
      net.paramPlane.core.count = 0;
    }
  } else {
    net.paramPlane.leaf.count = 0;
    net.paramPlane.storageLeaf.count = 0;
    net.paramPlane.storageLeaf.enabled = false;
    net.paramPlane.spine.count = 0;
    net.paramPlane.core.count = 0;
  }

  // 2. 数据面配平
  const reqData = summary.planeStatus.data.reqPorts;
  if (policy.storagePlaneMode !== 'converged' && policy.storagePlaneMode !== 'none' && reqData > 0) {
    const dLeafDown = Math.max(1, num(net.dataPlane.leaf.downlinkPorts, 32));
    const dLeafUp = Math.max(1, num(net.dataPlane.leaf.uplinkPorts, 16));
    const dSpinePorts = Math.max(1, num(net.dataPlane.spine.ports, 64));

    let calcDataLeaf = Math.max(2, Math.ceil(reqData / dLeafDown));
    if (calcDataLeaf % 2 !== 0) calcDataLeaf += 1;
    net.dataPlane.leaf.count = calcDataLeaf;

    if (policy.storagePlaneMode === 'dedicated') {
      let calcDataSpine = Math.max(2, Math.ceil((calcDataLeaf * dLeafUp) / dSpinePorts));
      if (calcDataSpine % 2 !== 0) calcDataSpine += 1;
      net.dataPlane.spine.count = calcDataSpine;
    } else {
      net.dataPlane.spine.count = 0;
    }
  } else {
    net.dataPlane.leaf.count = 0;
    net.dataPlane.spine.count = 0;
  }

  // 3. 业务面配平（预留约 15% 余量，强制偶数 M-LAG 成对）
  const reqBiz = summary.planeStatus.biz.reqPorts;
  if (reqBiz > 0) {
    const bLeafDown = Math.max(1, num(net.bizPlane.leaf.downlinkPorts, 48));
    let calcBizLeaf = Math.max(2, Math.ceil((reqBiz * 1.1) / bLeafDown));
    if (calcBizLeaf % 2 !== 0) calcBizLeaf += 1;
    net.bizPlane.leaf.count = calcBizLeaf;

    if (calcBizLeaf > 4) {
      net.bizPlane.agg.enabled = true;
      const bAggDown = Math.max(1, num(net.bizPlane.agg.downlinkPorts, 28));
      const bUpTotal = calcBizLeaf * Math.min(4, num(net.bizPlane.leaf.uplinkPorts, 8));
      let calcBizAgg = Math.max(2, Math.ceil(bUpTotal / bAggDown));
      if (calcBizAgg % 2 !== 0) calcBizAgg += 1;
      net.bizPlane.agg.count = calcBizAgg;
    } else {
      net.bizPlane.agg.enabled = false;
      net.bizPlane.agg.count = 0;
    }
  }

  // 4. 管理面配平（重算所有网元后的精确带外口数 + 15% 余量）
  const updated = validateAndSummarize(config);
  const reqMgmt = updated.planeStatus.mgmt.reqPorts;
  const mLeafDown = Math.max(1, num(net.mgmtPlane.leaf.downlinkPorts, 48));
  let calcMgmtLeaf = Math.max(2, Math.ceil((reqMgmt * 1.15) / mLeafDown));
  if (calcMgmtLeaf % 2 !== 0) calcMgmtLeaf += 1;
  net.mgmtPlane.leaf.count = calcMgmtLeaf;

  if (calcMgmtLeaf > 4) {
    net.mgmtPlane.agg.enabled = true;
    net.mgmtPlane.agg.count = Math.max(2, Math.ceil((calcMgmtLeaf * 2) / Math.max(1, num(net.mgmtPlane.agg.downlinkPorts, 24))));
    if (net.mgmtPlane.agg.count % 2 !== 0) net.mgmtPlane.agg.count += 1;
  } else {
    net.mgmtPlane.agg.enabled = false;
    net.mgmtPlane.agg.count = 0;
  }

  return config;
}
