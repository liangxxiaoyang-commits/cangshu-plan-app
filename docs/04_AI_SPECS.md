# 04_AI_SPECS.md - 可切换 Base URL 的 AI 能力规范

## 1. OpenAI 兼容通用客户端 (`src/lib/ai/client.ts`)
- 底层统一调用 `${aiBaseUrl}/chat/completions`（通过 `CapacitorHttp` 发起，彻底解决安卓端跨域问题）。
- **内置一键预设（设置页下拉选择，用户仍可自由编辑）**：
  1. **硅基流动 SiliconFlow（国内免梯子推荐）**：`https://api.siliconflow.cn/v1`
     - 推荐识图模型：`Qwen/Qwen2.5-VL-72B-Instruct`
     - 推荐顾问模型：`deepseek-ai/DeepSeek-V3`
  2. **阿里云百炼 DashScope（国内免梯子）**：`https://dashscope.aliyuncs.com/compatible-mode/v1`
     - 推荐识图模型：`qwen-vl-max`
     - 推荐顾问模型：`qwen-plus` 或 `deepseek-v3`
  3. **DeepSeek 官方（国内免梯子，仅文本顾问）**：`https://api.deepseek.com/v1`
  4. **OpenRouter（海外全模型，需梯子）**：`https://openrouter.ai/api/v1`
     - 推荐识图模型：`google/gemini-2.5-flash`
     - 推荐顾问模型：`anthropic/claude-3.7-sonnet` 或 `google/gemini-2.5-pro`
  5. **自定义中转站**：用户自填任意 OpenAI 兼容地址。
- **鲁棒 JSON 解析**：由于不同中转站对 `response_format: { type: "json_object" }` 支持程度略有差异，客户端必须同时在 Prompt 中强约束纯 JSON 输出，并在解析层自动剥离可能的 Markdown 代码块（````json ... ````），最后经 `Zod.safeParse()` 校验，失败时给出友好报错与重试按钮。

## 2. 场景 A：持仓截图多模态识别 (`src/lib/ai/parse-screenshot.ts`)
- **输入**：1~3 张压缩后的持仓截图（Canvas 前端压缩至宽 <= 1280px，JPEG 质量 0.8，转 Base64 Data URL），使用 `aiVisionModel` 调用。
- **System Prompt 核心指令**：
  > 你是「仓鼠计划」的个人理财持仓识别助手。请从用户上传的中国主流理财 App（支付宝、天天基金、微信零钱通、招商银行、雪球/券商）截图中提取所有可见持仓。
  > 规则：
  > 1. 只提取「持有金额/总市值」，严格忽略「昨日收益」和「累计收益」。
  > 2. 自动归类到 `cash`（余额宝/零钱通/货币基金/活期）、`fixed_income`（纯债/短债/利率债/国债/同业存单）、`global_equity`（纳斯达克/标普500/红利/宽基ETF/股票基金）、`gold`（黄金ETF/积存金/博时黄金等）。
  > 3. 自动判断币种（`CNY` / `USD` / `HKD`），金额以元为单位输出纯数字（App 内部会自动转为整数分）。
  > 4. 数字模糊或存疑时将 `confidence` 设为 `"low"` 并在 `note` 提醒人工核对，严禁编造数字。
  > 5. 只输出合法 JSON，不要输出任何额外解释文本。
- **交互红线**：识别结果**绝不直接写入快照表**，必须先渲染在可编辑核对列表中，高亮 `confidence !== "high"` 的条目，经用户核对点击「确认导入」后才填入表单。

## 3. 场景 B：AI 资产配置诊断顾问 (`src/lib/ai/advise.ts`)
- **定位**：有边界的复盘教练与风控雷达，**不是自动投顾**，严禁直接修改政策或持仓。使用 `aiAdvisorModel` 调用。
- **输入上下文**：全部由 `src/lib/finance/` 纯函数预先算好并序列化为 JSON（当前持仓、偏离度 bp、本月建议加仓清单、应急金水位、近期收益率、QDII 溢价与过期状态、用户未来 3~5 年大额支出备注）。
- **System Prompt 铁律**：
  > 1. 严禁重新计算任何金额或百分比，必须严格引用输入 JSON 中的数字。
  > 2. 默认立场为「遵守既定政策、减少折腾、默认不操作」；若提出战术微调建议，单次幅度不得超过 ±500 bp。
  > 3. 每条核心建议必须同时给出 **依据 (`rationale`)**、**反方观点 (`counterArgument`)** 以及 **失效条件 (`invalidationCondition`)**。
  > 4. 严禁推荐具体个股代码或承诺收益；只输出符合 Schema 的合法 JSON。
- **Zod 输出 Schema**：
```ts
export const PortfolioAdviceSchema = z.object({
  healthScore: z.number().min(0).max(100),
  headline: z.string().describe("一句话本月核心结论，不超过25字"),
  defaultStance: z.string().describe("为什么本月默认按原定政策执行/不折腾"),
  actionChecklist: z.array(z.object({
    priority: z.enum(["high", "medium", "low"]),
    title: z.string(),
    rationale: z.string().describe("建议依据"),
    counterArgument: z.string().describe("反方观点：这条建议可能的风险或误判点"),
    invalidationCondition: z.string().describe("失效条件：出现什么情况时应放弃此建议"),
  })).max(4),
  riskAlerts: z.array(z.string()).describe("QDII高溢价、严重偏离、数据过期或大额支出流动性风险"),
  mindsetNote: z.string().describe("结合当前盈亏给出的简短长期定投心态建议"),
  disclaimer: z.string().default("本报告基于本地记录数据生成，仅作配置纪律复盘参考，不构成投资建议。"),
});
```
