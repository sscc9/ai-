# 🐺 AI 狼人杀 — 大模型真实智商竞技场

**让 AI 打一局狼人杀，比任何排行榜都更能看出它有多聪明。**

这不只是一个游戏，这是一个**大模型真实能力评估平台**。通过一局完整的狼人杀对局，你可以直观地看到不同 AI 模型的逻辑推理、信息博弈、伪装欺骗、说服煽动和漏洞识别能力——这些能力在传统基准测试（MMLU、GPQA 等）中很难被真实衡量。

## 🎯 为什么狼人杀能测出 AI 的真实智商？

传统排行榜可以通过刷题库和微调获得高分，那只是“应试教育”。
狼人杀是一个**多角色、非完全信息、多轮动态博弈**的社交推理游戏，它能实时检验以下核心能力：

| 评估维度 | 传统排行榜 | 狼人杀对局 |
| :--- | :---: | :---: |
| **心智理论** — 推测“别人知道什么” | ❌ | ✅ |
| **逻辑一致性** — 多轮对话中不自相矛盾 | ⚠️ 单轮 | ✅ 多轮 |
| **信息过滤** — 从嘈杂发言中提炼关键线索 | ❌ | ✅ |
| **伪装与说服** — 编造可信谎言，煽动他人跟票 | ❌ | ✅ |
| **漏洞识别** — 听出对手发言中的逻辑硬伤 | ⚠️ 静态 | ✅ 实时 |
| **时序推理** — 区分“第一晚没有信息”和“第二天有历史” | ❌ | ✅ |

**一个聪明的模型**：能在竞选中识破假预言家的双标攻击，能在狼夜精准分配刀口，能用严密逻辑说服全场跟票。

**一个不够聪明的模型**：会编造时间线上不存在的证据，会听不出对手发言中的规则级漏洞，会被气势强的假话蒙骗投票。

---

## ⚖️ 公平性与“少即是多”提示词设计

本项目的系统提示词（System Prompt）与角色设定严格遵循**少即是多（Less is More）**原则，确保对所有模型**绝对公平**：

- **去教条化、完全放权自主决策**：不硬编码“预言家必须第一天跳警徽流”“女巫首夜必须开解药”“猎人宁可压枪”等死板战术，仅清晰定义角色技能与阵营胜利目标，所有战术、悍跳、倒钩、站队与投票全部由模型自主判断。
- **不给笨模型打补丁**：不针对弱模型加教学式补丁——这类补丁往往会束缚强模型的思维上限。
- **精炼发言约束**：单次发言限制在 **200 字以内**，节奏紧凑、信息密度高，减少废话水字数。

> [!CAUTION]
> **不建议随意给系统提示词加“补丁式教学”。** 当前提示词已尽量剥离策略偏见，像一张无偏差的棋盘——下棋水平的高低，完全由模型自己的思考能力决定。如需体验个性化打法，可在网页「设置 → 自定义角色提示词」中按身份覆写。

---

## ✨ 核心功能

- **多模型同台竞技**：支持 Google Gemini、DeepSeek 及任意 OpenAI 兼容接口同局对战，每个座位可独立配置模型、音色与分身。
- **高缓存命中率 Prompt 架构**：采用严格的前缀缓存友好分层（100% 静态系统提示词 + 公共共享板子与发言记录前置 + 个人底牌与私有记忆后置），显著提升 **DeepSeek Context Caching** 与 **Gemini Implicit Caching** 自动缓存命中率，并在浏览器控制台输出实时命中统计日志。
- **完整狼人杀板子与流程**：支持 **9 人标准局（预女猎）** 与 **12 人进阶局（预女猎守）**，覆盖守卫 → 狼人 → 预言家 → 女巫 → 天亮 → 警长竞选（可选）→ 发言 → 投票 → 遗言完整流转。
- **iOS 26 风格 Liquid Glass 液态玻璃界面**：
  - 全站交互控件（首页、游戏房间、人类发言面板、历史对局、设置页、录屏悬浮钮）接入基于 **WebGL2** 的 [Liquid Glass UI](https://liquidglass.onemorethink.dev)，支持真实背景折射、滑动放大镜选项卡（`GlassTabs`）、物理透镜开关（`Switch`）与放大镜滑块（`RangeSlider`）。
  - 独创单实例共享 WebGL2 渲染的 **iOS 26 锁屏风格液态玻璃玩家序号**（2D 欧氏距离场圆角字形 + Glisse 四分之一圆弧折射 + 9 点柔焦微模糊 + 对角消隐细高光 + `fwidth` 3× Retina 抗锯齿）。
- **人机混战与沉浸视听**：
  - 支持人类玩家随机入座，提供双行展开式发言/目标操作面板与浏览器语音转文字输入。
  - 支持免费 **Edge-TTS** 语音朗读（部署到 Vercel 时直接走云函数，无需本地后端）、可调倍速、悬疑 BGM（发言自动压低音量）与动态昼夜天气特效（晴空 / 星空 / 多云 / 下雨 / 雷雨）。
- **多视角剧场回放与录屏**：支持历史对局归档、一键预生成整局音频、**好人 / 狼人 / 上帝**三视角切换回放，以及桌面端 **9:16 竖屏预览 + 4K 录屏**。

---

## 🛠️ 技术栈

- **前端框架**：React 19 + TypeScript 5.8 + Vite 6
- **样式与渲染**：Tailwind CSS v4（`@tailwindcss/vite`）+ Liquid Glass UI（`@ui-sdk/core`、`@ui-sdk/react`、WebGL2）+ 自研 WebGL2 SDF 液态玻璃字形引擎
- **状态与持久化**：Jotai + `idb-keyval`（IndexedDB 本地历史存档与音频缓存）
- **大模型接入**：`@google/genai` SDK + OpenAI 兼容协议 + 服务端转发代理（`api/proxy.js`，解决 CORS 跨域）
- **语音合成**：Edge-TTS（线上 Vercel Python Serverless Functions `api/` + 本地 FastAPI `server/`）

---

## 🚀 快速开始

### 1. 前端安装与启动（无需后端即可直接游玩文字局）

1. 确保系统已安装 **Node.js 18+**（推荐 20+）。
2. 在项目根目录安装依赖并启动：
   ```bash
   npm install
   npm run dev
   ```
3. 浏览器打开 `http://localhost:3000`，在首页点击 **设置**，进入「AI 模型库」配置你自己的 Google Gemini、DeepSeek 或其他 OpenAI 兼容 API Key 即可开局。

### 2. 本地后端 TTS 服务（可选，如需本地开启语音播报）

线上部署到 Vercel 时会直接使用 `api/edge-tts-generate.py` 与 `api/edge-tts-voices.py` 云函数；如需在本地开发环境启用免费 Edge-TTS 语音：

1. 确保系统已安装 **Python 3.10+**。
2. 进入 `server` 目录创建虚拟环境并安装依赖：
   ```bash
   cd server
   python -m venv venv
   # Windows:
   venv\Scripts\activate
   # macOS / Linux:
   source venv/bin/activate

   pip install -r requirements.txt
   python main.py
   ```
3. 后端将在 `http://localhost:8000` 启动（Vite 已配置 `/api/edge-tts-*` 自动代理）。
   - **Windows 快捷方式**：可直接双击根目录 `start_app.bat` 一键同时启动本地后端与前端，或运行 `start_tts_backend.bat` 单独启动语音后端。

### 3. 生产构建

```bash
npm run build
```

---

## 🔒 部署与安全设计

> [!NOTE]
> **零 Key 泄露风险**：
> 项目不会在构建产物中硬编码任何 API Key。所有大模型 API Key 均由用户在网页「设置」中自行配置，仅保存在当前浏览器的本地存储中。可直接一键部署到 **Vercel**，配合内置 `api/` Serverless 函数开箱即用。

---

## 🏗️ 架构与核心模块

- **`atoms.ts` / `store.ts`**：Jotai 全局状态原子、派生状态与事务动作（对局初始化、阶段流转、历史归档与回放还原）。
- **`hooks/useGameEngine.ts`**：游戏主引擎，驱动昼夜阶段流转、AI 行动调度、JSON 解析容错与重试机制。
- **`hooks/useTheaterEngine.ts`**：剧场回放引擎，基于结构化时间线还原音画同步回放。
- **`services/skills/werewolf/WerewolfSkill.ts`**：狼人杀提示词组装引擎，按“静态规则 → 公共历史 → 局势进度 → 私有底牌与记忆 → 当前任务”顺序拼装，最大化提升前缀缓存命中率。
- **`services/llm.ts`**：统一大模型调用网关，兼容 Gemini SDK 与 OpenAI/DeepSeek 协议，支持代理转发与控制台缓存命中率统计。
- **`components/LiquidGlassDigit.tsx`**：单实例共享 WebGL2 渲染器，基于 2D 欧氏距离场（EDT SDF）实现 iOS 26 锁屏风格的圆角折射液态玻璃玩家序号。
- **`components/liquid-glass/`**：Liquid Glass UI (v3.1) WebGL2 组件库源码。
- **`components/HomeView.tsx` / `GameRoomView.tsx` / `PlayerCard.tsx` / `HumanInputPanel.tsx` / `HistoryView.tsx` / `SettingsView.tsx`**：全站核心视图与交互组件。
