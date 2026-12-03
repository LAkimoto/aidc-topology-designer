/**
 * 设备款型预设字典（服务器 + 各平面交换机 + 边界安全设备）
 * 采用「通用端口规格 + 常见厂商别名参考」，并允许用户自由修改任意字段。
 */

export const SERVER_TEMPLATES = [
  {
    key: 'gpu_8x400',
    category: 'gpu_server',
    label: '8卡 400G 旗舰训推 GPU 服务器',
    name: 'AI 旗舰训推 GPU 节点',
    model: '8×GPU 训推服务器 (H800/H200/昇腾910B级)',
    nics: {
      param: { ports: 8, speedGbps: 400 },
      data:  { ports: 2, speedGbps: 200 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 1, speedGbps: 1 }
    }
  },
  {
    key: 'gpu_8x200',
    category: 'gpu_server',
    label: '8卡 200G 标准训练 GPU 服务器',
    name: 'AI 标准训练 GPU 节点',
    model: '8×GPU 训练服务器 (A800/国产训推卡)',
    nics: {
      param: { ports: 8, speedGbps: 200 },
      data:  { ports: 2, speedGbps: 100 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 1, speedGbps: 1 }
    }
  },
  {
    key: 'gpu_4x200_infer',
    category: 'gpu_server',
    label: '4卡 推理/微调 GPU 服务器',
    name: 'AI 推理 GPU 节点',
    model: '4×GPU PCIe 推理服务器',
    nics: {
      param: { ports: 2, speedGbps: 200 },
      data:  { ports: 2, speedGbps: 100 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 1, speedGbps: 1 }
    }
  },
  {
    key: 'cpu_general',
    category: 'cpu_server',
    label: '通用计算 / 调度 / 网关 CPU 服务器',
    name: '通用计算与调度节点',
    model: '2U 双路通用服务器 (K8s/Slurm/API)',
    nics: {
      param: { ports: 0, speedGbps: 0 },
      data:  { ports: 2, speedGbps: 100 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 1, speedGbps: 1 }
    }
  },
  {
    key: 'param_storage_400',
    category: 'param_storage',
    label: '高性能入参全闪存储节点 (400G RDMA)',
    name: '高性能入参全闪存储集群',
    model: 'NVMe 全闪训推缓存节点 (GPUDirect/3FS/A800级)',
    nics: {
      param: { ports: 4, speedGbps: 400 },
      data:  { ports: 0, speedGbps: 0 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 1, speedGbps: 1 }
    }
  },
  {
    key: 'param_storage_200',
    category: 'param_storage',
    label: '高性能入参全闪存储节点 (200G RDMA)',
    name: '高性能入参全闪存储节点',
    model: 'NVMe 全闪入参缓存节点 (200G RoCEv2)',
    nics: {
      param: { ports: 4, speedGbps: 200 },
      data:  { ports: 0, speedGbps: 0 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 1, speedGbps: 1 }
    }
  },
  {
    key: 'storage_nvme',
    category: 'storage_node',
    label: '数据面并行存储节点 (NVMe/混闪)',
    name: '数据面并行存储节点',
    model: '2U/4U NVMe 全闪/混闪分布式存储节点',
    nics: {
      param: { ports: 0, speedGbps: 0 },
      data:  { ports: 4, speedGbps: 200 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 1, speedGbps: 1 }
    }
  },
  {
    key: 'ops_mgmt',
    category: 'ops_node',
    label: '运维监控 / 带外管控节点',
    name: '运维与带外管控节点',
    model: '2U 运维监控/堡垒机/网管服务器',
    nics: {
      param: { ports: 0, speedGbps: 0 },
      data:  { ports: 0, speedGbps: 0 },
      biz:   { ports: 2, speedGbps: 25 },
      mgmt:  { ports: 2, speedGbps: 1 }
    }
  }
];

export const SWITCH_PRESETS = {
  param: [
    { label: '128×800GE 超高密无损智算交换机 (102.4T)', model: '128×800GE 无损交换机 (102.4T)', ports: 128, downlinkPorts: 64, uplinkPorts: 64, speedGbps: 800 },
    { label: '128×400GE 超高密无损智算交换机 (51.2T)',  model: '128×400GE 无损交换机 (51.2T)',  ports: 128, downlinkPorts: 64, uplinkPorts: 64, speedGbps: 400 },
    { label: '64×800GE 无损智算交换机 (51.2T)',         model: '64×800GE 无损交换机 (51.2T)',   ports: 64,  downlinkPorts: 32, uplinkPorts: 32, speedGbps: 800 },
    { label: '64×400GE 无损智算交换机 (25.6T)',         model: '64×400GE 无损交换机 (CE9860/S9825/SN5600级)', ports: 64, downlinkPorts: 32, uplinkPorts: 32, speedGbps: 400 },
    { label: '32×400GE 无损智算交换机 (12.8T)',         model: '32×400GE 无损交换机 (12.8T)',   ports: 32,  downlinkPorts: 16, uplinkPorts: 16, speedGbps: 400 },
    { label: '64×200GE 无损智算交换机 (12.8T)',         model: '64×200GE 无损交换机 (12.8T)',   ports: 64,  downlinkPorts: 32, uplinkPorts: 32, speedGbps: 200 },
    { label: '32×200GE 无损智算交换机 (6.4T)',          model: '32×200GE 无损交换机 (6.4T)',    ports: 32,  downlinkPorts: 16, uplinkPorts: 16, speedGbps: 200 }
  ],
  data: [
    { label: '128×400GE 超高密高速存储交换机', model: '128×400GE 高速存储交换机', ports: 128, downlinkPorts: 64, uplinkPorts: 64, speedGbps: 400 },
    { label: '64×400GE 高速存储交换机',        model: '64×400GE 高速存储交换机',  ports: 64,  downlinkPorts: 40, uplinkPorts: 24, speedGbps: 400 },
    { label: '64×200GE 高速存储交换机',        model: '64×200GE 高速存储交换机',  ports: 64,  downlinkPorts: 40, uplinkPorts: 24, speedGbps: 200 },
    { label: '48×200GE 存储接入交换机',        model: '48×200GE 存储接入交换机',  ports: 48,  downlinkPorts: 32, uplinkPorts: 16, speedGbps: 200 },
    { label: '32×100GE 存储交换机',            model: '32×100GE 高性能存储交换机', ports: 32,  downlinkPorts: 24, uplinkPorts: 8,  speedGbps: 100 }
  ],
  bizAgg: [
    { label: '32×100GE 业务汇聚交换机', model: '32×100GE 盒式/框式业务汇聚', ports: 32, downlinkPorts: 28, uplinkPorts: 4, speedGbps: 100 },
    { label: '64×100GE 业务汇聚交换机', model: '64×100GE 高密业务汇聚', ports: 64, downlinkPorts: 56, uplinkPorts: 8, speedGbps: 100 },
    { label: '32×400GE 业务汇聚交换机', model: '32×400GE 超高密业务汇聚', ports: 32, downlinkPorts: 24, uplinkPorts: 8, speedGbps: 400 }
  ],
  bizLeaf: [
    { label: '48×25GE + 8×100GE 业务 ToR', model: '48×25GE + 8×100GE 业务接入 ToR', downlinkPorts: 48, downlinkSpeed: 25, uplinkPorts: 8, uplinkSpeed: 100 },
    { label: '48×10GE + 6×100GE 业务 ToR', model: '48×10GE + 6×100GE 业务接入 ToR', downlinkPorts: 48, downlinkSpeed: 10, uplinkPorts: 6, uplinkSpeed: 100 },
    { label: '32×100GE 全百G 业务 ToR',     model: '32×100GE 业务接入 ToR', downlinkPorts: 24, downlinkSpeed: 100, uplinkPorts: 8, uplinkSpeed: 100 }
  ],
  mgmtAgg: [
    { label: '24×10GE + 4×25GE 管理汇聚', model: '24×10GE + 4×25GE 管理汇聚交换机', downlinkPorts: 24, downlinkSpeed: 10, uplinkPorts: 4, uplinkSpeed: 25 },
    { label: '48×10GE + 6×100GE 管理汇聚', model: '48×10GE + 6×100GE 管理汇聚交换机', downlinkPorts: 48, downlinkSpeed: 10, uplinkPorts: 6, uplinkSpeed: 100 }
  ],
  mgmtLeaf: [
    { label: '48×1GE电 + 4×10GE光 OOB ToR', model: '48×1GE电 + 4×10GE光 带外管理 ToR', downlinkPorts: 48, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 },
    { label: '24×1GE电 + 4×10GE光 OOB ToR', model: '24×1GE电 + 4×10GE光 带外管理 ToR', downlinkPorts: 24, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 }
  ],
  core: [
    { label: '框式核心交换机 (32×100G + 8×400G)', model: '框式数据中心核心交换机 (M-LAG)', downlinkPorts: 32, downlinkSpeed: 100 },
    { label: '高密核心交换机 (64×100G)', model: '64×100GE 核心交换机 (M-LAG)', downlinkPorts: 64, downlinkSpeed: 100 },
    { label: '超宽核心交换机 (32×400G)', model: '32×400GE 核心交换机 (M-LAG)', downlinkPorts: 32, downlinkSpeed: 400 }
  ]
};

export const CATEGORY_META = {
  gpu_server:    { label: 'AI GPU 算力节点',   short: 'GPU 集群' },
  cpu_server:    { label: '通用 CPU 节点',     short: 'CPU 集群' },
  param_storage: { label: '高性能入参存储节点', short: '入参存储池' },
  storage_node:  { label: '数据面存储节点',    short: '存储集群' },
  ops_node:      { label: '运维管控节点',      short: '运维集群' }
};

/**
 * 7 档线缆速率规格视觉编码字典（颜色 + 虚实线型 + 线宽阶梯，唯一事实来源）
 */
export const CABLE_SPEED_SPECS = [
  { tier: '800G', minGbps: 800, label: '800GE 双实线', light: '#be123c', dark: '#fb7185', width: 4.8,  double: true,  dash: '',        drawioWidth: 1.5 },
  { tier: '400G', minGbps: 400, label: '400GE 粗实线', light: '#1d4ed8', dark: '#38bdf8', width: 2.8,  double: false, dash: '',        drawioWidth: 2.8 },
  { tier: '200G', minGbps: 200, label: '200GE 中实线', light: '#0d9488', dark: '#2dd4bf', width: 2.3,  double: false, dash: '',        drawioWidth: 2.3 },
  { tier: '100G', minGbps: 100, label: '100GE 长虚线', light: '#c2410c', dark: '#fb923c', width: 2.0,  double: false, dash: '12,4',    drawioWidth: 2.0 },
  { tier: '25G',  minGbps: 25,  label: '25GE 点划线',  light: '#7c3aed', dark: '#a78bfa', width: 1.8,  double: false, dash: '8,3,2,3', drawioWidth: 1.8 },
  { tier: '10G',  minGbps: 10,  label: '10GE 短虚线',  light: '#b45309', dark: '#fbbf24', width: 1.5,  double: false, dash: '5,3',     drawioWidth: 1.5 },
  { tier: '1G',   minGbps: 0,   label: '1GE 细点线',   light: '#64748b', dark: '#94a3b8', width: 1.25, double: false, dash: '2,3',     drawioWidth: 1.25 }
];

export function getCableSpeedStyle(speedGbps, theme = 'light') {
  const s = Number(speedGbps);
  const valid = Number.isFinite(s) && s > 0 ? s : 1;
  const spec = CABLE_SPEED_SPECS.find((item) => valid >= item.minGbps) || CABLE_SPEED_SPECS[CABLE_SPEED_SPECS.length - 1];
  return { ...spec, color: theme === 'dark' ? spec.dark : spec.light };
}
