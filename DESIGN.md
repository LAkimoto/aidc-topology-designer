# 智算数据中心（AIDC）交换机组网拓扑生成工具 — 总体设计方案

> **文档定位**：本文档作为「AIDC 离线组网拓扑生成与导出工具」的顶层架构与演进指导文档，定义了业务领域模型、版面与视觉优化规范、输入输出数据结构、端口校验算法、纯离线前端技术栈及分阶段演进路线。

---

## 一、 设计背景与核心目标

在智算数据中心（AIDC）售前规划、方案设计与工程交付阶段，网络工程师需要根据**各类服务器（GPU 算力节点、CPU 通用节点、高性能存储节点）及各平面交换机的款型与数量**，快速绘制标准化的组网架构拓扑图。传统手工绘图（Visio / Draw.io）在方案频繁调整服务器规模或交换机款型时，面临重绘工作量大、端口收敛比手工核算易出错、多平面连线交叉杂乱等痛点。

### 1.1 核心设计目标

1. **100% 纯离线单文件可用**：最终交付物为**零外部依赖的单文件 HTML**（无外网 CDN 字体/脚本请求），支持在内网/涉密环境通过浏览器双击 `file://` 直接打开运行。
2. **完整保留智算中心五大核心架构域**：严格涵盖 **参数面、数据面、业务面、管理面、核心汇聚及接外网边界区**，清晰表达南向算力/存储资源池到北向互联网/专线的端到端连接关系。
3. **工程交付级排版与抗杂乱优化**：摒弃通用力导向图的“无序散乱布局”，采用**分区泳道 + 层级确定性矩阵布局（Deterministic Zone-Tier Layout）**，结合**首尾枚举省略画法（`#01 ... #N`）**、**叠卡聚合**与**母线集束标注**，无论 8 台还是 1024 台 GPU 服务器均能输出横平竖直、可直接贴入标书/汇报 PPT 的专业架构图。
4. **“配置即校验”的工程辅助能力**：输入服务器与交换机数量/款型后，自动核算各平面上下行端口占用率、实际收敛比（如 `1:1` 无收敛、`1:2` 收敛）及光模块/线缆数量估算，对端口不足情况实时高亮告警；同时支持“按服务器规模一键反推推荐交换机数量”。
5. **多格式无损导出**：原生支持导出 **SVG 矢量图**、**超清 PNG（2x/4x DPI，支持浅色标书底/深色大屏底）**、**可二次编辑的 Draw.io (`.drawio`) 工程文件** 以及 **JSON 方案存档 / BOM 清单（CSV）**。

---

## 二、 智算组网领域模型与架构优化设计

### 2.1 五大逻辑域与网络平面定义

为兼顾架构完整性与画面可读性，系统将智算中心网络划分为 **1 个北向核心出口域 + 4 个并行网络平面 + 1 个南向资源池域**：

| 架构域 / 平面 | 核心职责 | 典型协议与速率 | 拓扑结构特征 | 架构与显示优化策略 |
| :--- | :--- | :--- | :--- | :--- |
| **1. 核心汇聚与外网出口区** | 承接业务面与管理面上联，提供南北向流量汇聚、安全防护及外网/云专线互联 | BGP / OSPF / VRRP / M-LAG；40G / 100G / 400G | 外网/专线 -> 出口路由器 -> 防火墙/LB -> 核心交换机（堆叠/M-LAG） | 置于画布**最北向（顶部居中）**，作为全网南北向流量的统一锚点，与业务汇聚/管理汇聚清晰对接 |
| **2. 参数面（计算网）** | 承载 GPU 节点间 All-Reduce / All-to-All 集合通信，要求超低时延、零丢包 | RoCEv2（PFC+ECN）或 InfiniBand；200G / 400G / 800G | 二层 Spine-Leaf 或三层 Core-Spine-Leaf；支持 **Rail-Optimized（轨优化）** | 作为智算中心核心视觉区高亮展示；支持按 **Pod / SU（可扩展单元）** 与 **Rail（轨，如 8 轨对应 8 张网卡）** 分组绘制，直观标出收敛比 |
| **3. 数据面（存储网）** | 承载训练数据集高速读写、Checkpoint 落盘及分布式并行存储通信 | RoCEv2 / TCP；100G / 200G / 400G | Storage Spine - Storage Leaf 二层无阻塞或低收敛比 Clos 架构 | 独立平面展示，南向同时连接 **GPU 服务器存储网卡**、**通用节点** 与 **分布式存储集群**；支持切换“独立存储网”或“业务+存储融合网”模式 |
| **4. 业务面（前端网）** | 承载集群调度（K8s/Slurm）、推理 API 服务、样本预处理及业务东西/南北向流量 | EVPN-VXLAN / M-LAG；25G 下行 / 100G 上行 | 业务汇聚（Agg）-> 业务接入（Server ToR / Leaf），双上行冗余 | 北向直连**核心交换机区**，南向采用双 ToR（M-LAG）连接 GPU 服务器业务口、CPU 服务器及存储管理/业务口 |
| **5. 管理面（带外/带内运维网）** | 承载全网服务器 BMC/IPMI 带外管理、交换机 Mgmt 口带外纳管及监控巡检 | IPMI / Redfish / SNMP / Telemetry；1G 电口下行 / 10G~25G 光口上行 | 管理汇聚交换机（Mgmt Agg）-> 带外管理接入交换机（OOB ToR） | **显示优化关键点**：全网所有设备均需接管理网，若直接画满全图实线会严重切割画面。采用**右侧独立管理垂直通道 + 端口徽标（Mgmt Badge）/ 虚线汇流母线**方式，既完整体现连接关系又保持主画面清爽 |

### 2.2 整体逻辑连接全景图

```mermaid
flowchart TB
    subgraph NorthZone["北向：核心汇聚与外网边界区"]
        WAN["外网 / 互联网 / 政企云专线"] --> Router["出口路由器 (WAN Router ×2)"]
        Router --> Sec["安全边界：防火墙 FW / 负载均衡 LB (旁挂或串接)"]
        Sec --> Core["核心交换机集群 (Core Switch M-LAG)"]
    end

    subgraph MidPlanes["中部：四大交换网络平面（横向分区并列）"]
        subgraph BizPlane["业务面 (25G/100G)"]
            BizAgg["业务汇聚交换机 (Biz Agg)"] --> BizLeaf["业务接入交换机 (Biz ToR M-LAG)"]
        end

        subgraph ParamPlane["参数面 / 智算RDMA网 (200G/400G/800G)"]
            ParamCore["参数面 Core (超大规模三层可选)"] -.-> ParamSpine["参数面 Spine 交换机集群"]
            ParamSpine --> ParamLeaf["参数面 Leaf 交换机 (支持 Rail 轨优化分组)"]
        end

        subgraph DataPlane["数据面 / 高速存储网 (100G/200G)"]
            DataSpine["数据面 Storage Spine"] --> DataLeaf["数据面 Storage Leaf"]
        end

        subgraph MgmtPlane["管理面 / 带外OOB网 (1G/10G)"]
            MgmtAgg["管理汇聚交换机 (Mgmt Agg)"] --> MgmtLeaf["带外管理接入 (OOB ToR)"]
        end
    end

    subgraph SouthPool["南向：算力、通用计算与存储资源池"]
        GPUPool["AI 智算 GPU 服务器集群 (含8×参数口 + 2×数据口 + 2×业务口 + 1×BMC)"]
        CPUPool["通用计算 / 调度 / 推理网关 CPU 服务器集群"]
        StoragePool["高性能并行存储节点集群 (NVMe 全闪 / 混闪)"]
        OpsNode["运维监控 / 带外管控服务器"]
    end

    Core ==> BizAgg
    Core -.-> MgmtAgg

    BizLeaf ==> GPUPool
    BizLeaf ==> CPUPool
    BizLeaf --> StoragePool

    ParamLeaf === GPUPool

    DataLeaf ==> GPUPool
    DataLeaf ==> StoragePool
    DataLeaf -.-> CPUPool

    MgmtLeaf -.-> GPUPool
    MgmtLeaf -.-> CPUPool
    MgmtLeaf -.-> StoragePool
    MgmtLeaf -.-> OpsNode
```

---

## 三、 版面构图与显示优化方案（核心视觉设计）

针对智算中心节点规模跨度极大（从小规模单机柜 8 台 GPU 服务器，到千卡/万卡多 Pod 集群）的特点，本工具在架构可视化上引入**四项专项显示优化机制**。

### 3.1 分区泳道矩阵版面（Canvas Zoning）

画布采用标准工程图纸比例（自适应宽高，支持 `16:9` 汇报屏比例与 `A3/A2` 横向图纸比例），划分为五大固定视觉区块与信息栏：

```text
+---------------------------------------------------------------------------------------------------+
| [图纸标题栏 Title Block] 项目名称 | 总算力节点规模 | 参数面架构(如2层RoCEv2 1:1) | 版本与生成日期   |
+---------------------------------------------------------------------------------------------------+
|                         【一、外网边界与核心汇聚区 (Northbound Core & WAN)】                       |
|      [互联网/专线] <===> [出口路由器×2] <===> [防火墙/LB×2] <===> [核心交换机 Core×2 (M-LAG)]      |
+------------------------+---------------------------+-----------------------+----------------------+
|  【二、业务面交换区】   |   【三、参数面交换区】     |  【四、数据面交换区】  | 【五、管理面通道】    |
|                        |   (视觉C位高亮底色框)      |                       |  (低饱和度侧翼区)     |
|   [业务汇聚交换机]      |    [参数面 Spine 集群]    |  [存储 Spine 集群]    |   [管理汇聚 MgmtAgg]  |
|          ||            |      /    |     \         |        /     \        |          |           |
|   [业务接入 ToR 组]     | [Rail-1] ...  [Rail-8]    | [存储 Leaf 交换机组]  |   [带外接入 OOB ToR]  |
+------------------------+---------------------------+-----------------------+----------------------+
|                           【六、南向基础设施资源池 (Infrastructure Pools)】                         |
|  +----------------------+  +------------------------------------+  +-------------------+ +------+ |
|  | 通用CPU/调度节点池   |  |   AI GPU 算力集群池 (按Pod/SU分组) |  | 高性能存储资源池  | |运维区| |
|  | [CPU Srv #01..#N]    |  |   [GPU Srv #01] ... [GPU Srv #M]   |  | [Storage #01..#K] | |[监控]| |
|  +----------------------+  +------------------------------------+  +-------------------+ +------+ |
+---------------------------------------------------------------------------------------------------+
| [图例与链路色标 Legend] ━━800G/400G参数面  ━━200G/100G数据面  ━━25G/100G业务面  ┅┅1G/10G管理面     |
| [BOM与端口核算摘要 Summary] 各平面交换机总数 | 端口占用率 | 收敛比校验状态 | 光模块/AOC线缆预估    |
+---------------------------------------------------------------------------------------------------+
```

### 3.2 大规模节点抗杂乱三级展示模式（Display Granularity）

用户可在工具栏一键切换以下三种节点折叠粒度，系统也可根据设备台数阈值自动选择最优默认模式：

1. **全展开精细模式（Full Expanded，适合 ≤ 16 台服务器 / 单 SU 微观图）**
   - 逐台绘制每一台交换机与服务器节点，逐条绘制物理/聚合连线，适合小规模智算一体机或单 Pod 内部详图。
2. **首尾枚举省略模式（Representative Ellipsis，默认推荐，标书经典画法）**
   - 当同类设备数量 `N > 阈值`（如 32 台 Leaf、128 台 GPU 服务器）时，绘制 `#01`、`#02` ... `#N` 代表性卡片，中间以标准 `···（共 N 台，款型 XXX）` 徽标衔接。
   - **优势**：既保留了单台设备的上下行连线拓扑范式（如 1 台 8 卡服务器如何分别连入 8 个 Rail 的 Leaf、双上联业务 ToR、双上联存储 Leaf），又将画布宽度严格控制在单屏可读范围内。
3. **立体叠卡聚合模式（Stacked Summary，适合高层汇报宏观架构图）**
   - 将同层级同款型设备渲染为三层错位立体叠卡图标，右上角醒目标注数量胶囊（如 `×64 台`），层间采用加粗母线并附带总带宽与总链路数标签（如 `512 × 400GE RoCEv2`）。

### 3.3 连线路由与多平面防交叉优化

- **Spine-Leaf 交叉全互联束线 vs 正交汇流母线**：
  - 在参数面和数据面内部，默认采用**对称斜向直线束（Clos Cross-Mesh）**，一眼体现 Spine-Leaf 无阻塞全互联特征；当代表节点过多时可切换为**正交水平汇流母线（Bus Trunk）**。
- **跨平面南向连接正交走廊（Horizontal Bus Channels）**：
  - 南向资源池（如 GPU 服务器）需要同时连接参数面、数据面、业务面、管理面四个平面的 Leaf。为避免斜线横穿整个画布，在资源池上方开辟 **4 条平行水平路由轨道（Bus Lanes）**，各平面下联线垂直落入对应颜色的水平轨道，再垂直注入目标服务器对应网卡锚点（NIC Port Anchor），实现**100% 正交无斜穿折线**。
- **管理面“轻量化徽标（OOB Badge）”选项**：
  - 支持两种管理面表达方式：① **完整虚线连线模式**（显示管理面到各资源池的灰绿色正交虚线）；② **清爽徽标引用模式**（管理面区域完整画出 `Mgmt Agg -> OOB ToR`，各交换机与服务器组右下角显示 `[M: OOB接入]` 对接标签，彻底消除管理线对高速业务线的视觉干扰）。
- **高可用（M-LAG / 堆叠）专属图元**：
  - 成对部署的核心交换机、业务接入 ToR、边界防火墙自动绘制**双横线椭圆环（Peer-Link / Stack 标识）**。

### 3.4 链路视觉编码规范（Color & Stroke System）

| 网络平面 / 链路类型 | 浅色模式主色（标书打印友好） | 深色模式主色（大屏汇报友好） | 线型与线宽 | 典型标签示例 |
| :--- | :--- | :--- | :--- | :--- |
| **参数面（400G / 800G / 200G）** | 深邃科技蓝 `#1D4ED8` | 电光青蓝 `#38BDF8` | 实线 `2.5px` | `8×400GE RoCEv2` |
| **数据面（100G / 200G 存储）** | 翡翠青绿 `#0D9488` | 荧光翠绿 `#2DD4BF` | 实线 `2.0px` | `2×200GE Storage` |
| **业务面（25G / 100G 业务）** | 琥珀紫蓝 `#6D28D9` | 亮紫罗兰 `#A78BFA` | 实线 `1.8px` | `2×25GE Bond` |
| **核心汇聚及北向出口** | 沉稳绛红/深橙 `#C2410C` | 珊瑚亮橙 `#FB923C` | 双实线 `2.2px` | `2×100GE Uplink` |
| **管理面（1G BMC / 10G 上联）** | 石墨灰 `#64748B` | 银灰 `#94A3B8` | 虚线 `1.2px` (`4,3`) | `1GE BMC / OOB` |
| **M-LAG / 堆叠心跳线** | 琥珀金 `#D97706` | 亮金 `#FBBF24` | 双横线 + 圆环 | `M-LAG Peer-Link` |

---

## 四、 输入模型、预设款型库与端口校验算法

### 4.1 输入参数结构设计

用户输入分为三大板块：**全局架构策略**、**南向服务器/存储清单**、**各平面交换机与出口设备清单**。支持同一平面/资源池添加多种不同款型的设备条目。

```json
{
  "projectMeta": {
    "title": "某智算中心一期 128节点千卡集群网络架构图",
    "version": "v1.0",
    "author": "网络架构组",
    "theme": "light",
    "displayMode": "representative",
    "mgmtLinkStyle": "bus_dashed"
  },
  "architecturePolicy": {
    "paramPlaneTopology": "rail_optimized_2tier",
    "railsCount": 8,
    "podSize": 64,
    "storagePlaneMode": "dedicated",
    "coreRedundancy": "mlag",
    "enableWanZone": true
  },
  "servers": [
    {
      "id": "srv_gpu_main",
      "category": "gpu_server",
      "name": "AI 训推旗舰 GPU 服务器",
      "model": "8×GPU Server (H800/昇腾910B级)",
      "count": 128,
      "nics": {
        "param": { "ports": 8, "speedGbps": 400, "mode": "rail_1to1" },
        "data":  { "ports": 2, "speedGbps": 200, "mode": "dual_homing" },
        "biz":   { "ports": 2, "speedGbps": 25,  "mode": "mlag_bond" },
        "mgmt":  { "ports": 1, "speedGbps": 1,   "mode": "access" }
      }
    },
    {
      "id": "srv_cpu_general",
      "category": "cpu_server",
      "name": "通用计算与集群调度节点",
      "model": "2U 双路通用服务器",
      "count": 16,
      "nics": {
        "param": { "ports": 0, "speedGbps": 0 },
        "data":  { "ports": 1, "speedGbps": 100, "mode": "single_or_dual" },
        "biz":   { "ports": 2, "speedGbps": 25,  "mode": "mlag_bond" },
        "mgmt":  { "ports": 1, "speedGbps": 1,   "mode": "access" }
      }
    },
    {
      "id": "srv_storage",
      "category": "storage_node",
      "name": "高性能并行全闪存储节点",
      "model": "NVMe 全闪分布式存储节点",
      "count": 24,
      "nics": {
        "param": { "ports": 0, "speedGbps": 0 },
        "data":  { "ports": 4, "speedGbps": 200, "mode": "ecmp_active" },
        "biz":   { "ports": 2, "speedGbps": 25,  "mode": "mlag_bond" },
        "mgmt":  { "ports": 1, "speedGbps": 1,   "mode": "access" }
      }
    }
  ],
  "networkDevices": {
    "wanAndCore": {
      "wanType": "互联网多线 BGP + 政企云专线",
      "routers":   { "enabled": true, "model": "高端核心出口路由器", "count": 2, "uplinkSpeed": 100 },
      "firewalls": { "enabled": true, "model": "万兆/百兆数据中心防火墙", "count": 2, "deployMode": "inline_ha" },
      "loadBalancers": { "enabled": false, "model": "应用交付 AD/LB", "count": 2, "deployMode": "bypass" },
      "coreSwitches": { "model": "框式/盒式核心交换机 (32×100G + 8×400G)", "count": 2, "downlinkPorts": 32, "downlinkSpeed": 100 }
    },
    "paramPlane": {
      "core":  { "enabled": false, "model": "64×400G Core", "count": 0, "ports": 64, "speedGbps": 400 },
      "spine": { "model": "64×400GE 无损智算交换机", "count": 16, "ports": 64, "speedGbps": 400 },
      "leaf":  { "model": "64×400GE 无损智算交换机", "count": 32, "downlinkPorts": 32, "uplinkPorts": 32, "speedGbps": 400 }
    },
    "dataPlane": {
      "spine": { "model": "32×200GE / 64×200GE 存储核心", "count": 4, "ports": 64, "speedGbps": 200 },
      "leaf":  { "model": "48×200GE 存储接入交换机", "count": 12, "downlinkPorts": 32, "uplinkPorts": 16, "speedGbps": 200 }
    },
    "bizPlane": {
      "agg":  { "model": "32×100GE 业务汇聚交换机", "count": 2, "downlinkPorts": 28, "uplinkPorts": 4, "speedGbps": 100 },
      "leaf": { "model": "48×25GE + 8×100GE 业务接入 ToR", "count": 8, "downlinkPorts": 48, "downlinkSpeed": 25, "uplinkPorts": 8, "uplinkSpeed": 100 }
    },
    "mgmtPlane": {
      "agg":  { "model": "24×10GE + 4×25GE 管理汇聚", "count": 2, "downlinkPorts": 24, "speedGbps": 10 },
      "leaf": { "model": "48×1GE电 + 4×10GE光 带外OOB交换机", "count": 6, "downlinkPorts": 48, "downlinkSpeed": 1, "uplinkPorts": 4, "uplinkSpeed": 10 }
    }
  }
}
```

### 4.2 内置款型模板库与自定义扩展

为加快录入速度，工具内置智算中心主流通用规格字典（同时支持用户直接输入自定义厂商型号名称，如华为 CloudEngine、H3C、锐捷、中兴、NVIDIA Spectrum/Quantum、Arista 等）：

- **服务器预设模板**：
  - `8卡 400G 旗舰训推服务器`（8×400G 参数 + 2×200G 数据 + 2×25G 业务 + 1×1G BMC）
  - `8卡 200G 标准训练服务器`（8×200G 参数 + 2×100G 数据 + 2×25G 业务 + 1×1G BMC）
  - `4卡 PCIe 推理服务器`（2×100G/200G 参数或无参数口 + 2×25G/100G 业务 + 1×1G BMC）
  - `通用 CPU 管理/调度节点`、`分布式全闪存储节点`、`运维管控节点`
- **交换机预设模板**：
  - 高速无损交换机：`64×800GE`、`64×400GE`、`32×400GE`、`64×200GE`、`32×200GE`
  - 业务与汇聚交换机：`48×25GE + 8×100GE`、`48×10GE + 6×100GE`、`32×100GE`、`36×400GE`
  - 带外管理交换机：`48×1GE + 4×10GE`、`24×1GE + 4×10GE`
- **一键场景预设（Quick Presets）**：
  - 顶部提供 4 个典型规模样板一键加载：`小型智算一体机柜（8台GPU / 单层或精简架构）`、`中型标准集群（64台512卡 / 2层 Rail-Optimized）`、`大型千卡集群（128台1024卡 / 多Rail满配）`、`超大规模多Pod集群（512台4096卡 / 3层Core-Spine-Leaf）`。

### 4.3 端口配比校验与“一键自动配平”算法

系统支持**双向工作流**：既允许用户手工指定所有交换机台数并由系统执行校验，也允许用户仅输入服务器规模后点击**「智能推算交换机数量」**自动回填表单。

1. **参数面端口与收敛比核算公式**：
   - 设 GPU 服务器总参数网卡端口数为 $P_{\text{srv\_param}} = \sum (N_{\text{srv}, i} \times k_{\text{param}, i})$。
   - 参数面 Leaf 总下行可用口数 $P_{\text{leaf\_down}} = N_{\text{leaf}} \times D_{\text{leaf}}$。
     - **校验规则 1（下行接入容量）**：必须满足 $P_{\text{leaf\_down}} \ge P_{\text{srv\_param}}$，否则触发红色告警「参数面 Leaf 下行端口不足，缺口 X 个」。
     - **校验规则 2（Rail 轨对齐）**：若开启 `Rail-Optimized` 模式（轨数 $R = 8$），校验 $N_{\text{leaf}}$ 是否为 $R$ 的整数倍（如 8、16、32 台），若不整除则给出橙色架构建议提示。
   - 参数面实际收敛比（Oversubscription Ratio）：
     $$\text{Ratio}_{\text{param}} = \frac{\text{已用 Leaf 下行总带宽}}{\text{可用 Leaf-Spine 互联总带宽}} = \frac{P_{\text{srv\_param}} \times BW_{\text{down}}}{\min(N_{\text{leaf}} \times U_{\text{leaf}}, N_{\text{spine}} \times P_{\text{spine}}) \times BW_{\text{up}}}$$
     自动格式化显示为 `1 : 1.0 (无收敛)`、`1 : 2.0` 等，并在参数面分区标题栏实时展示。

2. **数据面、业务面与管理面核算**：
   - **数据面**：汇总 GPU 服务器存储口 + 存储节点高速口 + CPU 节点存储口，校验 Storage Leaf 下行口及 Storage Spine 端口容量。
   - **业务面**：汇总全量服务器双上联业务口（考虑 M-LAG 成对部署，$N_{\text{biz\_leaf}}$ 需为偶数），核算 ToR 下行占用率与上联至业务汇聚/核心交换机的带宽收敛比。
   - **管理面**：自动汇总**服务器 BMC 口 + 全网所有平面交换机/防火墙/路由器的带外 Mgmt 口**（每台网络设备默认计 1 个 1G 带外口），精确计算 OOB ToR 端口需求（解决人工算表最常漏算“交换机自身管理口”的行业痛点！）。

---

## 五、 离线网页技术架构设计（Zero-Dependency 单文件方案）

### 5.1 技术栈选型与理由

| 模块维度 | 技术选型 | 设计考量 |
| :--- | :--- | :--- |
| **交付形态** | 单文件独立 HTML（Single-File `.html`） | 无需安装 Node/Python 环境、无需启动本地服务，拷贝到任意内网电脑双击即用 |
| **UI 与样式** | 原生 HTML5 + CSS3（CSS Variables 主题系统）+ 原生 ES6 Module | 零运行时框架体积负担，毫秒级冷启动，内置浅色工程图纸风与深色科技大屏风两套 CSS 变量主题 |
| **拓扑渲染引擎** | **自研参数化确定性 SVG 渲染引擎** | 相比 Canvas 库（放大失真、不可二次编辑）或通用图库（G6/Cytoscape 自动布局不符合网络架构师审美的横平竖直规范），原生 SVG 生成器可精确控制每一个机架框、设备图标、端口徽标、M-LAG 环及正交折线，且天然支持无损 SVG 导出 |
| **交互控制** | 原生 SVG ViewBox 缩放平移控制器 + 悬停链路高亮（Hover Path Tracing） | 支持鼠标滚轮以光标为中心无级缩放、拖拽平移、适应画布（Fit View）、点击平面过滤及节点详情浮窗 |
| **导出管线** | SVG 序列化 + Offscreen Canvas 高倍光栅化（PNG）+ `.drawio` mxGraph XML 转换器 | 全部基于浏览器原生 `Blob`、`XMLSerializer` 与 `HTMLCanvasElement` API，100% 离线完成导出 |

### 5.2 核心软件分层架构

```mermaid
flowchart LR
    subgraph UILayer["交互视图层 (UI Layer)"]
        LeftPanel["左侧：参数录入与款型配置面板"]
        TopBar["顶部：预设模板 / 展示粒度 / 平面开关 / 导出栏"]
        CanvasViewport["中间：可缩放交互式 SVG 拓扑画布"]
        BottomDrawer["底部可折叠：端口占用校验与光模块 BOM 表"]
    end

    subgraph CoreEngine["核心计算与编译层 (Topology Engine)"]
        StateStore["响应式配置状态机 (State Store)"]
        Validator["端口核算、收敛比与智能配平器 (Port & BOM Calculator)"]
        GraphBuilder["逻辑拓扑编译器 (Logical Graph Compiler)"]
        LayoutEngine["分区泳道确定性布局引擎 (Zone-Tier Layout Engine)"]
    end

    subgraph OutputLayer["渲染与多格式导出层 (Render & Export)"]
        SVGRenderer["矢量图元与正交连线渲染器 (SVG DOM)"]
        PNGExporter["超清 PNG 导出器 (2x/4x Canvas)"]
        DrawioExporter["Draw.io (.drawio XML) 映射导出器"]
        BOMExporter["JSON 存档 / CSV 物料表导出器"]
    end

    LeftPanel --> StateStore
    TopBar --> StateStore
    StateStore --> Validator
    Validator --> BottomDrawer
    StateStore --> GraphBuilder
    GraphBuilder --> LayoutEngine
    LayoutEngine --> SVGRenderer
    SVGRenderer --> CanvasViewport
    SVGRenderer --> PNGExporter
    LayoutEngine --> DrawioExporter
    Validator --> BOMExporter
```

### 5.3 模块职责细分（模块化源码 -> 单文件构建演进策略）

为了兼顾**后续长期代码演进的可维护性**与**最终单 HTML 离线交付的便捷性**，工程目录规划如下：

```text
aidc-topology-designer/
├── DESIGN.md                     # 本顶层架构与演进指导文档
├── dist/
│   └── aidc-topology-tool.html   # 构建产出的单文件纯离线可执行网页（交付物）
├── scripts/
│   └── bundle-single-html.mjs    # 零依赖打包脚本：将 src/ 下 CSS+JS 内联编译为单 HTML
└── src/
    ├── index.html                # 页面骨架模板
    ├── styles/
    │   ├── main.css              # 工作台三栏布局与表单组件样式
    │   └── themes.css            # 浅色标书主题 / 深色汇报主题及打印样式
    ├── data/
    │   ├── device-catalog.js     # 服务器、交换机、安全设备预设款型库
    │   └── presets.js            # 8台 / 64台 / 128台 / 512台典型集群快速预设方案
    ├── engine/
    │   ├── validator.js          # 端口容量校验、收敛比计算、自动推算配平、BOM线缆统计
    │   ├── graph-compiler.js     # 根据配置与折叠模式生成分区、代表节点、聚合连线逻辑模型
    │   └── layout-engine.js      # 计算五大分区包围盒、设备精确(x,y)坐标、正交走廊与连线路径
    ├── render/
    │   ├── svg-icons.js          # 内置精致矢量网络设备图元（GPU服务器、框式核心、Leaf、FW、Router、云）
    │   ├── svg-renderer.js       # 渲染分区框、设备卡片、M-LAG标识、束线、标题栏与图例
    │   └── viewport.js           # 画布平移、缩放、悬停上下游高亮交互控制
    └── export/
        ├── export-image.js       # 独立内联样式 SVG 导出与 2x/4x 高清 PNG 导出
        ├── export-drawio.js      # 将坐标与图元导出为标准 mxGraph (.drawio) XML 格式
        └── export-bom.js         # JSON 配置导入导出与设备/光模块 BOM CSV 导出
```

---

## 六、 用户界面与交互工作流设计

### 6.1 三栏式工程工作台原型

1. **顶部全局工具栏（Header Bar）**
   - **左侧**：项目名称可编辑输入框、快速场景预设下拉框（`小型64卡` / `中型512卡` / `大型1024卡` / `万卡三层Pod`）。
   - **中部视图控制**：
     - 展示粒度切换：`[全展开]` | `[首尾省略 (推荐)]` | `[叠卡聚合]`
     - 平面显隐过滤胶囊（可多选组合导出局部专题图）：`[✓ 核心外网]` `[✓ 参数面]` `[✓ 数据面]` `[✓ 业务面]` `[✓ 管理面]`
     - 主题切换：`[浅色标书风]` / `[深色大屏风]`
   - **右侧导出组**：`[智能配平交换机]` 按钮、`[导入/导出 JSON]`、`[导出 BOM 表]`、`[导出 .drawio]`、`[导出 SVG]`、`[导出高清 PNG]`。

2. **左侧折叠手风琴配置面板（Input Inspector，宽 `360px`，可收起）**
   - **Tab 1：服务器与存储规模**
     - 支持添加多组 GPU 服务器、CPU 服务器、存储节点；选择预设款型或展开微调单机各平面网卡数与速率（如 `8×400G + 2×200G + 2×25G + 1×1G`）。
   - **Tab 2：五大网络平面交换机配置**
     - 按「核心与外网出口」「参数面」「数据面」「业务面」「管理面」五个折叠卡片组织。
     - 每个平面直观配置 Spine / Leaf（或 Core / Agg / ToR）的款型、台数、单台上下行端口划分；标题右侧实时显示状态灯（绿色 `端口充足 1:1` / 红色 `下行缺口 16 口`）。
   - **Tab 3：架构参数与图纸样式**
     - 参数面组网模式（标准二层 Spine-Leaf / 8轨 Rail-Optimized / 三层多 Pod）、存储面模式（独立 / 与业务融合）、管理面连线风格（正交虚线母线 / 轻量化徽标）、连线标签显隐开关、图纸标题栏信息定制。

3. **主画布与底部 BOM 抽屉（Main Viewport & Summary Drawer）**
   - 输入任意数字或切换款型时，主画布在 `< 16ms` 内实时重算并平滑更新拓扑图。
   - 鼠标悬停在任一交换机或服务器组上时，其余无关链路半透明淡出，**高亮该节点关联的所有平面上下游链路**，并弹出端口分配明细卡片（如：`单台 Leaf 下接 32 台 GPU 服务器 Rail-1 口，上联 16 台 Spine 各 2×400GE`）。
   - 底部可展开「端口核算与物料清单（BOM）面板」，自动列出全网交换机汇总、光模块/DAC/AOC 线缆分速率预估数量表。

---

## 七、 关键设备图元与视觉细节规范

为确保导出的拓扑图具备媲美专业售前架构师手工精绘的质感，内置一套标准化矢量 SVG 图元组件库：

- **交换机卡片（Switch Node）**：圆角矩形底板 + 左侧标准交换机交叉箭头矢量图标 + 主标题（设备角色与编号，如 `Param-Leaf #01`）+ 副标题（具体款型，如 `64×400GE`）+ 底部端口利用进度条微件。
- **GPU 智算服务器卡片（AI Server Node）**：加宽机架式服务器矢量图元，顶部排列四个彩色网卡锚点端子（蓝=参数口 `8×400G`、青=数据口 `2×200G`、紫=业务口 `2×25G`、灰=BMC `1G`），连线精准吸附至对应颜色的网卡端子，杜绝混线歧义。
- **核心与边界安全图元**：内置云朵（外网/专线）、圆形十字箭头（出口路由器）、砖墙盾牌（防火墙 FW）、分流天平（负载均衡 LB）、双层立体框式交换机（核心交换机）专属矢量图标。

---

## 八、 分阶段演进路线图（Evolution Roadmap）

为保障快速落地并持续迭代，项目按三个阶段稳步推进：

```mermaid
flowchart LR
    P1["Phase 1 (MVP v1.0): 核心五平面拓扑生成 + 端口校验 + SVG/PNG/JSON导出"] --> P2["Phase 2 (v1.5): Draw.io可编辑导出 + 智能配平 + 光模块线缆BOM详表"]
    P2 --> P3["Phase 3 (v2.0): 机房机柜落位图联动 + 端口级连线矩阵表(Port Mapping Excel)导出"]
```

### Phase 1：MVP 核心可用版（v1.0 — ✅ 已完成）
- [x] 建立模块化源码工程与一键编译单文件 `aidc-topology-tool.html` 打包流水线。
- [x] 完整实现五大架构域（核心汇聚接外网、参数面、数据面、业务面、管理面）与南向三大资源池（GPU、CPU、存储）的参数录入及预设款型库。
- [x] 实现确定性分区泳道布局引擎，支持 **全展开 / 首尾省略（`#01...#N`）/ 叠卡聚合** 三种粒度与 **浅色标书 / 深色大屏** 双主题。
- [x] 实现各平面端口容量实时校验、收敛比自动计算及「按服务器规模一键自动配平交换机数量」。
- [x] 实现交互式缩放平移、平面显隐过滤、悬停链路追踪，以及 **高清 PNG（2x/4x）、无损矢量 SVG、JSON 方案存档** 离线导出。

### Phase 2：工程深化与生态互通版（v1.5 — 部分已提前纳入 v1.0）
- [x] **Draw.io (`.drawio`) 原生文件导出**：将布局引擎产出的分区框、设备节点与正交连线映射为标准 `mxGraphModel` XML，支持网络工程师导入离线版 Draw.io / Visio 进行个性化微调。
- [x] **光模块与线缆 BOM 自动估算器**：自动生成全网硬件设备、光模块与高速线缆分速率估算清单并支持导出 CSV。
- [ ] **多类型异构算力池混部深度支持**：支持同一集群内同时存在“训推旗舰 8×400G 池”与“推理 4×200G 池”分别挂载不同 Pod 或共享 Spine 的独立拓扑子区表达。

### Phase 3：施工交付级增强版（v2.0）
- [ ] **端口级点对点连线表（Port-to-Port Cable Matrix）生成**：不仅输出架构拓扑图，还能按 Rail 规则与 M-LAG 规则一键导出施工布线级 CSV（如 `GPU-Srv-001 NIC-Param-01 <---> Param-Leaf-01 Port-1/0/1`）。
- [ ] **高密机柜布局视图（Rack Elevation View）切换**：结合单机功耗（如 GPU 服务器 `6.5kW~10kW`）与机柜 U 位约束，辅助生成算力机柜与网络核心列头柜（EoR / MoR）物理排布示意图。
- [ ] **自定义厂商设备图标包与企业 Logo 水印配置**：支持离线上传企业角标用于标书正式交付。

---

## 九、 待确认设计决策点（供下一阶段编码对齐）

在基于本设计文档正式启动 **Phase 1 (v1.0) 单文件离线网页** 编码前，可按默认最佳实践直接推进，或根据您的偏好微调以下细节：

1. **厂商款型命名倾向**：预设库默认采用**“通用规格 + 可选主流国产/国际型号别名”**（例如 `64×400GE 无损交换机` 并支持下拉选择或手填具体型号如 `CE9860 / S9825 / SN5600`），是否需要内置特定品牌（如华为、新华三、锐捷、中兴、NVIDIA）的专属型号字典？
2. **数据面（存储网）默认形态**：默认开启独立数据面（Storage Spine-Leaf），同时提供开关切换为“仅单层 Storage Leaf”或“与业务面融合”，是否符合您常见的智算中心交付场景？
3. **默认视觉主题**：默认打开时采用**白底浅色工程标书风格**（方便直接截图或导出插入 Word/PPT 方案书），顶部保留一键切换深色科技风按钮。
