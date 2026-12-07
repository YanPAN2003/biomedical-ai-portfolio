# 可审计科研质控 Agent

用新生成的显微合成视野演示三项只读 MCP 检查。Agent 通过工具读取证据，并将真实证据 ID 写入报告。固定规则共用同一 SDK、传输和检查函数。使用 [预设协议](PROTOCOL.md) 的留出方案，定位报告不完整、引用缺失、工具超时和证据冲突。

## 复跑

使用 Python 3.12 和本地 [Ollama](https://ollama.com/)。本案例使用 [Qwen3.5 2B](https://huggingface.co/Qwen/Qwen3.5-2B) 的 Apache-2.0 开放模型。量化以 `ollama pull` 取得，评测结果记录运行时的完整模型摘要。在本目录执行：

```sh
ollama pull qwen3.5:2b-q4_K_M
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Bash: source .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest -v
python fixtures.py --out rerun/fixtures
python evaluate.py --smoke --out rerun/smoke
python evaluate.py --out rerun/holdout
python build_page.py --results rerun/holdout --out ../../docs/works/qc-agent
```

留出评测生成 32 条实测记录，即 8 条固定规则和 24 条 Agent 运行。在 `trace.jsonl` 可核对输入用例 ID、工具实测输出、证据引用和最终状态，在 `results.json` 可核对模型摘要、耗时、token 和命中率。测试会逐例核对 11 个独立生成的清单，并要求超时后保留首次错误与恢复证据。机器速度和模型快照会影响复跑结果。

```sh
python -m uvicorn api:app --host 127.0.0.1 --port 8002
```

打开 API 文档 `/docs`，用 `POST /audit` 提交 `{"case_id":"holdout-08","engine":"rules"}`。将引擎切成 `agent` 可触发真实模型和 MCP 所产生的报告。网页只回放既有记录。模型只收到合成工具证据。项目没有外部写入或运行任意命令的模型工具。

## 冻结实测

[报告与真实轨迹回放](https://yanpan2003.github.io/biomedical-ai-portfolio/works/qc-agent/) 中的模型运行完成全部工具 24/24 次，报出 30/48 项异常，报告与真值完全匹配 14/24 次。固定规则的八次运行报出 16/16 项异常。两流程的有效引用分别为 30/30 和 16/16。模型在 3/8 个案例上实现三种子的结果一致。运行时间中位数约 3.99 秒和 0.66 秒。工具执行成功仍可能发生归纳遗漏，因此报告保留未引用的工具观察和复核状态。
