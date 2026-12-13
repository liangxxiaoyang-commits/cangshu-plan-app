# 02_DOMAIN_LOGIC.md - 核心金融计算规范（纯函数层）

所有逻辑实现于 `src/lib/finance/`，**严禁使用浮点数累加金额**。
- **金额单位**：整数分（`fen: number`，安全整数，`100 元 = 10000`）。
- **比例/偏离/溢价/收益率单位**：整数基点（`bp: number`，`1% = 100 bp`，`100% = 10000 bp`）。

---

## 1. 多币种折算
- 支持币种：`CNY`、`USD`、`HKD`。
- 汇率缩放存储为整数：`rateScaled = Math.round(rate * 10000)`（如 `7.2500 -> 72500`，`CNY -> 10000`）。
- 折算公式：`amountCNYFen = Math.round((originalAmountFen * rateScaled) / 10000)`。
- 保存月度快照时，必须连同当时汇率与 `fxAsof` 一并存入 `MonthlySnapshot`，历史记录永不漂移。

## 2. 货基封顶与增量加仓算法（Water-Filling 缺口优先）
**输入**：
- `buckets`: 各大类当前市值 `currentFen` 与政策目标权重 `targetBp`（严格校验 `sum(targetBp) === 10000`）
- `cashCapFen`: 应急金封顶金额（分，默认 `monthlyExpenseFen * emergencyTargetMonth`）
- `emergencyMode`: `"STRICT"`（未满前全补应急金） | `"PROPORTIONAL"`（按比例同步补）
- `cashOverflowStrategy`: `"PROPORTIONAL"`（封顶后按非现金大类权重等比分配） | `"FIXED_INCOME"`（封顶后全并入债券）
- `newContributionFen`: 本月新增可投资金额（分，`>= 0`）
- `minTradeFen`: 单笔最小交易额（默认 `10000` 分 = 100 元）

**计算步骤**：
1. **边界拦截**：若 `newContributionFen <= 0`，返回全 0 分配，状态为 `NO_CONTRIBUTION`。
2. **应急金判定**：
   - `cashGapFen = Math.max(0, cashCapFen - currentCashFen)`
   - 若 `cashGapFen > 0` 且 `emergencyMode === "STRICT"`：
     - `allocCashFen = Math.min(newContributionFen, cashGapFen)`
     - 若 `allocCashFen === newContributionFen`，直接返回「优先补足应急金」建议，其他大类全为 0。
   - 若 `cashGapFen > 0` 且 `emergencyMode === "PROPORTIONAL"`：
     - `allocCashFen = Math.min(Math.round(newContributionFen * targetCashBp / 10000), cashGapFen)`
   - 若 `cashGapFen === 0`：`allocCashFen = 0`，标记 `isCashCapped = true`。
3. **剩余资金分配（只买不卖）**：
   - `remFen = newContributionFen - allocCashFen`
   - 归一化非现金大类有效权重 `effectiveBp_i`（严格保证总和 `10000 bp`，余数补给权重最大项）。
   - `totalNonCashAfterFen = sum(currentNonCashFen_i) + remFen`
   - `idealFen_i = Math.round(totalNonCashAfterFen * effectiveBp_i / 10000)`
   - `deficitFen_i = Math.max(0, idealFen_i - currentNonCashFen_i)`
   - 若 `sumDeficitFen > 0`：按 `deficitFen_i / sumDeficitFen` 比例分配 `remFen`；否则按 `effectiveBp_i` 等比分配。
4. **实操取整与最小交易额过滤**：
   - 单项分配额若小于 `minTradeFen`（默认 100 元），归并到缺口最大的同类/主项。
   - 各项按 `1000 分`（10 元）取整，最后一项补齐尾差，严格保证 `sum(allocFen) === newContributionFen`。

## 3. 偏离度预警与再平衡判定
- 计算各大类加仓后权重 `actualBp_i = Math.round(valueAfterFen_i * 10000 / totalEvaluatedFen)`。
- `driftBp_i = actualBp_i - effectiveBp_i`。
- 分级规则：
  - `Math.abs(driftBp_i) < 500`：`NORMAL`
  - `500 <= Math.abs(driftBp_i) < 1000`：`WARNING`（通过后续月度定投自然修复）
  - `Math.abs(driftBp_i) >= 1000`：`REBALANCE_REQUIRED`（提示卖出高配→买入低配再平衡，卖出后不得低于目标权重，严禁对同一大类既买又卖）。

## 4. 建议幂等指纹 (`digest`)
- 使用 Web Crypto API (`crypto.subtle.digest('SHA-256', ...)`) 或确定性纯 JS SHA-256，对规范化 JSON `{ monthKey, policyVersionId, newContributionFen, fxAsof, sortedBucketValues }` 计算指纹。
- 相同 `digest` 重复生成时直接复用本地已有建议记录，不重复插入。

## 5. 数据过期保护 (`dataAsof`)
- **汇率过期**：`now - fxUpdatedAt > 48 小时` → 标记 `fxStale = true`，前端标黄提示使用缓存汇率。
- **QDII 行情过期**：`now - qdiiUpdatedAt > 72 小时` → 标记 `qdiiStale = true`，不展示自动溢价警报，提示刷新或手动录入。

## 6. 历史收益复盘、压力测试与年终奖分批
- **收益复盘（Modified Dietz 简化版）**：
  - `cumCostFen_t = cumCostFen_(t-1) + newContributionFen_t`
  - `monthlyProfitFen_t = totalValueFen_t - totalValueFen_(t-1) - newContributionFen_t`
  - `denomFen = totalValueFen_(t-1) + Math.round(newContributionFen_t / 2)`
  - `monthlyReturnBp_t = denomFen > 0 ? Math.round(monthlyProfitFen_t * 10000 / denomFen) : 0`
- **大跌压力测试**：
  - `impactFen_i = Math.round(currentFen_i * shockBp_i / 10000)`
  - `totalDrawdownBp = totalValueFen > 0 ? Math.round(sum(impactFen_i) * 10000 / totalValueFen) : 0`
- **年终奖分批建仓**：
  - `perMonthFen = Math.floor(lumpSumFen / months)`，尾差合并入第 1 个月，总和严格等于 `lumpSumFen`。

## 7. 边界情况规范表（单元测试必覆盖）
| 边界场景 | 预期确定性行为 |
| :--- | :--- |
| 政策权重之和 != 10000 bp | 拒绝保存政策，抛出明确校验错误 |
| 首次空仓（所有资产为 0） | 按目标权重分配新钱（若 STRICT 且货基未满则全补货基） |
| 本月新增投入 <= 0 | 返回 `NO_CONTRIBUTION`，所有加仓额为 0，仍正常计算偏离度 |
| 货基差 500 元封顶，本月投 5000 元 | 货基仅分配 500 元，剩余 4500 元按规则分配给非现金大类 |
| 单类暴涨偏离超 1000 bp | 标记 `REBALANCE_REQUIRED`，绝不向该超配类分配新钱 |
| 某项分配额低于 minTradeFen (100元) | 归并到缺口最大项，总和仍严格等于 `newContributionFen` |
| 相同参数重复生成本月建议 | 命中相同 `digest`，幂等返回原记录，不新增行 |
| 汇率或 QDII 数据过期 | 标记 `isStale: true`，前端降级提示，不崩溃 |
