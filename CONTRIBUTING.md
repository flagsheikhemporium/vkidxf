# 贡献与量化实验室 PR 准入规范（CONTRIBUTING）

欢迎向 `quant-bias-engine` 提交策略研究、量化实验室脚本、Web 驾驶舱或 Android 客户端 PR。为确保所有策略改动可复现、可审计且无过拟合幻觉，所有贡献须遵守以下规范。

---

## 1. 量化策略与实验室 PR 硬性要求（Mandatory）

### 1.1 严禁只报总收益率，必须提交「按月分段收益拆解」
单看 90 天或 180 天的累计总收益率极易被某一个极端单边月（如单月 +90%）掩盖其他月份持续阴跌的风险。因此，**任何涉及策略逻辑、仓位、风控或 `research_lab/` 实验的 PR，必须附带按月分段拆解报告**，至少包含：
- **每个自然月**：期初/期末净值、当月净盈亏（USDT）、当月复利收益率（%）、交易笔数、胜率、盈亏比、月内最大回撤（%）、当月利润占总盈利比例（%）、主力贡献品种；
- **按品种收益归因**：各标的笔数、胜率、净盈亏与占比；
- **集中度与稳健性审计**：
  - 盈利月份占比（如 `4/7`）；
  - 最强单月利润占比（识别是否过度依赖单一月份）；
  - **剔除最强单月后的剩余净利与收益率**。

仓库已提供零依赖标准库分析脚本，回测完成后直接运行并将输出粘贴到 PR 描述中即可：

```bash
# 默认自动分析最新一次回测结果
python scripts/monthly_breakdown.py --markdown

# 指定回测压缩包与策略名
python scripts/monthly_breakdown.py --zip user_data/backtest_results/<file>.zip --strategy <StrategyName> --markdown
```

使用 `research_lab/lab.py` 生成报告时，`research_lab/report.py` 也会自动在 `report.html` 中展开每个策略的按月分段收益拆解表。

### 1.2 双轨归因登记（`RESEARCH_LOG.md`）
所有合并进仓库的策略或量化实验室研究，必须在 `RESEARCH_LOG.md` 的对应轨道登记归因条目，保持研究总账本完整透明：
- **Track A（主线生产策略演进）**：直接改动并晋级至实盘主线（`HumanBiasExecutionStrategy.py`）的版本迭代；
- **Track B（短线策略与社区量化实验室专项归因）**：短线 SCALP 专项优化、新因子/止盈止损消融、或 `research_lab/` 独立实验（通过样本外与按月拆解审计后可晋级至 Track A）。

### 1.3 公平对照与防泄漏原则
- 必须与当前主线冠军版本在**同一数据集、同一时间区间、同一手续费与杠杆配置**下同台对比；
- 涉及机器学习/统计模型的改动，必须使用严格时间切分（Purged Walk-Forward OOS），禁止使用未来函数或全局标准化泄漏；
- 禁止用实盘账户或 `.env` 密钥直接跑实验（`research_lab/` 仅使用公开行情与独立目录）。

---

## 2. 开源许可证红线（强制执行）

- **严禁引入 GPL / AGPL / SSPL 等强传染性协议的第三方依赖**（涵盖 Python、Node/React、Android/Gradle 及任何子模块）；
- 仅允许引入 **MIT / Apache-2.0 / BSD-2-Clause / BSD-3-Clause / ISC / Zlib / MPL-2.0** 或语言标准库。

---

## 3. 安全与隐私红线

提交前请确认 `git status` 不包含以下任何敏感或本地运行文件：
- `.env`、API Key、Secret、邮箱/微信授权码；
- `user_data/tradesv3*.sqlite`、`user_data/alerts.json`、`user_data/equity_ath.json`；
- 大体积历史行情文件（`user_data/data/`）及训练好的模型二进制（`*.joblib`）。


---

## 4. AI 辅助编程透明披露规范（AI Disclosure）

本项目欢迎使用 AI 编程助手（如 Claude Code、Cursor、Antigravity 等）提升工程与研究效率，但遵守以下原则：
- **责任归属**：无论代码是否由 AI 辅助生成，**提交 PR 的人类贡献者对代码的正确性、回测真实性与许可证合规负全部责任**。
- **透明披露**：鼓励在 PR 描述中说明 AI 辅助情况；是否保留 `Co-Authored-By` 或改用 `Assisted-by:` 由贡献者自愿选择，但所有提交均须通过离线测试与按月分段拆解审计。

---

## 5. 开源工程与学术发表边界规范（Academic & Open-Source Policy）

本项目同时服务于**开源量化工程实战**与**金融工程学术研究**，为保障学术发表规范与社区贡献者权益，遵循以下边界：
1. **双轨隔离（公开工程 vs 私有学术原稿）**：
   - 本公开仓库承载**通用交易执行框架、Web/Android 驾驶舱、可复现回测工具与社区实验**；
   - 尚未发表的学术论文核心理论推导、中国合规期货大样本实证图表与手稿应保留在独立私有仓库，待挂出预印本（SSRN/arXiv）或期刊录用后再以 `paper-replication` 形式公开复现代码。
2. **双盲审稿合规（Double-Blind Review）**：
   - 论文匿名审稿阶段禁止在正文中暴露带个人真实身份的 GitHub 仓库链接，应使用匿名代码托管或匿名补充材料；录用后再补入正式开源链接。
3. **社区贡献归属与学术诚信**：
   - 论文核心方法论与实证结果须基于作者本人独立完成的代码；若研究过程使用了本仓库或社区 PR 贡献的工程框架与测试工具，须在论文正文或致谢（Acknowledgment）中规范引用，严禁将社区贡献者的原创算法冒充为个人学术创新点。


---

[📡 free trading signals — daily picks](https://194-242-56-10.sslip.io/m/gh)
