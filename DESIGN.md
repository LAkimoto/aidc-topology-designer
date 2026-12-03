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

### 1.2 核心工程与架构设计原则（KISS 优先）

本项目的所有方案演进与代码实现须严格遵守以下工程准绳：

1. **遵循 KISS 原则（保持简单）**：坚持最简可行、直观易读的设计，**避免不必要的抽象层、过度泛化封装和冗余设计模式**（如非必要不引入多层基类继承、事件总线、策略工厂、中间适配层等）；能通过扁平数据结构、纯函数与清晰直白的控制流表达的逻辑，直接写清楚。
2. **核心链路清晰优先**：严格维持 `配置状态 (Config) → 端口校验与配平 (Validator) → 确定性布局 (LayoutEngine) → 矢量渲染 / 多格式导出 (SVGRenderer / Exporters)` 的单向透明数据流，确保每一环节职责边界清晰、调用路径一眼可读、状态与图形严格一致。
3. **边界与异常处理完备**：把复杂度预算集中投入到真实工程边界与异常兜底上（如 0 台设备/零数据面、多异构节点组画布防越界、异构速率配平、旧版/残缺 JSON 导入兼容、跨平台文字截断与严格 XML 1.0 合法性），并全部固化为自动化回归断言。

---

## 二、 智算组网领域模型与架构优化设计

### 2.1 五大逻辑域与网络平面定义

为兼顾架构完整性与画面可读性，系统将智算中心网络划分为 **1 个北向核心出口域 + 4 个并行网络平面 + 1 个南向资源池域**，并原生支持 **「高性能存储直入参数面（存储入参，如 GPUDirect Storage / 3FS / NVMe 全闪训推热缓存池）」**：

| 架构域 / 平面 | 核心职责 | 典型协议与速率 | 拓扑结构特征 | 架构与显示优化策略 |
| :--- | :--- | :--- | :--- | :--- |
| **1. 核心汇聚与外网出口区** | 承接业务面与管理面上联，提供南北向流量汇聚、安全防护及外网/云专线互联 | BGP / OSPF / VRRP / M-LAG；40G / 100G / 400G | 外网/专线 -> 出口路由器 -> 防火墙/LB -> 核心交换机（堆叠/M-LAG） | 置于画布**最北向（顶部居中）**，作为全网南北向流量的统一锚点，与业务汇聚/管理汇聚清晰对接 |
| **2. 参数面（计算与入参存储网）** | 承载 GPU 集合通信（All-Reduce / All-to-All）及**高性能全闪存储 RDMA 直通读写（GDS / 3FS / Checkpoint 秒级落盘）** | RoCEv2（PFC+ECN）或 InfiniBand；200G / 400G / 800G | 二层 Spine-Leaf 或三层 Core-Spine-Leaf；支持 **Rail-Optimized（轨优化）**；支持 **「独立参数面存储 Leaf (`Param-Sto-Leaf`) 分池」** 与 **「混插计算 Leaf」** 双模式 | 核心视觉 C 位高亮展示；分池模式下底层拆分为左子池 `Param-Leaf (计算)` 与右子池 `Param-Sto-Leaf (存储)` 并列上联共享 `Param-Spine`，入参存储采用专属靛青色子轨道与计算轨道清晰分离 |
| **3. 数据面（常规存储网）** | 承载温冷训练样本库、对象/并行文件系统容量池及通用节点存储访问 | RoCEv2 / TCP；100G / 200G / 400G | Storage Spine - Storage Leaf 二层 Clos 或单层 M-LAG | 支持**「入参高性能存储池 + 数据面常规存储池」双池并存**；当采用**「全量存储入参（数据面 0 端口需求或设为不建独立数据面）」**时，支持自动或一键收起数据面泳道 |
| **4. 业务面（前端网）** | 承载集群调度（K8s/Slurm）、推理 API 服务、样本预处理及业务东西/南北向流量 | EVPN-VXLAN / M-LAG；25G 下行 / 100G 上行 | 业务汇聚（Agg）-> 业务接入（Server ToR / Leaf），双上行冗余 | 北向直连**核心交换机区**，南向采用双 ToR（M-LAG）统一连接 GPU 服务器、CPU 服务器及双存储池业务网口 |
| **5. 管理面（带外/带内运维网）** | 承载全网服务器 BMC/IPMI 带外管理、交换机 Mgmt 口带外纳管及监控巡检 | IPMI / Redfish / SNMP / Telemetry；1G 电口下行 / 10G~25G 光口上行 | 管理汇聚交换机（Mgmt Agg）-> 带外管理接入交换机（OOB ToR） | **显示优化关键点**：采用**右侧独立管理垂直通道 + 端口徽标（Mgmt Badge）/ 虚线汇流母线**方式，自动汇总全网服务器与全部交换机（含 `Param-Sto-Leaf`）带外口 |

### 2.2 整体逻辑连接全景图

```mermaid
flowchart TB
    subgraph NorthZone["北向：核心汇聚与外网边界区"]
        WAN["外网 / 互联网 / 政企云专线"] --> Router["出口路由器 (WAN Router ×2)"]
        Router --> Sec["安全边界：防火墙 FW / 负载均衡 LB (旁挂或串接)"]
        Sec --> Core["核心交换机集群 (Core Switch M-LAG)"]
    end

    subgraph MidPlanes["中部：四大交换网络平面（横向分区并列，数据面可按需收起）"]
        subgraph BizPlane["业务面 (25G/100G)"]
            BizAgg["业务汇聚交换机 (Biz Agg)"] --> BizLeaf["业务接入交换机 (Biz ToR M-LAG)"]
        end

        subgraph ParamPlane["参数面 / 智算RDMA无损网 (200G/400G/800G)"]
            ParamCore["参数面 Core (超大规模三层可选)"] -.-> ParamSpine["参数面 Spine 交换机集群 (计算+入参存储共享转发)"]
            ParamSpine --> ParamLeaf["参数面计算 Leaf (Param-Leaf · Rail轨优化)"]
            ParamSpine --> ParamStoLeaf["参数面存储 Leaf (Param-Sto-Leaf · 独立分池或混插可选)"]
        end

        subgraph DataPlane["数据面 / 常规高速存储网 (100G/200G，全量入参时可免建)"]
            DataSpine["数据面 Storage Spine"] --> DataLeaf["数据面 Storage Leaf"]
        end

        subgraph MgmtPlane["管理面 / 带外OOB网 (1G/10G)"]
            MgmtAgg["管理汇聚交换机 (Mgmt Agg)"] --> MgmtLeaf["带外管理接入 (OOB ToR)"]
        end
    end

    subgraph SouthPool["南向：算力、通用计算、双存储池与运维资源池"]
        CPUPool["通用计算 / 调度 CPU 服务器集群"]
        GPUPool["AI 智算 GPU 服务器集群 (8×参数口 + 0~2×数据口 + 2×业务口 + 1×BMC)"]
        ParamStoPool["高性能入参存储集群 (GPUDirect/3FS 全闪 · 2~8×入参RDMA口 + 2×业务口 + 1×BMC)"]
        DataStoPool["数据面常规并行存储集群 (容量型分布式存储 · 2~4×数据口 + 2×业务口 + 1×BMC)"]
        OpsNode["运维监控 / 带外管控服务器"]
    end

    Core ==> BizAgg
    Core -.-> MgmtAgg

    BizLeaf ==> CPUPool
    BizLeaf ==> GPUPool
    BizLeaf --> ParamStoPool
    BizLeaf --> DataStoPool

    ParamLeaf === GPUPool
    ParamStoLeaf === ParamStoPool

    DataLeaf ==> GPUPool
    DataLeaf ==> DataStoPool
    DataLeaf -.-> CPUPool

    MgmtLeaf -.-> CPUPool
    MgmtLeaf -.-> GPUPool
    MgmtLeaf -.-> ParamStoPool
    MgmtLeaf -.-> DataStoPool
    MgmtLeaf -.-> OpsNode
```

---

## 三、 版面构图与显示优化方案（核心视觉设计）

针对智算中心节点规模跨度极大（从小规模单机柜 8 台 GPU 服务器，到千卡/万卡多 Pod 集群）的特点，本工具在架构可视化上引入**四项专项显示优化机制**。

### 3.1 分区泳道矩阵版面（Canvas Zoning）

画布采用标准工程图纸比例（自适应宽高，支持 `16:9` 汇报屏比例与 `A3/A2` 横向图纸比例），划分为五大固定视觉区块与信息栏（支持参数面内部双 Leaf 子池并列及零数据面自动收起）：

```text
+----------------------------------------------------------------------------------------------------------+
| [图纸标题栏 Title Block] 项目名称 | 总算力与入参存储规模 | 参数面架构(2层RoCEv2 1:1) | 版本与生成日期    |
+----------------------------------------------------------------------------------------------------------+
|                            【一、外网边界与核心汇聚区 (Northbound Core & WAN)】                          |
|        [互联网/专线] <===> [出口路由器×2] <===> [防火墙/LB×2] <===> [核心交换机 Core×2 (M-LAG)]          |
+--------------------+------------------------------------------+---------------------+--------------------+
| 【二、业务面交换区】|        【三、参数面交换区 (C位高亮)】     |【四、数据面(可收起)】| 【五、管理面通道】 |
|                    |          [参数面 Spine 共享核心集群]       |                     |                    |
|  [业务汇聚交换机]   |            /          |          \       |   [存储 Spine 集群] |  [管理汇聚 MgmtAgg]|
|         ||         |  +--------------------+ +--------------+ |        /     \      |         |          |
|  [业务接入 ToR 组]  |  |[Param-Leaf 计算池] | |[Param-Sto池] | |  [存储 Leaf 交换机] |  [带外接入 OOB ToR]|
|                    |  | [Rail-1..Rail-8]   | |[Sto-Leaf×2M] | |                     |                    |
+--------------------+------------------------------------------+---------------------+--------------------+
|         [5轨正交汇流走廊：1-业务母线 | 2-GPU计算参数母线 | 3-入参存储靛青专轨 | 4-数据母线 | 5-OOB虚线]   |
+----------------------------------------------------------------------------------------------------------+
|                              【六、南向基础设施资源池 (Infrastructure Pools)】                           |
| +---------------+ +------------------------+ +-------------------+ +------------------+ +--------------+ |
| | 通用CPU调度池 | | AI GPU 算力集群池      | | 高性能入参存储池  | | 数据面常规存储池 | | 运维管控区   | |
| | [CPU #01..#N] | | [GPU Srv #01..#M]      | | [NVMe/3FS 入参池] | | [Storage #01..#K]| | [监控/堡垒机]| |
| +---------------+ +------------------------+ +-------------------+ +------------------+ +--------------+ |
+----------------------------------------------------------------------------------------------------------+
| [图例与链路色标 Legend] ━━参数面计算 ━━入参存储直通(靛青) ━━数据面存储 ━━业务面 ┅┅管理面OOB               |
| [BOM与端口核算摘要 Summary] 各平面交换机总数(含入参存储Leaf) | 端口占用率 | 联合收敛比 | 光模块/线缆预估 |
+----------------------------------------------------------------------------------------------------------+
```

### 3.2 大规模节点抗杂乱三级展示模式（Display Granularity）

用户可在工具栏一键切换以下三种节点折叠粒度，系统也可根据设备台数阈值自动选择最优默认模式：

1. **全展开精细模式（Full Expanded，适合 ≤ 16 台服务器 / 单 SU 微观图）**
   - 逐台绘制每一台交换机与服务器节点，逐条绘制物理/聚合连线，适合小规模智算一体机或单 Pod 内部详图。
2. **首尾枚举省略模式（Representative Ellipsis，默认推荐，标书经典画法）**
   - 当同类设备数量 `N > 阈值`（如 32 台 Leaf、128 台 GPU 服务器）时，绘制 `#01`、`#02` ... `#N` 代表性卡片，中间以标准 `···（共 N 台，款型 XXX）` 徽标衔接。
   - **参数面双子池自适应紧凑化**：当存在独立 `Param-Sto-Leaf` 分池时，左子池 `Param-Leaf` 自动采用对称紧凑枚举（`Rail-1 #01 ··· 共N台 ··· Rail-8 #N`），右子池 `Param-Sto-Leaf` 采用成对/对称枚举（`#01 ==M-LAG== #02` 或 `#01 ··· 共K台 ··· #K`），确保单屏宽度紧凑协调。
3. **立体叠卡聚合模式（Stacked Summary，适合高层汇报宏观架构图）**
   - 将同层级同款型设备渲染为三层错位立体叠卡图标（分池模式下左一张 `Param-Leaf ×N` 叠卡、右一张 `Param-Sto-Leaf ×K` 叠卡并列上联 `Param-Spine`），右上角醒目标注数量胶囊，层间采用加粗母线并附带总带宽标签。

### 3.3 连线路由与多平面防交叉优化

- **Spine-Leaf 交叉全互联束线 vs 正交汇流母线**：
  - 在参数面和数据面内部，默认采用**对称斜向直线束（Clos Cross-Mesh）**，计算 Leaf 子池（科技蓝）与存储 Leaf 子池（冰川靛青）各自全互联上联至共享 `Param-Spine` 集群，直观呈现 GPU 节点经过 Spine 单跳无阻塞读写高性能入参存储的物理路径；代表节点过多时也可切换为**正交水平汇流母线（Bus Trunk）**。
- **跨平面南向连接五轨正交走廊（5-Lane Horizontal Bus Channels）**：
  - 为彻底杜绝「GPU 计算参数线」与「高性能存储入参线」混成同一根母线产生工程歧义，在资源池上方动态开辟 **4～5 条平行水平路由轨道（Bus Lanes）**：`1. 业务面轨道 (biz)`、`2. 参数面 GPU 计算轨道 (param)`、**`3. 参数面存储入参专属子轨道 (param_sto)`**、`4. 数据面轨道 (data)`、`5. 管理面轨道 (mgmt)`。
  - 南向资源池严格按 `CPU 池 → GPU 算力池 → 高性能入参存储池 → 数据面常规存储池 → 运维池` 从左至右排布，使 `Param-Sto-Leaf`（位于参数面右半区）正对下方的 `高性能入参存储池`，实现**超短距离垂直落线、零跨池交叉**。
- **管理面“轻量化徽标（OOB Badge）”选项**：
  - 支持两种管理面表达方式：① **完整虚线连线模式**；② **清爽徽标引用模式**（各交换机与服务器组右下角显示 `[OOB]` 对接标签，消除管理线对高速业务线的视觉干扰）。
- **高可用（M-LAG / 堆叠）专属图元**：
  - 成对部署的核心交换机、业务接入 ToR、边界防火墙以及启用双归冗余的 `Param-Sto-Leaf` 自动绘制**双横线椭圆环（Peer-Link / Stack 标识）**。

### 3.4 链路视觉编码规范（按线缆速率规格：颜色 + 虚实 + 线宽双重编码）

画布采用 **「泳道与设备卡片分平面，所有连线与母线分线缆规格」** 的双维正交视觉体系（全局统一启用，不增设冗余着色模式开关，严守 KISS 原则）：
- **区域与设备识别**：五大泳道边框、设备卡片左侧色条、服务器顶部网卡锚点端子（`[业]` `[参]` `[入参]` `[数]` `[管]`）继续保留所属网络平面/子池语义色；
- **线缆规格识别**：全画布所有设备互联线与汇流母线均按实际线缆速率 `speedGbps` 映射至以下 **7 档标准规格**，每档拥有全局唯一的**「专属颜色 + 虚实线型 + 线宽阶梯」**，即使黑白打印或色弱场景亦可通过虚实与粗细一眼分辨：

| 速率档位 | 覆盖速率区间 | 典型物理线缆 / 模块 | 浅色模式主色（标书打印友好） | 深色模式主色（大屏高对比） | SVG 线宽与线型 (`stroke-dasharray`) | 视觉形态 | Draw.io 边样式映射 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`800G`** | `≥ 800G` | OSFP / QSFP-DD800 光缆 | 深绯红 `#BE123C` | 霓虹玫红 `#FB7185` | 外 `4.8px` + 中缝 `1.6px`（底色擦缝） | **双实线** | `shape=link;strokeWidth=1.5;` |
| **`400G`** | `400G ~ 799G` | QSFP-DD / OSFP 无损光缆 | 深邃宝蓝 `#1D4ED8` | 电光天蓝 `#38BDF8` | `2.8px` 实线（无虚线） | **粗实线** | `strokeWidth=2.8;` |
| **`200G`** | `200G ~ 399G` | QSFP56 光模块 / AOC | 翡翠青绿 `#0D9488` | 荧光翠青 `#2DD4BF` | `2.3px` 实线（无虚线） | **中实线** | `strokeWidth=2.3;` |
| **`100G`** | `100G ~ 199G` | QSFP28 光模块 / AOC | 沉稳深橙 `#C2410C` | 珊瑚亮橙 `#FB923C` | `2.0px` 长虚线 (`12,4`) | **长虚线** | `dashed=1;dashPattern=12 4;strokeWidth=2;` |
| **`25G`** | `25G ~ 99G` *(含 40G/50G)* | SFP28 光模块 / DAC 铜缆 | 皇家紫罗兰 `#7C3AED` | 亮紫罗兰 `#A78BFA` | `1.8px` 点划线 (`8,3,2,3`) | **点划线** | `dashed=1;dashPattern=8 3 2 3;strokeWidth=1.8;` |
| **`10G`** | `10G ~ 24G` | SFP+ 万兆光口 / DAC | 琥珀金棕 `#B45309` | 亮琥珀金 `#FBBF24` | `1.5px` 短虚线 (`5,3`) | **短虚线** | `dashed=1;dashPattern=5 3;strokeWidth=1.5;` |
| **`1G`** | `< 10G` *(默认 1GE)* | Cat6A 超六类电口网线 | 石墨灰 `#64748B` | 银灰 `#94A3B8` | `1.25px` 细点线 (`2,3`) | **细点线** | `dashed=1;dashPattern=2 3;strokeWidth=1.25;` |
| *(辅助)* **M-LAG 心跳** | 设备间双活心跳 | Peer-Link 堆叠/心跳缆 | 琥珀金 `#D97706` | 亮金 `#FBBF24` | 双横线 + 椭圆环图元 | **M-LAG 环** | 保留专属心跳图元 |

---

## 四、 输入模型、预设款型库与端口校验算法

### 4.1 输入参数结构设计

用户输入分为三大板块：**全局架构策略**、**南向服务器/存储清单**、**各平面交换机与出口设备清单**。支持同一平面/资源池添加多种不同款型的设备条目，并向后兼容旧版 JSON 存档。

```json
{
  "projectMeta": {
    "title": "某智算中心一期 128节点千卡集群网络架构图（含高性能存储入参）",
    "subtitle": "400GE RoCEv2 二层轨优化 · 独立入参存储 Leaf 分池 + 数据面温冷存储双池",
    "version": "v1.6",
    "theme": "light",
    "displayMode": "representative",
    "linkStyle": "clos",
    "mgmtLinkStyle": "bus_dashed",
    "showLinkLabels": true
  },
  "visiblePlanes": {
    "core": true,
    "param": true,
    "data": true,
    "biz": true,
    "mgmt": true
  },
  "architecturePolicy": {
    "paramPlaneTopology": "rail_optimized_2tier",
    "railsCount": 8,
    "podSize": 64,
    "paramStorageMode": "dedicated",
    "storagePlaneMode": "dedicated",
    "autoHideEmptyDataPlane": true,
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
        "param": { "ports": 8, "speedGbps": 400 },
        "data":  { "ports": 2, "speedGbps": 200 },
        "biz":   { "ports": 2, "speedGbps": 25 },
        "mgmt":  { "ports": 1, "speedGbps": 1 }
      }
    },
    {
      "id": "srv_param_sto",
      "category": "param_storage",
      "name": "高性能入参全闪存储集群",
      "model": "NVMe 全闪训推缓存节点 (GPUDirect / 3FS / A800级)",
      "count": 8,
      "nics": {
        "param": { "ports": 4, "speedGbps": 400 },
        "data":  { "ports": 0, "speedGbps": 0 },
        "biz":   { "ports": 2, "speedGbps": 25 },
        "mgmt":  { "ports": 1, "speedGbps": 1 }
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
        "data":  { "ports": 2, "speedGbps": 100 },
        "biz":   { "ports": 2, "speedGbps": 25 },
        "mgmt":  { "ports": 1, "speedGbps": 1 }
      }
    },
    {
      "id": "srv_storage",
      "category": "storage_node",
      "name": "数据面容量型并行存储节点",
      "model": "分布式混闪/全闪容量存储节点",
      "count": 16,
      "nics": {
        "param": { "ports": 0, "speedGbps": 0 },
        "data":  { "ports": 2, "speedGbps": 200 },
        "biz":   { "ports": 2, "speedGbps": 25 },
        "mgmt":  { "ports": 1, "speedGbps": 1 }
      }
    }
  ],
  "networkDevices": {
    "wanAndCore": {
      "wanType": "互联网多线 BGP + 政企云专线",
      "routers":   { "enabled": true, "model": "高端核心出口路由器", "count": 2, "uplinkSpeed": 100 },
      "firewalls": { "enabled": true, "model": "万兆/百G数据中心防火墙", "count": 2, "deployMode": "inline_ha" },
      "loadBalancers": { "enabled": true, "model": "应用交付 AD/LB", "count": 2, "deployMode": "bypass" },
      "coreSwitches": { "model": "框式/盒式核心交换机 (32×100G + 8×400G)", "count": 2, "downlinkPorts": 32, "downlinkSpeed": 100 }
    },
    "paramPlane": {
      "core":  { "enabled": false, "model": "64×400G Core", "count": 0, "ports": 64, "speedGbps": 400 },
      "spine": { "model": "64×400GE 无损智算交换机", "count": 18, "ports": 64, "speedGbps": 400 },
      "leaf":  { "model": "64×400GE 无损智算交换机", "count": 32, "downlinkPorts": 32, "uplinkPorts": 32, "speedGbps": 400 },
      "storageLeaf": { "enabled": true, "model": "32×400GE 无损存储接入交换机", "count": 2, "downlinkPorts": 16, "uplinkPorts": 16, "speedGbps": 400, "mlag": true }
    },
    "dataPlane": {
      "spine": { "model": "64×200GE 存储核心", "count": 4, "ports": 64, "speedGbps": 200 },
      "leaf":  { "model": "48×200GE 存储接入交换机", "count": 10, "downlinkPorts": 32, "uplinkPorts": 16, "speedGbps": 200 }
    },
    "bizPlane": {
      "agg":  { "enabled": true, "model": "32×100GE 业务汇聚交换机", "count": 2, "downlinkPorts": 28, "uplinkPorts": 4, "speedGbps": 100 },
      "leaf": { "model": "48×25GE + 8×100GE 业务接入 ToR", "count": 8, "downlinkPorts": 48, "downlinkSpeed": 25, "uplinkPorts": 8, "uplinkSpeed": 100 }
    },
    "mgmtPlane": {
      "agg":  { "enabled": true, "model": "24×10GE + 4×25GE 管理汇聚", "count": 2, "downlinkPorts": 24, "downlinkSpeed": 10, "uplinkPorts": 4, "uplinkSpeed": 25 },
      "leaf": { "model": "48×1GE电 + 4×10GE光 带外OOB交换机", "count": 6, "downlinkPorts": 48, "downlinkSpeed": 1, "uplinkPorts": 4, "uplinkSpeed": 10 }
    }
  }
}
```

### 4.2 内置款型模板库与自定义扩展

为加快录入速度，工具内置智算中心主流通用规格字典（同时支持用户直接输入自定义厂商型号名称，如华为 CloudEngine、H3C、锐捷、中兴、NVIDIA Spectrum/Quantum、Arista 等）：

- **服务器与存储预设模板（`SERVER_TEMPLATES`）**：
  - `8卡 400G 旗舰训推 GPU 服务器`（8×400G 参数 + 2×200G 数据 + 2×25G 业务 + 1×1G BMC）
  - `8卡 200G 标准训练 GPU 服务器`（8×200G 参数 + 2×100G 数据 + 2×25G 业务 + 1×1G BMC）
  - `4卡 PCIe 推理 GPU 服务器`（2×200G 参数 + 2×100G 数据 + 2×25G 业务 + 1×1G BMC）
  - **`高性能入参全闪存储节点 (400G RDMA)`**（分类 `param_storage`，`4×400G 入参 + 0×数据 + 2×25G 业务 + 1×1G BMC`，适用于 GPUDirect Storage / 3FS / OceanStor A800 热缓存池）
  - **`高性能入参全闪存储节点 (200G RDMA)`**（分类 `param_storage`，`4×200G 入参 + 0×数据 + 2×25G 业务 + 1×1G BMC`）
  - `数据面并行存储节点 (NVMe/混闪)`（分类 `storage_node`，`0×参数 + 4×200G 数据 + 2×25G 业务 + 1×1G BMC`）
  - `通用 CPU 管理/调度节点`、`运维监控/带外管控节点`
- **交换机预设模板（`SWITCH_PRESETS`）**：
  - 参数面高速无损交换机（含 `Param-Leaf` 与 `Param-Sto-Leaf` 共用/专用规格）：`128×800GE`、`128×400GE`、`64×800GE`、`64×400GE`、`32×400GE`、`64×200GE`、`32×200GE`
  - 数据面存储交换机：`128×400GE`、`64×400GE`、`64×200GE`、`48×200GE`、`32×100GE`
  - 业务与汇聚交换机：`48×25GE + 8×100GE`、`48×10GE + 6×100GE`、`32×100GE`、`64×100GE`、`32×400GE`
  - 带外管理交换机：`48×1GE + 4×10GE`、`24×1GE + 4×10GE`
- **一键场景预设（`PRESET_SCENARIOS`，共 6 套典型架构）**：
  1. `small_64gpu`：小型智算微集群（8台 / 64卡）
  2. `all_in_param_256gpu`：**全量存储入参精简集群（32台256卡 · 无独立数据面）** — 展示算存一体全走参数面、自动收起独立数据面的极简四平面架构
  3. `medium_512gpu`：中型标准智算集群（64台 / 512卡）
  4. `large_1024gpu`：大型千卡智算集群（128台 / 1024卡 · 传统五平面）
  5. `param_sto_1024gpu`：**千卡训推 + 双存储池集群（128台1024卡 · 入参全闪 + 数据面温冷池）** — 展示独立 `Param-Sto-Leaf` 分池上联 `Param-Spine` 与数据面常规存储并存的生产级标杆架构
  6. `mega_4096gpu`：超大规模多Pod集群（512台 / 4096卡 / 三层 Core-Spine-Leaf）

### 4.3 端口配比校验与“一键自动配平”算法

系统支持**双向工作流**：既允许用户手工指定所有交换机台数并由系统执行校验，也允许用户仅输入服务器与存储规模后点击**「智能配平交换机」**自动回填全网五平面交换机数量。

1. **参数面「计算 + 存储入参」双流端口与联合收敛比核算公式**：
   - **需求流拆分识别规则**：
     - 凡满足 `category === 'param_storage' || category === 'storage_node'` 且 `nics.param.ports > 0` 的节点归入**入参存储流**：需求口数 $P_{\text{param\_sto}} = \sum (N_i \cdot k_{\text{param}, i})$，需求带宽 $BW_{\text{param\_sto}} = \sum (N_i \cdot k_{\text{param}, i} \cdot v_{\text{param}, i})$；
     - 其余 `nics.param.ports > 0` 的算力节点归入**GPU 计算流**：需求口数 $P_{\text{param\_calc}} = \sum (N_j \cdot k_{\text{param}, j})$，需求带宽 $BW_{\text{param\_calc}} = \sum (N_j \cdot k_{\text{param}, j} \cdot v_{\text{param}, j})$。
   - **模式 A：独立参数面存储 Leaf 分池（`paramStorageMode === 'dedicated'`，默认推荐）**
     - **计算 Leaf (`paramPlane.leaf`) 校验**：仅承接 $P_{\text{param\_calc}}$，可用下行口 $C_{\text{calc\_down}} = N_{\text{leaf}} \times D_{\text{leaf}}$。若 $C_{\text{calc\_down}} < P_{\text{param\_calc}}$ 则触发 `err` 缺口告警；若开启 `Rail-Optimized`（轨数 $R$），**仅对计算 Leaf 台数 $N_{\text{leaf}}$ 校验 $N_{\text{leaf}} \bmod R === 0$**（独立存储 Leaf 台数绝不混入 GPU 轨数整除校验）。
     - **独立存储 Leaf (`paramPlane.storageLeaf`) 校验**：承接 $P_{\text{param\_sto}}$，可用下行口 $C_{\text{sto\_down}} = N_{\text{sto\_leaf}} \times D_{\text{sto\_leaf}}$。
       - 若 $P_{\text{param\_sto}} > 0$ 且 $C_{\text{sto\_down}} < P_{\text{param\_sto}}$，触发 `err`：「参数面存储 Leaf (`Param-Sto-Leaf`) 下行端口不足，缺口 X 口」；
       - **奇偶高可用校验**：若 $N_{\text{sto\_leaf}} > 0$ 且 $N_{\text{sto\_leaf}} \bmod 2 \neq 0$，触发 `warn` 提示成对偶数部署（$\ge 2$ 台）以满足存储双归 M-LAG / 多路径冗余。
     - **共享 `Param-Spine` 联合上联与收敛比**：
       $$BW_{\text{up\_plan}} = N_{\text{leaf}} \cdot U_{\text{leaf}} \cdot v_{\text{leaf}} + N_{\text{sto\_leaf}} \cdot U_{\text{sto\_leaf}} \cdot v_{\text{sto\_leaf}}, \qquad BW_{\text{spine}} = N_{\text{spine}} \cdot P_{\text{spine}} \cdot v_{\text{spine}}$$
       $$\text{Ratio}_{\text{param}} = \frac{BW_{\text{param\_calc}} + BW_{\text{param\_sto}}}{\min\left(BW_{\text{up\_plan}},\; BW_{\text{spine}}\right)}$$
       当 $N_{\text{spine}} > 0$ 且 $BW_{\text{spine}} < BW_{\text{up\_plan}}$（或单台 Spine 端口数 $P_{\text{spine}} < N_{\text{leaf}} + N_{\text{sto\_leaf}}$ 无法实现单跳全互联）时，触发 `warn` 架构提示。
   - **模式 B：与计算 Leaf 混插合用（`paramStorageMode === 'shared'`）**
     - `Param-Sto-Leaf` 台数计为 `0`；计算 Leaf 下行口统一承载 $P_{\text{param\_calc}} + P_{\text{param\_sto}}$，上联至 `Param-Spine` 统一计算收敛比。

2. **数据面（含零数据面自动收起）、业务面与管理面核算**：
   - **数据面**：汇总全网 `nics.data.ports > 0` 需求口数 $P_{\text{data}}$。支持四种形态：`dedicated`（独立二层 Spine-Leaf）、`single_tier`（单层 M-LAG）、`converged`（与业务面融合）、**`none`（不建独立数据面 · 全量存储入参）**。当 `storagePlaneMode === 'none'` 或 `autoHideEmptyDataPlane !== false && P_data === 0 && N_data_leaf === 0` 时，数据面状态标记为 `全量入参免建` 且画布自动隐藏数据面泳道。
   - **业务面**：自动合并 GPU 池、CPU 池、**高性能入参存储池**与**数据面常规存储池**的全部业务网口（强制偶数 ToR M-LAG 校验）。
   - **管理面**：自动汇总**全量服务器/双存储池 BMC 口 + 全网所有交换机（含新增 `Param-Sto-Leaf`）/防火墙/路由器的带外 Mgmt 口**，精确核算 OOB ToR 容量。

---

## 五、 离线网页技术架构设计（Zero-Dependency 单文件方案）

### 5.1 技术栈选型与理由

| 模块维度 | 技术选型 | 设计考量 |
| :--- | :--- | :--- |
| **交付形态** | 单文件独立 HTML（Single-File `.html`） | 无需安装 Node/Python 环境、无需启动本地服务，拷贝到任意内网电脑双击即用 |
| **UI 与样式** | 原生 HTML5 + CSS3（CSS Variables 主题系统）+ 原生 ES6 Module | 零运行时框架体积负担，毫秒级冷启动，内置浅色工程图纸风与深色科技大屏风两套 CSS 变量主题 |
| **拓扑渲染引擎** | **自研参数化确定性 SVG 渲染引擎** | 原生 SVG 生成器精确控制每一个分区泳道、双子池 Leaf 卡片、端口徽标、M-LAG 环及五轨正交折线，天然支持无损 SVG 导出 |
| **交互控制** | 原生 SVG ViewBox 缩放平移控制器 + 悬停链路高亮（Hover Path Tracing） | 支持鼠标滚轮以光标为中心无级缩放、拖拽平移、适应画布（Fit View）、点击平面过滤及节点详情浮窗 |
| **导出管线** | SVG 序列化 + Offscreen Canvas 高倍光栅化（PNG）+ `.drawio` mxGraph XML 转换器 | 全部基于浏览器原生 `Blob`、`XMLSerializer` 与 `HTMLCanvasElement` API，100% 离线完成导出 |

### 5.2 核心软件分层架构

```mermaid
flowchart LR
    subgraph UILayer["交互视图层 (UI Layer)"]
        LeftPanel["左侧：服务器/双存储池与五平面配置面板"]
        TopBar["顶部：6套预设 / 展示粒度 / 平面开关 / 导出栏"]
        CanvasViewport["中间：可缩放交互式 SVG 拓扑画布"]
        BottomDrawer["底部可折叠：端口占用校验与光模块 BOM 表"]
    end

    subgraph CoreEngine["核心计算与布局层 (Topology Engine)"]
        StateStore["响应式配置状态机 (main.js)"]
        Validator["端口核算、收敛比与智能配平器 (validator.js)"]
        LayoutEngine["分区泳道与双子池确定性布局引擎 (layout-engine.js)"]
    end

    subgraph OutputLayer["渲染与多格式导出层 (Render & Export)"]
        SVGRenderer["矢量图元与五轨正交连线渲染器 (svg-renderer.js)"]
        PNGExporter["超清 PNG/SVG 导出器 (export-image.js)"]
        DrawioExporter["Draw.io (.drawio XML) 映射导出器 (export-drawio.js)"]
        BOMExporter["JSON 存档 / CSV 物料表导出器 (export-bom.js)"]
    end

    LeftPanel --> StateStore
    TopBar --> StateStore
    StateStore --> Validator
    Validator --> BottomDrawer
    StateStore --> LayoutEngine
    Validator --> LayoutEngine
    LayoutEngine --> SVGRenderer
    SVGRenderer --> CanvasViewport
    SVGRenderer --> PNGExporter
    LayoutEngine --> DrawioExporter
    Validator --> BOMExporter
```

### 5.3 工程目录结构（模块化源码 -> 单文件构建）

```text
aidc-topology-designer/
├── AGENTS.md                     # Carbon × Neon 双模型协作规范
├── DESIGN.md                     # 本顶层架构与演进指导文档
├── dist/
│   └── aidc-topology-tool.html   # 构建产出的单文件纯离线可执行网页（交付物）
├── scripts/
│   └── bundle-single-html.mjs    # 零依赖打包脚本：将 src/ 下 CSS+JS 内联编译为单 HTML
├── src/
│   ├── index.html                # 页面骨架模板
│   ├── main.js                   # 状态管理、左侧三标签表单与全局交互控制器
│   ├── styles/
│   │   ├── main.css              # 工作台三栏布局与表单组件样式
│   │   └── themes.css            # 浅色标书主题 / 深色汇报主题及平面色板变量
│   ├── data/
│   │   ├── device-catalog.js     # 服务器（含入参全闪存储）、交换机、安全设备预设款型库
│   │   └── presets.js            # 6 套典型集群快速预设方案（含双存储池与全量入参预设）
│   ├── engine/
│   │   ├── validator.js          # 端口容量校验、入参存储分池/混插核算、智能配平、BOM统计
│   │   └── layout-engine.js      # 计算五大分区包围盒、双Leaf子池坐标、五轨走廊与连线路径
│   ├── render/
│   │   ├── svg-icons.js          # 内置精致矢量网络设备图元（含高性能入参存储专属图标）
│   │   ├── svg-renderer.js       # 渲染分区框、设备卡片、M-LAG标识、束线、标题栏与图例
│   │   └── viewport.js           # 画布平移、缩放、悬停上下游高亮交互控制
│   └── export/
│       ├── export-image.js       # 独立内联样式 SVG 导出与 2x/4x 高清 PNG 导出
│       ├── export-drawio.js      # 将坐标与图元导出为标准 mxGraph (.drawio) XML 格式
│       └── export-bom.js         # JSON 配置导入导出与设备/光模块 BOM CSV 导出
└── tests/
    └── verify.mjs                # 全预设×全粒度几何防重叠/防越界、XML 1.0、配平与导出回归套件
```

---

## 六、 用户界面与交互工作流设计

### 6.1 三栏式工程工作台规范

1. **顶部全局工具栏（Header Bar）**
   - **左侧**：快速场景预设下拉框（涵盖传统五平面、**千卡双存储池（入参+入数）**、**256卡全量存储入参（无独立数据面）** 等 6 套样板）。
   - **中部视图控制**：展示粒度切换（`[全展开]` | `[首尾省略]` | `[叠卡聚合]`）、平面显隐过滤胶囊、主题切换。
   - **右侧动作组**：`[⚡ 智能配平交换机]` 按钮（支持同步推算 `Param-Sto-Leaf` 与共享 `Param-Spine`）、多格式离线导出菜单。

2. **左侧折叠配置面板（Input Inspector）**
   - **Tab 1：服务器与存储规模**
     - 节点分类新增 **`高性能入参存储节点 (param_storage)`**（配专属靛青色角标 `入参存储池`），与 `数据面存储节点 (storage_node)` 可同时存在或单独配置。
     - 当节点为 `param_storage` 时，参数面网卡输入格高亮提示 `入参 RDMA 网卡（口数 × 速率）`。
   - **Tab 2：五大网络平面交换机配置**
     - **「二、参数面（RDMA 计算与入参存储网）」卡片**：
       - 新增 **「存储入参接入模式」** 下拉框：`独立参数面存储 Leaf 分池 (Param-Sto-Leaf，推荐)` / `与计算 Leaf 混插合用`。
       - 当处于 `dedicated` 分池模式时，在计算 Leaf 下方展示 **「参数面存储 Leaf (`Param-Sto-Leaf`)」** 配置区（支持独立套用参数面交换机预设款型、配置台数、下行口数、上行口数、速率及 `M-LAG 双归标识` 开关；当入参存储需求为 0 且台数为 0 时可紧凑显示提示）。
     - **「三、数据面（高速存储网）」卡片**：
       - 存储网架构形态下拉框升级为 4 项：`独立二层存储网 (Spine-Leaf)` / `独立单层存储交换机 (M-LAG)` / `与业务面融合部署` / **`不建独立数据面（全量存储入参）`**。
   - **Tab 3：架构参数与图纸样式**
     - 新增勾选开关：`当数据面端口需求为 0 时自动收起数据面泳道`（默认开启 `autoHideEmptyDataPlane: true`）。

---

## 七、 关键设备图元与视觉细节规范

- **参数面双子池交换机卡片（`Param-Leaf` vs `Param-Sto-Leaf`）**：
  - `Param-Leaf`（计算子池）：保持科技蓝（`#1D4ED8` / `#38BDF8`）左边框与标题；
  - `Param-Sto-Leaf`（入参存储子池）：采用**冰川靛青 / 电光靛蓝**（`#0284C7` / `#818CF8`）左边框、存储交换机专属图标或标签（如 `Param-Sto-Leaf #01`）与独立端口利用进度条；两子池上方绘制轻量分池导引胶囊（`计算 Leaf 池` | `入参存储 Leaf 池`）。
- **高性能入参存储节点卡片（`param_storage`）**：
  - 采用专属高速全闪阵列矢量图标（`param_storage`：NVMe 多层闪存柱 + 高速闪电/RDMA 标识），卡片外框与右上角数量胶囊使用 `param_sto` 靛青主色高亮；
  - 顶部网卡锚点端子将参数口渲染为加宽 **`[入参]`** 靛青端子（宽 `26px`，文字 `入参`），底部网卡胶囊显示 `入参: 4×400G`，与 GPU 节点的蓝色 `[参]` 端子直观区分。

---

## 八、 分阶段演进路线图（Evolution Roadmap）

```mermaid
flowchart LR
    P1["Phase 1 (v1.0 ✅): 五平面确定性拓扑 + 校验配平 + SVG/PNG/JSON"] --> P2["Phase 2 (v1.5~v1.7 🚀): Draw.io/BOM + 存储入参 + 线缆速率视觉编码"]
    P2 --> P3["Phase 3 (v2.0): 机柜落位视图联动 + 端口级布线矩阵表导出"]
```

### Phase 1：MVP 核心可用版（v1.0 — ✅ 已完成）
- [x] 单文件离线打包流水线、五大架构域、三级展示粒度、双主题、端口校验与 SVG/PNG/JSON 导出。

### Phase 2：工程深化与生态互通版（v1.5 ~ v1.7）
- [x] **Draw.io (`.drawio`) 原生文件导出**与**光模块/线缆 BOM CSV 导出**。
- [x] **高性能存储直入参数面（存储入参，v1.6 — ✅ 已完成）**：支持独立 `Param-Sto-Leaf` 分池与计算 Leaf 混插双模式、双存储池（入参全闪池 + 数据面容量池）共存、零数据面自动收起及五轨正交专属靛青链路表达。
- [ ] **按线缆速率规格多维视觉区分（v1.7 当前迭代）**：全局连线与汇流母线按 `800G / 400G / 200G / 100G / 25G / 10G / 1G` 实施「颜色 + 虚实 + 线宽」7 档双重编码，动态渲染底部线缆规格图例并同步至 `.drawio` 导出。
- [ ] **多类型异构算力池混部深度支持**：支持训推旗舰池与推理池分 Pod 挂载表达。

### Phase 3：施工交付级增强版（v2.0）
- [ ] **端口级点对点连线表（Port-to-Port Cable Matrix）生成**。
- [ ] **高密机柜布局视图（Rack Elevation View）切换**与企业角标水印配置。

---

## 九、 「高性能存储直入参数面（存储入参）」模块级实施与验收规范（v1.6 ✅ 已归档）

本章节为 **Carbon** 输出的 v1.6 工程设计契约（已由 Neon 交付并合入 `main`）。

### 9.1 布局几何与防越界硬约束（[`src/engine/layout-engine.js`](./src/engine/layout-engine.js)）

1. **参数面底层双子池同行并列算法（Peer Leaf Sub-Pools）**：
   - 当 `visible.param` 为真且 `policy.paramStorageMode !== 'shared'` 且 `Number(net.paramPlane?.storageLeaf?.count) > 0` 时，参数面底层（Leaf 层）拆分为左右两个同高度（`y` 与 `cardH` 相同）并列子池：
     - 左子池 `calcLeaf`（`roleKey: 'leaf'`, `title: 'Param-Leaf'`）；当右子池存在时，`makeDisplaySlots` 传入 `compactRepresentative: true`，使首尾省略模式呈现对称 2 卡 + 省略胶囊（`Rail-1 #01 ··· 共N台 ··· Rail-8 #N`），避免单行过宽。
     - 右子池 `stoLeaf`（`roleKey: 'sto_leaf'`, `title: 'Param-Sto-Leaf'`, **`plane: 'param'`, `subPlane: 'param_sto'`**）；支持 `showMlag: net.paramPlane.storageLeaf.mlag !== false && count >= 2`。
     - **关键属性约束**：`Param-Sto-Leaf` 节点与省略胶囊的 `plane` 字段**必须保持为 `'param'`**（以严格归属 `zone_param` 泳道包围盒，通过 `zoneByPlane` 越界断言），同时附加 `subPlane: 'param_sto'` 供渲染器与 `.drawio` 导出器识别冰川靛青色系。
   - **最小宽度精确累加**：设左右子池最小行宽分别为 $W_{\text{calc}} = \text{calcRowMinWidth}(\text{slots}_{\text{calc}}, \text{minCardW}, \text{ellipsisW}, \text{gap}_{\text{calc}}, 0)$ 与 $W_{\text{sto}} = \text{calcRowMinWidth}(\text{slots}_{\text{sto}}, \text{minCardW}, \text{ellipsisW}, \text{gap}_{\text{sto}}, 0)$，子池间距 $\text{subPoolGap} = 28\text{px}$，两侧内边距 $2 \times 18 = 36\text{px}$，则双子池行最小所需宽度为：
     $$W_{\text{leaf\_row}} = W_{\text{calc}} + \text{subPoolGap} + W_{\text{sto}} + 36$$
     `requiredPlaneWidths.param` 取 $\max(\text{minBaseW}, W_{\text{core}}, W_{\text{spine}}, W_{\text{leaf\_row}})$，确保任何展示粒度下卡片宽度 $\ge \text{minCardW}$ 且 100% 位于 `[zone.x + 16, zone.x + zone.w - 16]` 安全区内，左右子池间距恒 $\ge 28\text{px}$ 绝不重叠。
   - **双子池上联 `Param-Spine`**：`calcLeaf` 节点群与 `stoLeaf` 节点群均作为 Leaf 层节点与上方 `Param-Spine` 生成 Clos 交叉束线或 Bus 汇流母线；其中连向 `stoLeaf` 的上联线标记 `plane: 'param', subPlane: 'param_sto'`，直观体现入参存储流经 `Param-Sto-Leaf -> Param-Spine -> Param-Leaf -> GPU` 的无损交换路径。
   - **子池分界导引（可选轻量装饰）**：在左右子池之间的 `subPoolGap` 中点绘制一条柔和垂直虚线分隔线（不计入节点碰撞框），并在子池上方 `y - 13`（需确保 `y >= zone.y + 48` 不触碰泳道顶栏 `zone.y + 34`）或连线标签中清晰标识。

2. **五轨正交汇流走廊（5-Lane Horizontal Bus Corridor）**：
   - 当存在入参存储节点（即存在 `(category === 'param_storage' || category === 'storage_node') && nics.param.ports > 0` 的活跃服务器节点）时，正交走廊高度扩展为 `corridorH = 88`，五条平行水平轨道 Y 坐标固定为：
     - `biz`: `corridorTopY + 10`
     - `param`: `corridorTopY + 24`（仅连接 `Param-Leaf` ↔ 非存储类算力节点的 `[参]` 锚点）
     - `param_sto`: `corridorTopY + 38`（当 `paramStorageMode === 'dedicated'` 且 `stoLeafNodes.length > 0` 时连接 `Param-Sto-Leaf`，否则在 `shared` 模式下连接 `Param-Leaf` ↔ 入参存储节点的 `[入参]` 锚点，连线与母线均标记 `plane: 'param', subPlane: 'param_sto'`）
     - `data`: `corridorTopY + 52`
     - `mgmt`: `corridorTopY + 66`
   - 当不存在入参存储节点时，保持原 4 轨紧凑高度 `corridorH = 74` 零视觉变化。

3. **南向资源池排序与数据面自动收起**：
   - 南向资源池横向排序权重更新为：`{ cpu_server: 1, gpu_server: 2, param_storage: 3, storage_node: 4, ops_node: 5 }`；卡片宽度权重：`gpu_server` 为 `2.1`，`param_storage` 为 `1.3`，其余为 `1.15`。
   - 数据面泳道显隐条件：`const showDataZone = visible.data && policy.storagePlaneMode !== 'converged' && policy.storagePlaneMode !== 'none' && !(policy.autoHideEmptyDataPlane !== false && summary.planeStatus.data.reqPorts === 0 && Number(net.dataPlane?.leaf?.count || 0) === 0);`。

### 9.2 各模块改动清单

| 目标模块 | 核心职责与改动要点 |
| :--- | :--- |
| [`src/data/device-catalog.js`](./src/data/device-catalog.js) | `SERVER_TEMPLATES` 新增 400G/200G `param_storage` 高性能入参全闪存储模板；`CATEGORY_META` 新增 `param_storage: { label: '高性能入参存储节点', short: '入参存储池' }` |
| [`src/data/presets.js`](./src/data/presets.js) | 新增 `all_in_param_256gpu`（全量存储入参·无独立数据面）与 `param_sto_1024gpu`（千卡双存储池·独立 `Param-Sto-Leaf`）；同步更新 [`src/index.html`](./src/index.html) 顶部 `#presetSelect` 选项 |
| [`src/engine/validator.js`](./src/engine/validator.js) | 拆分 `reqParamCalcPorts` 与 `reqParamStoPorts`；支持 `paramStorageMode` (`dedicated` / `shared`) 与 `storagePlaneMode: 'none'`；计算 `Param-Sto-Leaf` 利用率、偶数校验、共享 Spine 联合收敛比、OOB 端口汇总、BOM 设备与线缆分项；升级 `autoBalanceSwitches` 自动配平 `storageLeaf` 与联合 `spine` |
| [`src/engine/layout-engine.js`](./src/engine/layout-engine.js) | 实现参数面底层 `Param-Leaf` + `Param-Sto-Leaf` 双子池同行布局、五轨正交走廊 `param_sto` 专轨路由、南向资源池 5 类排序及零数据面自动收起 |
| [`src/render/svg-icons.js`](./src/render/svg-icons.js) | 新增 `param_storage` 高性能全闪入参存储图标（全闪阵列 + RDMA 闪电/加速标识） |
| [`src/render/svg-renderer.js`](./src/render/svg-renderer.js) | `getThemePalette` 新增 `param_sto` 靛青色板（浅色 `#0284c7` / 深色 `#818cf8`）；节点与连线支持 `subPlane === 'param_sto'` 着色；入参存储服务器渲染 `[入参]` 端子与 `入参: N×MG` 胶囊；存在入参链路时图例栏自动展示 `入参存储直通链路` 色标 |
| [`src/export/export-drawio.js`](./src/export/export-drawio.js) | `PLANE_STYLES` 新增 `param_sto` 样式映射；导出节点与连线时优先读取 `subPlane || plane` 并以 `${src}->${tgt}_${l.subPlane \|\| l.plane}` 去重，确保 `.drawio` 完整保留入参存储色系与拓扑连线 |
| [`src/main.js`](./src/main.js) & [`src/styles/`](./src/styles/) | Tab 1 支持选择 `param_storage` 分类与高亮入参网卡提示；Tab 2 参数面卡片新增 `存储入参接入模式` 与 `Param-Sto-Leaf` 配置区，数据面卡片新增 `不建独立数据面（全量存储入参）`；Tab 3 新增零数据面自动收起开关；导入旧版 JSON 时安全补齐默认字段 |

### 9.3 自动化测试准入标准（[`tests/verify.mjs`](./tests/verify.mjs) 必测矩阵）

Neon 提交代码前必须扩展 `tests/verify.mjs` 并确保 `npm run build && npm test` 100% 通过：

1. **全量预设 × 全展示粒度几何与 XML 校验（6 套预设 × 3 种粒度 = 18 种组合）**；
2. **分池模式（`dedicated`）拓扑与路由专项断言**；
3. **混插模式（`shared`）切换断言**；
4. **全量存储入参（零数据面自动收起）断言**；
5. **智能配平与 Rail 独立校验断言**；
6. **多格式导出完整性断言**。

---

## 十、 「按线缆速率规格视觉区分（v1.7）」实施与验收规范（Carbon → Neon 交付契约）

本章节遵循 [`DESIGN.md §1.2`](./DESIGN.md#12-核心工程与架构设计原则kiss-优先) 的 **KISS 原则**，不引入模式切换开关、不新增冗余打包文件，通过单一纯函数查表驱动全链路、图例与 Draw.io 导出的一致性升级。

### 10.1 唯一事实来源：线缆速率规格字典（[`src/data/device-catalog.js`](./src/data/device-catalog.js)）

直接在 `src/data/device-catalog.js`（已在 [`scripts/bundle-single-html.mjs`](./scripts/bundle-single-html.mjs) 依赖序首位，零打包脚本改动）中导出 `CABLE_SPEED_SPECS` 与 `getCableSpeedStyle(speedGbps, theme = 'light')`：

```js
export const CABLE_SPEED_SPECS = [
  { tier: '800G', minGbps: 800, label: '800GE 双实线', light: '#be123c', dark: '#fb7185', width: 4.8, double: true,  dash: '',        drawioWidth: 1.5 },
  { tier: '400G', minGbps: 400, label: '400GE 粗实线', light: '#1d4ed8', dark: '#38bdf8', width: 2.8, double: false, dash: '',        drawioWidth: 2.8 },
  { tier: '200G', minGbps: 200, label: '200GE 中实线', light: '#0d9488', dark: '#2dd4bf', width: 2.3, double: false, dash: '',        drawioWidth: 2.3 },
  { tier: '100G', minGbps: 100, label: '100GE 长虚线', light: '#c2410c', dark: '#fb923c', width: 2.0, double: false, dash: '12,4',    drawioWidth: 2.0 },
  { tier: '25G',  minGbps: 25,  label: '25GE 点划线',  light: '#7c3aed', dark: '#a78bfa', width: 1.8, double: false, dash: '8,3,2,3', drawioWidth: 1.8 },
  { tier: '10G',  minGbps: 10,  label: '10GE 短虚线',  light: '#b45309', dark: '#fbbf24', width: 1.5, double: false, dash: '5,3',     drawioWidth: 1.5 },
  { tier: '1G',   minGbps: 0,   label: '1GE 细点线',   light: '#64748b', dark: '#94a3b8', width: 1.25,double: false, dash: '2,3',     drawioWidth: 1.25 }
];

export function getCableSpeedStyle(speedGbps, theme = 'light') {
  const s = Number(speedGbps);
  const valid = Number.isFinite(s) && s > 0 ? s : 1;
  const spec = CABLE_SPEED_SPECS.find((item) => valid >= item.minGbps) || CABLE_SPEED_SPECS[CABLE_SPEED_SPECS.length - 1];
  return { ...spec, color: theme === 'dark' ? spec.dark : spec.light };
}
```

- **边界兜底**：任意自定义速率（如 `50G` → `25G` 档、`1600G` → `800G` 档、`0` / `NaN` / `undefined` → `1G` 档）均可确定性命中有效样式，绝不抛出异常或返回 `undefined`。

### 10.2 全画布链路 `speedGbps` 精确透传契约（[`src/engine/layout-engine.js`](./src/engine/layout-engine.js)）

确保 `layout.links` 与 `layout.busChannels` 中**每一条记录**均携带数值字段 `speedGbps`（且 `speedGbps > 0`），移除不再用于控制虚实的孤立 `dashed` / `doubleLine` 特判：

1. **核心汇聚与外网出口区（`link_core_${i}`）**：
   - 旁挂 LB（`b.bypass`）：`speedGbps = Number(wan.coreSwitches?.downlinkSpeed) || 100`，标签同步升级为 `旁挂 2×${speedGbps}GE`；
   - WAN / 路由器 / 防火墙 / 核心交换机串接：`speedGbps = Number(wan.routers?.uplinkSpeed) || Number(wan.coreSwitches?.downlinkSpeed) || 100`。
2. **核心交换机 → 业务面 / 管理面上联（`link_core_to_biz_*`, `link_core_to_mgmt_*`）**：
   - 业务上联：`net.bizPlane?.agg?.enabled && agg.count > 0 ? (Number(net.bizPlane.agg.speedGbps) || 100) : (Number(net.bizPlane?.leaf?.uplinkSpeed) || 100)`；
   - 管理上联：`net.mgmtPlane?.agg?.enabled && agg.count > 0 ? (Number(net.mgmtPlane.agg.uplinkSpeed) || Number(net.mgmtPlane.agg.downlinkSpeed) || 25) : (Number(net.mgmtPlane?.leaf?.uplinkSpeed) || 10)`，标签同步展示速率（如 `${mgmtUpSpeed}GE 管理上联`）。
3. **四大平面内部层间链路（`link_clos_*`, `link_bus_*`）**：
   - 在各层 spec（含 `leftPool` / `rightPool`）增加数值字段 `uplinkSpeedGbps` 并挂到对应节点（`node.uplinkSpeedGbps`）：
     - `biz.leaf`：`Number(net.bizPlane?.leaf?.uplinkSpeed) || 100`
     - `param.spine`（三层连 Core）：`Number(net.paramPlane?.core?.speedGbps) || Number(net.paramPlane?.spine?.speedGbps) || 400`
     - `param.leaf`（计算池）：`Number(net.paramPlane?.leaf?.speedGbps) || 400`
     - `param.storageLeaf`（入参存储池）：`Number(net.paramPlane?.storageLeaf?.speedGbps) || Number(net.paramPlane?.leaf?.speedGbps) || 400`
     - `data.leaf`：`Number(net.dataPlane?.leaf?.speedGbps) || 200`
     - `mgmt.leaf`：`Number(net.mgmtPlane?.leaf?.uplinkSpeed) || 10`
   - `clos` 模式：每条 `u -> l` 链路取 `speedGbps: l.uplinkSpeedGbps`（使参数面内计算池 `400G` 与入参存储池 `200G` 异构上联自动呈现不同线缆样式）；
   - `bus` 模式：水平总线与上垂线取下层最高速率 `Math.max(...lower.map((n) => Number(n.uplinkSpeedGbps) || 1))`；每条下垂线 `link_bus_l_*` 精确取 `l.uplinkSpeedGbps`。
4. **跨平面正交汇流走廊与服务器接入支线（`bus_*`, `link_leaf_bus_*`, `link_bus_srv_*`）**：
   - `srvAnchors` 中对 `biz` + `storagePlaneMode === 'converged'` 做完整速率/口数兜底：若 `biz.ports === 0 && data.ports > 0`，`ports` 合并计入 `data.ports`，`speed` 取 `Number(sn.nics?.biz?.speedGbps || sn.nics?.data?.speedGbps || 25)`；
   - 服务器垂直接入支线 `link_bus_srv_*`：严格取 `speedGbps: sa.speed`（同一数据面下 `200GE` GPU/存储支线呈翡翠青中实线、`100GE` CPU 支线呈深橙长虚线）；
   - 水平母线 `bus_*` 与交换机下垂线 `link_leaf_bus_*`：取该走廊接入目标的主导最高速率 `laneSpeed = Math.max(...srvAnchors.map((a) => a.speed), 1)`。

### 10.3 SVG 双重编码渲染与动态线缆图例（[`src/render/svg-renderer.js`](./src/render/svg-renderer.js)）

1. **连线与母线渲染（统一由 `getCableSpeedStyle(speedGbps, theme)` 驱动，完整衔接视觉护套与 z 序）**：
   - `busChannels` 与 `links` 均包裹为 `<g class="topo-link" data-related="..." data-plane="..." data-speed="${st.tier}">`（完整保留 `viewport.js` 悬停链路高亮与淡出行为，并保持全部 `topo-link` 位于 `topo-zone-title` 浮层之前）；
   - **线条背景护套（Link Casing）**：对实线档位（`!st.dash`，即 `800G / 400G / 200G`）保留背景护套 `<path stroke="${pal.bg}" stroke-width="${strokeW + 2.4}" opacity="0.85"/>` 以增强交叉清晰度；对虚线档位（`100G / 25G / 10G / 1G`）不加护套以避免割裂虚线缺口；
   - **800G 双实线（`st.double === true`）**：同一路径叠加底色护套 → `stroke="${st.color}" stroke-width="${st.width}"` 外实线 → `stroke="${pal.bg}" stroke-width="1.6"` 中心缝，自然形成清晰双平行实线与干净正交拐角；
   - **其余 6 档**：单 `<path>/<line>` 按 `st.color`、`st.width`（若 `l.thick` 则加粗 `+0.6px`）与 `stroke-dasharray="${st.dash}"` 渲染；
   - **链路标签胶囊**：文字色与边框色统一采用速率色 `st.color`（胶囊边框 `stroke="${st.color}" stroke-opacity="0.45"`）。
2. **底部动态线缆规格图例胶囊（Footer Legend Chips）**：
   - 自动扫描当前 `layout.busChannels` 与 `layout.links` 的 `speedGbps`，按 `CABLE_SPEED_SPECS` 顺序过滤出当前拓扑实际出现的活跃速率档位（当 0 链路时回退展示 `['400G', '200G', '100G', '25G', '1G']`）；
   - 沿用 `<rect class="topo-legend-chip" rx="12" height="24" ...>` 胶囊样式（底色 `fill="${pal.cardBg}"`、边框 `stroke="${st.color}" stroke-opacity="0.45"`），胶囊内绘制 **`34px` 真实样本线**（含 `800G` 双实线双层样本及长虚/点划/短虚/细点完整周期）+ 档位标签（如 `400GE 粗实线`、`100GE 长虚线`），确保任意相邻胶囊间距 `≥ 8px`、全部 7 档同时出现总宽 `< layout.width - 12` 绝不越界；
   - 顶部标题栏底部色条 `topo-title-strip` 继续表达网络平面识别色（5 段，含入参存储链路时 6 段）。

### 10.4 Draw.io 导出同步升级（[`src/export/export-drawio.js`](./src/export/export-drawio.js)）

- 导入 `getCableSpeedStyle`；节点卡片边框仍按所属平面/子池色（`PLANE_STYLES`），所有连线（`edge="1"`）统一按 `const st = getCableSpeedStyle(l.speedGbps, 'light')` 设置：
  - `strokeColor=${st.color};`
  - 若 `st.double`：`shape=link;strokeWidth=${st.drawioWidth};`（Draw.io 原生双实线连接器）；
  - 否则：`strokeWidth=${st.drawioWidth};` + 若 `st.dash` 非空追加 `dashed=1;dashPattern=${st.dash.replace(/,/g, ' ')};`；
- 边去重键采用 `${src}->${tgt}_${l.subPlane || l.plane}_${st.tier}`，确保同节点对不同速率链路不被误去重。

### 10.5 自动化测试准入标准（[`tests/verify.mjs`](./tests/verify.mjs) 必测矩阵）

Neon 提交 PR 前须补充与更新以下自动化断言并保证 `npm run build && npm test` 全部通过：

1. **7 档速率规格映射单测**：验证 `getCableSpeedStyle` 对 `1600 / 800 / 400 / 200 / 100 / 50 / 25 / 10 / 1 / 0 / NaN` 在浅色与深色主题下返回正确 `tier`、互异 `color`、`dash` 与 `double` 标记。
2. **全量 18 种布局链路 `speedGbps` 与视觉不变式断言**：
   - 每一条 `layout.links` 与 `layout.busChannels` 均携带正数 `speedGbps > 0`；
   - 保留 `topo-zone-title` z 序不变式与 `topo-legend-chip` 间距 `≥ 8px`、右边界 `< layout.width - 12` 不变式；
   - 同步更新色条/图例数量断言：`topo-title-strip` 段数等于活跃平面数（`5` 或含 `param_sto` 时 `6`），`topo-legend-chip` 胶囊数等于当前拓扑实际活跃线缆速率档位数。
3. **全 7 档线缆规格（含 `800G` 双实线）同图回归断言**：构造包含 `800G / 400G / 200G / 100G / 25G / 10G / 1G` 全部 7 档速率的拓扑配置（浅色 + 深色双主题），断言：
   - SVG 通过严格 XML 1.0 校验且几何零重叠、零越界；
   - SVG 同时包含 `data-speed="800G"`（且存在 `stroke-width="4.8"` 双实线叠加）、`data-speed="400G"`、`data-speed="200G"`、`data-speed="100G"`（含 `stroke-dasharray="12,4"`）、`data-speed="25G"`（含 `stroke-dasharray="8,3,2,3"`）、`data-speed="10G"`（含 `stroke-dasharray="5,3"`）、`data-speed="1G"`（含 `stroke-dasharray="2,3"`）；
   - 底部图例胶囊包含全部 7 档标签、间距 `≥ 8px` 且最右侧胶囊 `< layout.width - 12`（不越界）。
4. **Draw.io 导出速率样式断言**：对含 `800G` 及多速率的拓扑导出 `.drawio` XML，验证 XML 合法且同时包含 `shape=link`（800G 双线）、`dashPattern=12 4`（100G 长虚线）、`dashPattern=8 3 2 3`（25G 点划线）与对应速率色值。


