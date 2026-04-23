# CLI / API 设计补充

## 设计前提

浏览器扩展现在已经收口成一个**手动续写助手**：

- 用户自己选择模板或输入提示
- 用户自己点击 `立即续写`
- 插件只负责把这条提示安全发送到当前聊天页面

CLI / API 不需要照搬这个交互形态，但应该延续同一个产品内核：**续写提示是显式的、可配置的、可重复执行的。**

## 目标

CLI / API 第一阶段建议解决的是“程序化续写”：

1. 提供一个可安装的 Python 包
2. 提供一个简单可调用的 CLI 命令
3. 支持把同一条续写提示重复执行多轮
4. 输出合并后的完整文本，同时保留轮次元数据
5. 优先支持 OpenAI-compatible 接口

## 定位建议

建议把 CLI / API 定位为：

- 续写执行器
- 多轮追问运行器
- 长输出拼接工具

不建议把它定义成：

- 截断检测器
- 自动判断回答是否完整的工具

因为程序端最稳定、最可控的能力，不是“猜模型该不该继续”，而是“按你给定的续写策略继续执行几轮”。

## 与浏览器扩展的关系

三条线可以这样分工：

- 浏览器扩展：面向网页聊天用户，强调手动、安全、不覆盖输入框
- CLI：面向命令行用户，强调一次执行、多轮续写、可脚本化
- API：面向 Python 集成，强调结构化返回和可编排

共享的应该是“续写模板 / 续写提示 / 结果组织方式”，而不是 DOM 适配逻辑。

## MVP 范围

### Python 包

- 分发名：`force-continue`
- 导入名：`force_continue`

### CLI

第一阶段建议只做一个主命令：

```bash
force-continue run --model MODEL --prompt "..."
```

推荐参数：

- `--prompt`：首轮提示
- `--prompt-file`：从文件读取首轮提示
- `--model`：模型名称
- `--base-url`：OpenAI-compatible 接口地址
- `--api-key`：API Key
- `--max-rounds`：最多续写轮数
- `--continue-prompt`：每轮继续时追加的提示
- `--output`：`text` 或 `json`
- `--out-file`：可选，输出到文件

推荐默认行为：

1. 先发送首轮 prompt
2. 收到回答后，判断是否还允许继续
3. 如果允许，则追加一条续写提示
4. 重复到达到上限或命中停止条件
5. 输出拼接后的最终结果

### API

建议先暴露一个高层函数：

```python
from force_continue import run_with_continue

result = run_with_continue(
    model="gpt-4.1",
    messages=[{"role": "user", "content": "请先给我一个方案，再继续展开"}],
    base_url="https://api.example.com/v1",
    api_key="sk-...",
    max_rounds=3,
    continue_prompt="继续，紧接上文展开，不要重复前文。",
)

print(result.final_text)
```

## 核心抽象

### ContinueConfig

负责描述一次运行的策略：

- `max_rounds`
- `continue_prompt`
- `stop_mode`
- `merge_separator`
- `output_mode`

### ContinueResult

负责返回聚合后的结果：

- `final_text`
- `rounds`
- `stop_reason`
- `total_prompt_tokens`
- `total_completion_tokens`

### RoundResult

描述每一轮请求：

- `index`
- `request_messages`
- `response_text`
- `finish_reason`
- `usage`
- `continued`

### ProviderAdapter

用于统一不同提供方的调用方式。MVP 先实现：

- `OpenAICompatibleAdapter`

后续再考虑：

- OpenAI 原生
- Anthropic
- Gemini
- 其他兼容供应商

## 停止策略

程序端不需要模仿浏览器扩展的“手动点击”，但可以保留清晰的停止模式：

### 1. fixed_rounds

含义：

- 无论模型为什么停下，都继续到指定轮数上限

适用场景：

- 用户明确想拿更长的答案
- 长代码、长方案、长清单输出

建议作为 MVP 默认策略。

### 2. length_only

含义：

- 仅当 provider 返回的 `finish_reason` 类似 `length` 时继续

适用场景：

- 用户只想补足被长度限制打断的回答

### 3. hybrid

含义：

- 同时参考 `finish_reason` 和简单文本规则

适用场景：

- 想在“尽量多拿内容”和“减少无效续写”之间折中

## 默认续写提示

建议内置一套和浏览器扩展一致的模板思想：

- `continue`：继续，紧接上文展开，不要重复前文。
- `deeper`：我想知道更多，请在上文基础上继续展开，并讲得更深入一些。
- `simpler`：请继续展开，并讲得更通俗易懂一些，尽量少用术语。
- `examples`：请继续，并补充更多具体例子、类比或使用场景。

CLI 和 API 可以允许用户直接覆盖，也可以支持通过模板名引用。

## 推荐目录结构

```text
force-continue/
├── src/
│   └── force_continue/
│       ├── __init__.py
│       ├── api.py
│       ├── cli.py
│       ├── config.py
│       ├── models.py
│       ├── runner.py
│       ├── templates.py
│       └── providers/
│           ├── __init__.py
│           ├── base.py
│           └── openai_compatible.py
├── tests/
│   ├── test_runner.py
│   ├── test_templates.py
│   └── test_openai_compatible.py
├── pyproject.toml
└── README.md
```

## 输出设计

### text

默认模式，直接输出拼接后的完整文本。

### json

结构化输出，适合脚本集成，至少包括：

- `final_text`
- `rounds`
- `stop_reason`
- `usage`

## 配置方式

建议同时支持：

- 命令行参数
- 环境变量

例如：

- `FORCE_CONTINUE_API_KEY`
- `FORCE_CONTINUE_BASE_URL`
- `FORCE_CONTINUE_MODEL`

## 执行流程

```text
读取参数
→ 创建 provider adapter
→ 发送首轮请求
→ 保存结果
→ 根据 stop_mode 判断是否继续
→ 如继续则追加 continue_prompt
→ 发送下一轮请求
→ 汇总所有轮次
→ 输出 final_text 和结构化元数据
```

## 里程碑建议

### M1：最小包骨架

- 建立 `pyproject.toml`
- 建立 `src/force_continue`
- 跑通 `force-continue run`
- 支持 OpenAI-compatible

### M2：结构化 API

- 提供 `run_with_continue(...)`
- 返回 `ContinueResult`
- 支持 `json` 输出

### M3：模板能力

- 增加内置模板
- 支持模板名引用
- 支持自定义继续提示

### M4：停止策略增强

- 增加 `length_only`
- 增加 `hybrid`
- 优化拼接与去重

## 实施顺序

建议这样落地：

1. 先搭 `pyproject.toml` 和包骨架
2. 只做 `OpenAICompatibleAdapter`
3. 跑通 `force-continue run`
4. 再补高层 API
5. 最后扩展模板和停止策略
