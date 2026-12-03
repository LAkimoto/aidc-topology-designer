/**
 * 6 套典型智算数据中心规模一键预设方案（含全量存储入参与双存储池标杆方案）
 */

export const PRESET_SCENARIOS = {
  small_64gpu: {
    id: 'small_64gpu',
    label: '小型智算微集群（8台 / 64卡）',
    config: {
      projectMeta: {
        title: '智算微集群（8台64卡）交换机组网拓扑图',
        subtitle: 'RoCEv2 200G 无损参数网 · 独立存储与业务双平面',
        version: 'v1.0',
        theme: 'light',
        displayMode: 'expanded',
        linkStyle: 'clos',
        mgmtLinkStyle: 'bus_dashed',
        showLinkLabels: true
      },
      visiblePlanes: {
        core: true,
        param: true,
        data: true,
        biz: true,
        mgmt: true
      },
      architecturePolicy: {
        paramPlaneTopology: 'rail_optimized_2tier',
        railsCount: 8,
        podSize: 32,
        paramStorageMode: 'dedicated',
        storagePlaneMode: 'single_tier',
        autoHideEmptyDataPlane: true,
        coreRedundancy: 'mlag',
        enableWanZone: true
      },
      servers: [
        {
          id: 'srv_gpu_1',
          category: 'gpu_server',
          name: 'AI 训推一体 GPU 服务器',
          model: '8×GPU 服务器 (200G RoCEv2)',
          count: 8,
          nics: {
            param: { ports: 8, speedGbps: 200 },
            data:  { ports: 2, speedGbps: 100 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_cpu_1',
          category: 'cpu_server',
          name: '管理调度 CPU 服务器',
          model: '2U 双路通用服务器',
          count: 4,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 2, speedGbps: 100 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_sto_1',
          category: 'storage_node',
          name: '全闪分布式存储节点',
          model: 'NVMe 全闪存储节点',
          count: 4,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 4, speedGbps: 100 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        }
      ],
      networkDevices: {
        wanAndCore: {
          wanType: '互联网多线 BGP + 政务/企业专线',
          routers:   { enabled: true, model: '出口路由器 (100GE)', count: 2, uplinkSpeed: 100 },
          firewalls: { enabled: true, model: '数据中心防火墙 (HA)', count: 2, deployMode: 'inline_ha' },
          loadBalancers: { enabled: false, model: '应用交付 LB', count: 2 },
          coreSwitches: { model: '32×100GE 核心交换机 (M-LAG)', count: 2, downlinkPorts: 32, downlinkSpeed: 100 }
        },
        paramPlane: {
          core:  { enabled: false, model: '64×200GE Core', count: 0, ports: 64, speedGbps: 200 },
          spine: { model: '32×200GE 无损交换机', count: 2, ports: 32, speedGbps: 200 },
          leaf:  { model: '32×200GE 无损交换机', count: 4, downlinkPorts: 16, uplinkPorts: 16, speedGbps: 200 },
          storageLeaf: { enabled: false, model: '32×200GE 无损存储接入交换机', count: 0, downlinkPorts: 16, uplinkPorts: 16, speedGbps: 200, mlag: true }
        },
        dataPlane: {
          spine: { model: '32×100GE 存储核心', count: 0, ports: 32, speedGbps: 100 },
          leaf:  { model: '32×100GE 高性能存储交换机', count: 2, downlinkPorts: 24, uplinkPorts: 8, speedGbps: 100 }
        },
        bizPlane: {
          agg:  { enabled: false, model: '32×100GE 业务汇聚', count: 0, downlinkPorts: 28, uplinkPorts: 4, speedGbps: 100 },
          leaf: { model: '48×25GE + 8×100GE 业务 ToR', count: 2, downlinkPorts: 48, downlinkSpeed: 25, uplinkPorts: 8, uplinkSpeed: 100 }
        },
        mgmtPlane: {
          agg:  { enabled: false, model: '24×10GE 管理汇聚', count: 0, downlinkPorts: 24, downlinkSpeed: 10, uplinkPorts: 4, uplinkSpeed: 25 },
          leaf: { model: '48×1GE电 + 4×10GE光 OOB ToR', count: 2, downlinkPorts: 48, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 }
        }
      }
    }
  },

  all_in_param_256gpu: {
    id: 'all_in_param_256gpu',
    label: '全量存储入参精简集群（32台256卡 · 无独立数据面）',
    config: {
      projectMeta: {
        title: '智算中心 256卡全量存储入参（无独立数据面）组网拓扑图',
        subtitle: '400GE RoCEv2 算存一体化参数面 · 独立 Param-Sto-Leaf 分池 · 极简四平面',
        version: 'v1.0',
        theme: 'light',
        displayMode: 'representative',
        linkStyle: 'clos',
        mgmtLinkStyle: 'bus_dashed',
        showLinkLabels: true
      },
      visiblePlanes: {
        core: true,
        param: true,
        data: true,
        biz: true,
        mgmt: true
      },
      architecturePolicy: {
        paramPlaneTopology: 'rail_optimized_2tier',
        railsCount: 8,
        podSize: 32,
        paramStorageMode: 'dedicated',
        storagePlaneMode: 'none',
        autoHideEmptyDataPlane: true,
        coreRedundancy: 'mlag',
        enableWanZone: true
      },
      servers: [
        {
          id: 'srv_gpu_1',
          category: 'gpu_server',
          name: 'AI 训推旗舰 GPU 服务器',
          model: '8×GPU 旗舰服务器 (400G RoCEv2 算存合一)',
          count: 32,
          nics: {
            param: { ports: 8, speedGbps: 400 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_param_sto_1',
          category: 'param_storage',
          name: '高性能入参全闪存储集群',
          model: 'NVMe 全闪训推存储节点 (GPUDirect/3FS/A800级)',
          count: 8,
          nics: {
            param: { ports: 4, speedGbps: 400 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_cpu_1',
          category: 'cpu_server',
          name: '通用计算与调度节点',
          model: '2U 双路通用服务器 (K8s/Slurm)',
          count: 8,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_ops_1',
          category: 'ops_node',
          name: '运维与带外管控服务器',
          model: '2U 网管/监控/堡垒机节点',
          count: 2,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 2, speedGbps: 1 }
          }
        }
      ],
      networkDevices: {
        wanAndCore: {
          wanType: '互联网多线 BGP + 政企云专线',
          routers:   { enabled: true, model: '高端核心出口路由器', count: 2, uplinkSpeed: 100 },
          firewalls: { enabled: true, model: '百G数据中心防火墙 (HA)', count: 2, deployMode: 'inline_ha' },
          loadBalancers: { enabled: false, model: '应用交付 LB (旁挂)', count: 2 },
          coreSwitches: { model: '框式核心交换机 (32×100G + 8×400G)', count: 2, downlinkPorts: 32, downlinkSpeed: 100 }
        },
        paramPlane: {
          core:  { enabled: false, model: '64×400GE Core', count: 0, ports: 64, speedGbps: 400 },
          spine: { model: '64×400GE 无损智算交换机', count: 6, ports: 64, speedGbps: 400 },
          leaf:  { model: '64×400GE 无损智算交换机', count: 8, downlinkPorts: 32, uplinkPorts: 32, speedGbps: 400 },
          storageLeaf: { enabled: true, model: '32×400GE 无损存储接入交换机', count: 2, downlinkPorts: 16, uplinkPorts: 16, speedGbps: 400, mlag: true }
        },
        dataPlane: {
          spine: { model: '64×200GE 高速存储核心', count: 0, ports: 64, speedGbps: 200 },
          leaf:  { model: '48×200GE 存储接入交换机', count: 0, downlinkPorts: 32, uplinkPorts: 16, speedGbps: 200 }
        },
        bizPlane: {
          agg:  { enabled: false, model: '32×100GE 业务汇聚交换机', count: 0, downlinkPorts: 28, uplinkPorts: 4, speedGbps: 100 },
          leaf: { model: '48×25GE + 8×100GE 业务 ToR', count: 4, downlinkPorts: 48, downlinkSpeed: 25, uplinkPorts: 8, uplinkSpeed: 100 }
        },
        mgmtPlane: {
          agg:  { enabled: false, model: '24×10GE + 4×25GE 管理汇聚', count: 0, downlinkPorts: 24, downlinkSpeed: 10, uplinkPorts: 4, uplinkSpeed: 25 },
          leaf: { model: '48×1GE电 + 4×10GE光 带外 OOB ToR', count: 2, downlinkPorts: 48, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 }
        }
      }
    }
  },

  medium_512gpu: {
    id: 'medium_512gpu',
    label: '中型标准智算集群（64台 / 512卡）',
    config: {
      projectMeta: {
        title: '智算中心 512卡（64节点）标准组网架构拓扑图',
        subtitle: '400GE RoCEv2 二层无收敛 Rail-Optimized · 五大平面独立隔离',
        version: 'v1.0',
        theme: 'light',
        displayMode: 'representative',
        linkStyle: 'clos',
        mgmtLinkStyle: 'bus_dashed',
        showLinkLabels: true
      },
      visiblePlanes: {
        core: true,
        param: true,
        data: true,
        biz: true,
        mgmt: true
      },
      architecturePolicy: {
        paramPlaneTopology: 'rail_optimized_2tier',
        railsCount: 8,
        podSize: 64,
        paramStorageMode: 'dedicated',
        storagePlaneMode: 'dedicated',
        autoHideEmptyDataPlane: true,
        coreRedundancy: 'mlag',
        enableWanZone: true
      },
      servers: [
        {
          id: 'srv_gpu_1',
          category: 'gpu_server',
          name: 'AI 训推旗舰 GPU 服务器',
          model: '8×GPU 旗舰服务器 (H800/昇腾910B级)',
          count: 64,
          nics: {
            param: { ports: 8, speedGbps: 400 },
            data:  { ports: 2, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_cpu_1',
          category: 'cpu_server',
          name: '通用计算与调度节点',
          model: '2U 双路通用服务器 (K8s/Slurm)',
          count: 12,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 2, speedGbps: 100 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_sto_1',
          category: 'storage_node',
          name: '高性能全闪并行存储节点',
          model: 'NVMe 全闪分布式存储节点',
          count: 16,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 4, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_ops_1',
          category: 'ops_node',
          name: '运维与带外管控服务器',
          model: '2U 网管/监控/堡垒机节点',
          count: 4,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 2, speedGbps: 1 }
          }
        }
      ],
      networkDevices: {
        wanAndCore: {
          wanType: '互联网多线 BGP + 政企云专线',
          routers:   { enabled: true, model: '高端核心出口路由器', count: 2, uplinkSpeed: 100 },
          firewalls: { enabled: true, model: '百G数据中心防火墙 (HA)', count: 2, deployMode: 'inline_ha' },
          loadBalancers: { enabled: true, model: '应用交付 LB (旁挂)', count: 2 },
          coreSwitches: { model: '框式核心交换机 (32×100G + 8×400G)', count: 2, downlinkPorts: 32, downlinkSpeed: 100 }
        },
        paramPlane: {
          core:  { enabled: false, model: '64×400GE Core', count: 0, ports: 64, speedGbps: 400 },
          spine: { model: '64×400GE 无损智算交换机', count: 8, ports: 64, speedGbps: 400 },
          leaf:  { model: '64×400GE 无损智算交换机', count: 16, downlinkPorts: 32, uplinkPorts: 32, speedGbps: 400 },
          storageLeaf: { enabled: false, model: '32×400GE 无损存储接入交换机', count: 0, downlinkPorts: 16, uplinkPorts: 16, speedGbps: 400, mlag: true }
        },
        dataPlane: {
          spine: { model: '64×200GE 高速存储核心', count: 2, ports: 64, speedGbps: 200 },
          leaf:  { model: '48×200GE 存储接入交换机', count: 8, downlinkPorts: 32, uplinkPorts: 16, speedGbps: 200 }
        },
        bizPlane: {
          agg:  { enabled: true, model: '32×100GE 业务汇聚交换机', count: 2, downlinkPorts: 28, uplinkPorts: 4, speedGbps: 100 },
          leaf: { model: '48×25GE + 8×100GE 业务 ToR', count: 6, downlinkPorts: 48, downlinkSpeed: 25, uplinkPorts: 8, uplinkSpeed: 100 }
        },
        mgmtPlane: {
          agg:  { enabled: true, model: '24×10GE + 4×25GE 管理汇聚', count: 2, downlinkPorts: 24, downlinkSpeed: 10, uplinkPorts: 4, uplinkSpeed: 25 },
          leaf: { model: '48×1GE电 + 4×10GE光 带外 OOB ToR', count: 4, downlinkPorts: 48, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 }
        }
      }
    }
  },

  large_1024gpu: {
    id: 'large_1024gpu',
    label: '大型千卡智算集群（128台 / 1024卡）',
    config: {
      projectMeta: {
        title: '智算数据中心千卡集群（128节点/1024卡）组网架构拓扑图',
        subtitle: '400GE RoCEv2 无阻塞 1:1 轨优化架构 · 全平面高可用冗余',
        version: 'v1.0',
        theme: 'light',
        displayMode: 'representative',
        linkStyle: 'clos',
        mgmtLinkStyle: 'bus_dashed',
        showLinkLabels: true
      },
      visiblePlanes: {
        core: true,
        param: true,
        data: true,
        biz: true,
        mgmt: true
      },
      architecturePolicy: {
        paramPlaneTopology: 'rail_optimized_2tier',
        railsCount: 8,
        podSize: 64,
        paramStorageMode: 'dedicated',
        storagePlaneMode: 'dedicated',
        autoHideEmptyDataPlane: true,
        coreRedundancy: 'mlag',
        enableWanZone: true
      },
      servers: [
        {
          id: 'srv_gpu_1',
          category: 'gpu_server',
          name: 'AI 训推旗舰 GPU 服务器',
          model: '8×GPU 旗舰服务器 (400G RoCEv2)',
          count: 128,
          nics: {
            param: { ports: 8, speedGbps: 400 },
            data:  { ports: 2, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_cpu_1',
          category: 'cpu_server',
          name: '通用计算与推理网关节点',
          model: '2U 双路通用服务器',
          count: 16,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 2, speedGbps: 100 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_sto_1',
          category: 'storage_node',
          name: '高性能并行全闪存储集群',
          model: 'NVMe 全闪分布式存储节点',
          count: 24,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 4, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_ops_1',
          category: 'ops_node',
          name: '运维与带外管控集群',
          model: '2U 监控/Telemetry/堡垒机',
          count: 4,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 2, speedGbps: 1 }
          }
        }
      ],
      networkDevices: {
        wanAndCore: {
          wanType: '互联网多线 BGP + 政企高速云专线',
          routers:   { enabled: true, model: '高端核心出口路由器 (400G)', count: 2, uplinkSpeed: 100 },
          firewalls: { enabled: true, model: '数据中心高吞吐防火墙 (HA)', count: 2, deployMode: 'inline_ha' },
          loadBalancers: { enabled: true, model: '应用交付 LB (旁挂)', count: 2 },
          coreSwitches: { model: '框式核心交换机 (32×100G + 8×400G)', count: 2, downlinkPorts: 32, downlinkSpeed: 100 }
        },
        paramPlane: {
          core:  { enabled: false, model: '64×400GE Core', count: 0, ports: 64, speedGbps: 400 },
          spine: { model: '64×400GE 无损智算交换机', count: 16, ports: 64, speedGbps: 400 },
          leaf:  { model: '64×400GE 无损智算交换机', count: 32, downlinkPorts: 32, uplinkPorts: 32, speedGbps: 400 },
          storageLeaf: { enabled: false, model: '32×400GE 无损存储接入交换机', count: 0, downlinkPorts: 16, uplinkPorts: 16, speedGbps: 400, mlag: true }
        },
        dataPlane: {
          spine: { model: '64×200GE 存储核心交换机', count: 4, ports: 64, speedGbps: 200 },
          leaf:  { model: '48×200GE 存储接入交换机', count: 12, downlinkPorts: 32, uplinkPorts: 16, speedGbps: 200 }
        },
        bizPlane: {
          agg:  { enabled: true, model: '32×100GE 业务汇聚交换机', count: 2, downlinkPorts: 28, uplinkPorts: 4, speedGbps: 100 },
          leaf: { model: '48×25GE + 8×100GE 业务接入 ToR', count: 8, downlinkPorts: 48, downlinkSpeed: 25, uplinkPorts: 8, uplinkSpeed: 100 }
        },
        mgmtPlane: {
          agg:  { enabled: true, model: '24×10GE + 4×25GE 管理汇聚', count: 2, downlinkPorts: 24, downlinkSpeed: 10, uplinkPorts: 4, uplinkSpeed: 25 },
          leaf: { model: '48×1GE电 + 4×10GE光 带外 OOB ToR', count: 6, downlinkPorts: 48, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 }
        }
      }
    }
  },

  param_sto_1024gpu: {
    id: 'param_sto_1024gpu',
    label: '千卡双存储池集群（128台1024卡 · 入参全闪+数据面）',
    config: {
      projectMeta: {
        title: '千卡训推双存储池（128节点/1024卡 · 高性能存储入参）组网拓扑图',
        subtitle: '400GE RoCEv2 参数面双子池（Param-Leaf + Param-Sto-Leaf）· 数据面温冷存储并存',
        version: 'v1.0',
        theme: 'light',
        displayMode: 'representative',
        linkStyle: 'clos',
        mgmtLinkStyle: 'bus_dashed',
        showLinkLabels: true
      },
      visiblePlanes: {
        core: true,
        param: true,
        data: true,
        biz: true,
        mgmt: true
      },
      architecturePolicy: {
        paramPlaneTopology: 'rail_optimized_2tier',
        railsCount: 8,
        podSize: 64,
        paramStorageMode: 'dedicated',
        storagePlaneMode: 'dedicated',
        autoHideEmptyDataPlane: true,
        coreRedundancy: 'mlag',
        enableWanZone: true
      },
      servers: [
        {
          id: 'srv_gpu_1',
          category: 'gpu_server',
          name: 'AI 训推旗舰 GPU 服务器',
          model: '8×GPU 旗舰服务器 (H800/昇腾910B级)',
          count: 128,
          nics: {
            param: { ports: 8, speedGbps: 400 },
            data:  { ports: 2, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_param_sto_1',
          category: 'param_storage',
          name: '高性能入参全闪存储集群',
          model: 'NVMe 全闪训推缓存节点 (GPUDirect/3FS/A800级)',
          count: 8,
          nics: {
            param: { ports: 4, speedGbps: 400 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_cpu_1',
          category: 'cpu_server',
          name: '通用计算与推理网关节点',
          model: '2U 双路通用服务器',
          count: 16,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 2, speedGbps: 100 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_sto_1',
          category: 'storage_node',
          name: '数据面容量型并行存储节点',
          model: '分布式混闪/全闪容量存储节点',
          count: 16,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 2, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_ops_1',
          category: 'ops_node',
          name: '运维与带外管控集群',
          model: '2U 监控/Telemetry/堡垒机',
          count: 4,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 0, speedGbps: 0 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 2, speedGbps: 1 }
          }
        }
      ],
      networkDevices: {
        wanAndCore: {
          wanType: '互联网多线 BGP + 政企高速云专线',
          routers:   { enabled: true, model: '高端核心出口路由器 (400G)', count: 2, uplinkSpeed: 100 },
          firewalls: { enabled: true, model: '数据中心高吞吐防火墙 (HA)', count: 2, deployMode: 'inline_ha' },
          loadBalancers: { enabled: true, model: '应用交付 LB (旁挂)', count: 2 },
          coreSwitches: { model: '框式核心交换机 (32×100G + 8×400G)', count: 2, downlinkPorts: 32, downlinkSpeed: 100 }
        },
        paramPlane: {
          core:  { enabled: false, model: '64×400GE Core', count: 0, ports: 64, speedGbps: 400 },
          spine: { model: '64×400GE 无损智算交换机', count: 18, ports: 64, speedGbps: 400 },
          leaf:  { model: '64×400GE 无损智算交换机', count: 32, downlinkPorts: 32, uplinkPorts: 32, speedGbps: 400 },
          storageLeaf: { enabled: true, model: '32×400GE 无损存储接入交换机', count: 2, downlinkPorts: 16, uplinkPorts: 16, speedGbps: 400, mlag: true }
        },
        dataPlane: {
          spine: { model: '64×200GE 存储核心交换机', count: 4, ports: 64, speedGbps: 200 },
          leaf:  { model: '48×200GE 存储接入交换机', count: 10, downlinkPorts: 32, uplinkPorts: 16, speedGbps: 200 }
        },
        bizPlane: {
          agg:  { enabled: true, model: '32×100GE 业务汇聚交换机', count: 2, downlinkPorts: 28, uplinkPorts: 4, speedGbps: 100 },
          leaf: { model: '48×25GE + 8×100GE 业务接入 ToR', count: 8, downlinkPorts: 48, downlinkSpeed: 25, uplinkPorts: 8, uplinkSpeed: 100 }
        },
        mgmtPlane: {
          agg:  { enabled: true, model: '24×10GE + 4×25GE 管理汇聚', count: 2, downlinkPorts: 24, downlinkSpeed: 10, uplinkPorts: 4, uplinkSpeed: 25 },
          leaf: { model: '48×1GE电 + 4×10GE光 带外 OOB ToR', count: 6, downlinkPorts: 48, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 }
        }
      }
    }
  },

  mega_4096gpu: {
    id: 'mega_4096gpu',
    label: '超大规模多Pod集群（512台 / 4096卡 / 三层）',
    config: {
      projectMeta: {
        title: '超大规模智算中心（512节点/4096卡）三层组网架构拓扑图',
        subtitle: '400GE Core-Spine-Leaf 三层多 Pod 轨优化 · 立体叠卡宏观视图',
        version: 'v1.0',
        theme: 'dark',
        displayMode: 'stacked',
        linkStyle: 'clos',
        mgmtLinkStyle: 'badge',
        showLinkLabels: true
      },
      visiblePlanes: {
        core: true,
        param: true,
        data: true,
        biz: true,
        mgmt: true
      },
      architecturePolicy: {
        paramPlaneTopology: 'rail_optimized_3tier',
        railsCount: 8,
        podSize: 128,
        paramStorageMode: 'dedicated',
        storagePlaneMode: 'dedicated',
        autoHideEmptyDataPlane: true,
        coreRedundancy: 'mlag',
        enableWanZone: true
      },
      servers: [
        {
          id: 'srv_gpu_1',
          category: 'gpu_server',
          name: 'AI 大模型训练 GPU 服务器',
          model: '8×GPU 训练服务器 (400G RoCEv2)',
          count: 512,
          nics: {
            param: { ports: 8, speedGbps: 400 },
            data:  { ports: 2, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_cpu_1',
          category: 'cpu_server',
          name: '通用调度与预处理节点',
          model: '2U 双路通用服务器',
          count: 48,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 2, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        },
        {
          id: 'srv_sto_1',
          category: 'storage_node',
          name: '超大规模并行存储池',
          model: 'NVMe 全闪并行存储节点',
          count: 64,
          nics: {
            param: { ports: 0, speedGbps: 0 },
            data:  { ports: 4, speedGbps: 200 },
            biz:   { ports: 2, speedGbps: 25 },
            mgmt:  { ports: 1, speedGbps: 1 }
          }
        }
      ],
      networkDevices: {
        wanAndCore: {
          wanType: '骨干互联网 BGP + 跨区域算力专线',
          routers:   { enabled: true, model: 'T级集群出口路由器', count: 2, uplinkSpeed: 400 },
          firewalls: { enabled: true, model: 'T级数据中心防火墙集群', count: 4, deployMode: 'inline_ha' },
          loadBalancers: { enabled: true, model: '集群应用交付 LB', count: 2 },
          coreSwitches: { model: '框式核心交换机 (32×400G)', count: 2, downlinkPorts: 32, downlinkSpeed: 400 }
        },
        paramPlane: {
          core:  { enabled: true, model: '64×400GE 参数面 Core', count: 32, ports: 64, speedGbps: 400 },
          spine: { model: '64×400GE 参数面 Spine (4 Pod)', count: 64, ports: 64, speedGbps: 400 },
          leaf:  { model: '64×400GE 参数面 Leaf', count: 128, downlinkPorts: 32, uplinkPorts: 32, speedGbps: 400 },
          storageLeaf: { enabled: false, model: '32×400GE 无损存储接入交换机', count: 0, downlinkPorts: 16, uplinkPorts: 16, speedGbps: 400, mlag: true }
        },
        dataPlane: {
          spine: { model: '64×200GE 存储 Spine', count: 12, ports: 64, speedGbps: 200 },
          leaf:  { model: '48×200GE 存储 Leaf', count: 44, downlinkPorts: 32, uplinkPorts: 16, speedGbps: 200 }
        },
        bizPlane: {
          agg:  { enabled: true, model: '64×100GE 业务汇聚交换机', count: 4, downlinkPorts: 56, uplinkPorts: 8, speedGbps: 100 },
          leaf: { model: '48×25GE + 8×100GE 业务 ToR', count: 28, downlinkPorts: 48, downlinkSpeed: 25, uplinkPorts: 8, uplinkSpeed: 100 }
        },
        mgmtPlane: {
          agg:  { enabled: true, model: '48×10GE + 6×100GE 管理汇聚', count: 2, downlinkPorts: 48, downlinkSpeed: 10, uplinkPorts: 6, uplinkSpeed: 100 },
          leaf: { model: '48×1GE电 + 4×10GE光 OOB ToR', count: 22, downlinkPorts: 48, downlinkSpeed: 1, uplinkPorts: 4, uplinkSpeed: 10 }
        }
      }
    }
  }
};

export function cloneConfig(obj) {
  return JSON.parse(JSON.stringify(obj));
}
