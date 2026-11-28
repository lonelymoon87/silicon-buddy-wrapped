# 硅基搭子总结（DSH 插件）

将 **Silicon Buddy Wrapped（硅基搭子总结）** 原生集成到 DeepSeek Harness（官方 `dsh web`、DSH Desktop 及社区 DSH Studio）：

- **自动注册 Skill**：安装后立即在 DSH 全局技能库中提供 `silicon-buddy-wrapped`，无需手动克隆仓库。
- **侧边栏一键直达**：左侧导航增加 **「硅基搭子总结」** 全局面板，一键查看年度/阶段搭子总结与内置 Agent 体检（Beta）速检。
- **零出网、显式确认与沙箱隔离**：
  - 安装和打开页面时绝不自动读取日志，仅显示轻量探测（`--dry-run`），需用户显式点击「扫描本机」；
  - 扫描在独立子进程内以只读白名单执行，不阻塞 DSH 主循环，Host 端绝不调用 LLM；
  - 报告视图在无同源权限的隔离沙箱 iframe（`sandbox="allow-scripts allow-downloads"` + 严格 CSP）中渲染，无法触碰 DSH 会话凭据。
- **Agent-Native 执笔闭环**：点「让 DSH 搭子执笔」会自动新开会话并预填指令，由你正在用的 DSH Agent 读取脱敏 `summary.json` 写出专属 `narrative.json`。
