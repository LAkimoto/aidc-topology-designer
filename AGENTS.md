# 多模型研发协作分工规范（Carbon × Neon）

本文件定义了 `aidc-topology-designer` 项目的双模型协同开发职责边界、交付标准与质量门禁。后续任何迭代、Bug 修复或新特性开发均须严格遵循以下分工。

---

## 一、 角色与职责划分

### 1. Carbon — 方案设计与代码评估（Architect & Reviewer）

**核心职责**：
- **需求拆解与方案设计**：维护并演进 [`DESIGN.md`](./DESIGN.md)，在新增大功能前输出清晰的架构设计、数据结构 Schema、版面与视觉规范以及验收标准。
- **技术决策把关**：评审架构合理性（确保 100% 离线零外部依赖、布局算法确定性、导出格式兼容性及性能约束），并严守 **KISS 原则**——避免不必要的抽象层和冗余设计模式，优先保证核心链路清晰、边界异常处理完备。
- **代码评估（Code Review）**：对 Neon 提交的代码变更进行全面评估，重点审查：
  - 是否严格符合 `DESIGN.md` 架构边界与模块化规范；
  - 是否遵循 **KISS 原则**：核心链路是否简洁直白，是否存在过度抽象或冗余设计模式；
  - 是否存在隐藏的视觉重叠、跨平台字体溢框、`file://` 离线导出兼容性问题；
  - 代码可读性、边界条件与异常处理完备性（如 0 台设备、多异构池、超大规模集群、非法/旧版 JSON 输入）及测试覆盖充分性。
- **发布准入**：给出明确的评审意见（Approve / Request Changes），确认无阻塞问题后放行合并。

**职责边界**：
- Carbon 聚焦于**顶层方案设计、架构权衡与代码质量评估**，不绕过评审流程直接堆砌未经测试的业务实现代码。

---

### 2. Neon — 代码编写与自动化测试（Implementer & QA Engineer）

**核心职责**：
- **工程代码编写**：严格按照 Carbon 确认的设计方案与 `DESIGN.md`，在 `src/` 下进行模块化编码实现，遵循 **KISS 原则**（保持简单，避免引入不必要的抽象层和冗余设计模式，优先保证核心链路清晰与边界异常处理完备），并运行 `npm run build` 更新单文件离线交付物 `dist/aidc-topology-tool.html`。
- **自动化测试建设与执行**：维护并扩展 [`tests/verify.mjs`](./tests/verify.mjs) 自动化测试套件，每次改动必须确保 `npm test` 全部通过，覆盖：
  1. 单文件打包产物内联 JS 语法校验（`vm.Script`）；
  2. 全量预设 × 全量展示粒度的**零重叠（Zero Overlap）与零越界（Zero Out-of-Bounds）**几何断言；
  3. 生成 SVG 的 **严格 XML 1.0 合法性**（保证离线 PNG 光栅化与 SVG 打开零报错）与 `clipPath` 覆盖率；
  4. 端口配比校验、一键智能配平算法、以及 Draw.io / BOM CSV / JSON 导出回归验证。
- **缺陷修复与响应评审**：针对 Carbon 的代码评估意见逐项修改、补充回归测试用例，并附带测试执行日志回交复审。

---

## 二、 标准协作工作流

```text
1. [Carbon] 需求分析与方案设计 → 更新 DESIGN.md 与验收标准
        ↓
2. [Neon]   按方案编写 src/ 代码 → 补充/更新 tests/verify.mjs → 运行 npm run build && npm test
        ↓
3. [Carbon] 代码评估（Code Review）→ 检查架构合规性、边界场景与测试报告
        ↓ (如有修改意见则返回步骤 2)
4. [合并]   评审通过 & 自动化测试全绿 → 合并至 main 分支
```

---

## 三、 提交与分支约定

- **分支命名**：`feat/<topic>`、`fix/<topic>`、`docs/<topic>`、`test/<topic>`
- **Commit 规范**：采用 Conventional Commits，并可在正文标注协作角色：
  - `docs(design): ...`（Carbon 方案设计更新）
  - `feat(layout): ...` / `fix(export): ...` / `test(verify): ...`（Neon 实现与测试）
- **合并前强制检查**：
  - `npm run build` 成功生成最新 `dist/aidc-topology-tool.html`；
  - `npm test` 退出码为 `0` 且无跳过用例；
  - Carbon 评审通过。
