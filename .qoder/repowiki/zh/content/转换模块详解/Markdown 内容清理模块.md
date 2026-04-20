# Markdown 内容清理模块

<cite>
**本文档引用的文件**
- [src/tasks/mdCleanup/index.ts](file://src/tasks/mdCleanup/index.ts)
- [src/tasks/mdCleanup/constants.ts](file://src/tasks/mdCleanup/constants.ts)
- [src/tasks/mdCleanup/helpers.ts](file://src/tasks/mdCleanup/helpers.ts)
- [src/tasks/mdCleanup/stateMachine.ts](file://src/tasks/mdCleanup/stateMachine.ts)
- [src/tasks/mdCleanup/task.ts](file://src/tasks/mdCleanup/task.ts)
- [src/tasks/mdCleanup/types.ts](file://src/tasks/mdCleanup/types.ts)
- [src/context.ts](file://src/context.ts)
- [src/main.ts](file://src/main.ts)
- [src/runner.ts](file://src/runner.ts)
- [src/logger.ts](file://src/logger.ts)
</cite>

## 更新摘要
**变更内容**
- 完成 Markdown 清理模块从单文件架构到模块化架构的重构
- **状态机重构：移除 IN_DATA_CUSTOM_STYLE 和 IN_CUSTOM_STYLE 状态处理器，采用全局正则替换处理跨行 div 标签块**
- 引入九种状态的有限状态机处理 HTML 块类型
- 新增多行图片处理机制，支持跨行闭合的图片标签
- 实现完整的错误处理和警告系统
- 添加日志记录功能，提供详细的执行过程跟踪
- 优化正则表达式性能，确保高效的文本处理

## 目录
1. [简介](#简介)
2. [项目结构](#项目结构)
3. [核心组件](#核心组件)
4. [架构总览](#架构总览)
5. [详细组件分析](#详细组件分析)
6. [依赖关系分析](#依赖关系分析)
7. [性能考虑](#性能考虑)
8. [故障排查指南](#故障排查指南)
9. [结论](#结论)
10. [附录](#附录)

## 简介
本模块是 doc2xml-cli 工作流中的关键后处理任务，负责清理由 pandoc 从 Word 文档转换而来的 Markdown 中的 HTML 遗留标记，将其规范化为标准 Markdown。其核心目标包括：
- 移除正文段落包装器标签，保留内部文本
- 将中文标题样式转换为 ATX 标题
- 将 figure 块转换为标准 Markdown 图片语法
- 对独立的内联图片标签进行识别与替换
- 保持表格块原样透传
- 处理多行图片标签的跨行闭合与尾随文本
- **处理跨行 div 自定义样式标签块，提升处理可靠性和覆盖率**

该模块采用"状态机 + 正则扫描"的轻量实现，确保在单次线性扫描中完成所有清理规则，同时具备幂等性与顺序不变性。模块实现了完整的错误处理机制，提供详细的日志记录和警告输出。

## 项目结构
该模块重构为模块化架构，包含状态机、常量、助手函数等多个专门文件，位于 src/tasks/mdCleanup/ 目录下。

```mermaid
graph TB
subgraph "CLI 主程序"
MAIN["src/main.ts<br/>注册任务序列"]
RUNNER["src/runner.ts<br/>Listr2 Runner"]
LOGGER["src/logger.ts<br/>日志系统"]
END
subgraph "转换阶段"
DOCX["src/tasks/docxConvert.ts<br/>DOCX → Markdown(gfm)"]
MEDIA["src/tasks/mediaConvert.ts<br/>EMF/WMF → JPG + 路径修正"]
END
subgraph "清理阶段"
INDEX["src/tasks/mdCleanup/index.ts<br/>模块入口"]
CONST["src/tasks/mdCleanup/constants.ts<br/>常量定义"]
HELP["src/tasks/mdCleanup/helpers.ts<br/>助手函数"]
STATE["src/tasks/mdCleanup/stateMachine.ts<br/>状态机实现"]
TASK["src/tasks/mdCleanup/task.ts<br/>任务实现"]
TYPES["src/tasks/mdCleanup/types.ts<br/>类型定义"]
END
MAIN --> RUNNER
RUNNER --> LOGGER
RUNNER --> DOCX --> MEDIA --> INDEX --> STATE --> TASK
INDEX --> CONST
INDEX --> HELP
INDEX --> TYPES
```

**图表来源**
- [src/main.ts:8-31](file://src/main.ts#L8-L31)
- [src/runner.ts:4-9](file://src/runner.ts#L4-L9)
- [src/logger.ts:100](file://src/logger.ts#L100)
- [src/tasks/mdCleanup/index.ts:7-15](file://src/tasks/mdCleanup/index.ts#L7-L15)

## 核心组件
- 状态机状态枚举
  - 状态：NORMAL、IN_ZHENGWEN、IN_HEADING、IN_FIGURE、IN_TABLE、IN_COLGROUP、IN_IMG
  - **已移除状态：IN_DATA_CUSTOM_STYLE、IN_CUSTOM_STYLE**
  - 中文标题映射：将"一二三四五六"映射为"# 到 ######"
- 清理函数 cleanMarkdown
  - 单次线性扫描，逐行处理
  - 使用小缓冲区处理多行块
  - 提供 warn 回调用于记录警告
  - **新增全局正则替换处理跨行 div 标签块**
- 任务 mdCleanupTask
  - 读取上一阶段输出文件
  - 创建输出目录 out/mdCleanup/
  - 调用 cleanMarkdown 并写回标准 Markdown
  - 集成完整的日志记录和错误处理

**章节来源**
- [src/tasks/mdCleanup/types.ts:4-14](file://src/tasks/mdCleanup/types.ts#L4-L14)
- [src/tasks/mdCleanup/constants.ts:4-11](file://src/tasks/mdCleanup/constants.ts#L4-L11)
- [src/tasks/mdCleanup/stateMachine.ts:346-368](file://src/tasks/mdCleanup/stateMachine.ts#L346-L368)
- [src/tasks/mdCleanup/task.ts:11-71](file://src/tasks/mdCleanup/task.ts#L11-L71)

## 架构总览
mdCleanup 作为 Listr2 任务，串联在 docxConvert 与 mediaConvert 之后，负责最终输出干净的 Markdown 文件。其数据流如下：

```mermaid
sequenceDiagram
participant Main as "主程序(main.ts)"
participant Runner as "Runner(runner.ts)"
participant Logger as "Logger(logger.ts)"
participant Task as "mdCleanupTask"
participant FS as "文件系统"
Main->>Runner : 创建 Runner(AppContext)
Runner->>Logger : 初始化日志系统
Runner->>Task : 执行 mdCleanup 任务
Task->>FS : 读取源文件
Task->>Task : cleanMarkdown(source, warn)
Task->>Logger : 记录清理过程
Task->>FS : 写入 out/mdCleanup/*.md
Task-->>Runner : 更新 AppContext.lastContext
```

**图表来源**
- [src/main.ts:8-31](file://src/main.ts#L8-L31)
- [src/runner.ts:4-9](file://src/runner.ts#L4-L9)
- [src/logger.ts:100](file://src/logger.ts#L100)
- [src/tasks/mdCleanup/task.ts:13-71](file://src/tasks/mdCleanup/task.ts#L13-L71)

## 详细组件分析

### 状态机设计与实现
状态机用于识别与处理多行块，避免全量 HTML 解析带来的复杂度。核心状态与转换如下：

```mermaid
stateDiagram-v2
[*] --> NORMAL
NORMAL --> IN_ZHENGWEN : 匹配"正文段落"打开
NORMAL --> IN_HEADING : 匹配"N级标题"打开
NORMAL --> IN_FIGURE : 匹配<figure>打开
NORMAL --> IN_TABLE : 匹配<table>打开
NORMAL --> IN_IMG : 行内出现<img且未闭合
IN_ZHENGWEN --> NORMAL : 匹配"正文段落"关闭
IN_HEADING --> NORMAL : 匹配"N级标题"关闭
IN_FIGURE --> NORMAL : 匹配</figure>关闭
IN_TABLE --> NORMAL : 匹配</table>关闭
IN_TABLE --> IN_COLGROUP : 匹配<colgroup>打开
IN_COLGROUP --> IN_TABLE : 匹配</colgroup>关闭
IN_IMG --> NORMAL : 匹配<img/>或>闭合
IN_IMG --> IN_IMG : 多行图片继续
```

**更新** 状态机已重构，移除了 IN_DATA_CUSTOM_STYLE 和 IN_CUSTOM_STYLE 状态处理器，这些状态现在通过全局正则替换处理。

**图表来源**
- [src/tasks/mdCleanup/types.ts:4-14](file://src/tasks/mdCleanup/types.ts#L4-L14)
- [src/tasks/mdCleanup/stateMachine.ts:53-280](file://src/tasks/mdCleanup/stateMachine.ts#L53-L280)

**章节来源**
- [src/tasks/mdCleanup/types.ts:4-14](file://src/tasks/mdCleanup/types.ts#L4-L14)
- [src/tasks/mdCleanup/stateMachine.ts:53-280](file://src/tasks/mdCleanup/stateMachine.ts#L53-L280)

### HTML 标记清理算法
- 正文段落包装器移除
  - 打开与关闭标签分别在进入/退出 IN_ZHENGWEN 时丢弃
  - 保留内部文本与空白行
- 中文标题映射
  - 从列表项行提取中文序号，查表得到 ATX 前缀
  - 收集标题文本，去除空行后输出为 ATX 标题
- figure 块转 Markdown 图片
  - 收集内部行，抽取 src 与 caption 文本
  - 若无 src，发出警告并丢弃；否则输出标准 Markdown 图片
- 表格块透传
  - 将 table 及其子树原样输出
  - 特殊处理 colgroup 块，跳过 colgroup 子树
  - **行内 div 自定义样式标签处理**：在表格行内使用正则替换去除
- 内联图片替换
  - 单行内完整 <img .../> 或 <img ...> 替换为 ![alt](src)
  - 若无 src，保留原样并发出警告
- 多行图片处理
  - 记录起始行前缀与中间行，直到遇到闭合标签
  - 闭合后若存在尾随文本，先替换其中的完整内联图片，再决定是否继续留在 IN_IMG 状态
- **跨行 div 标签块处理**
  - **新增**：使用全局正则替换处理跨行、非行首的 div 自定义样式标签块
  - 匹配 <div data-custom-style="...">...</div> 和 <div custom-style="...">...</div> 整个块
  - 提取标签内部内容并去除标签本身

**章节来源**
- [src/tasks/mdCleanup/stateMachine.ts:115-139](file://src/tasks/mdCleanup/stateMachine.ts#L115-L139)
- [src/tasks/mdCleanup/stateMachine.ts:125-139](file://src/tasks/mdCleanup/stateMachine.ts#L125-L139)
- [src/tasks/mdCleanup/stateMachine.ts:144-167](file://src/tasks/mdCleanup/stateMachine.ts#L144-L167)
- [src/tasks/mdCleanup/stateMachine.ts:172-191](file://src/tasks/mdCleanup/stateMachine.ts#L172-L191)
- [src/tasks/mdCleanup/stateMachine.ts:226-280](file://src/tasks/mdCleanup/stateMachine.ts#L226-L280)
- [src/tasks/mdCleanup/stateMachine.ts:325-343](file://src/tasks/mdCleanup/stateMachine.ts#L325-L343)

### 中文标题映射机制
- 映射表定义
  - "一"到"六"分别映射为"#"到"######"
- 规则应用
  - 在进入 IN_HEADING 时，从匹配的样式字符串中提取首个汉字序号
  - 查表得到 ATX 前缀；未知样式发出警告并回退为直通输出
- 输出行为
  - 成功映射：输出形如"### 标题文本"的 ATX 标题
  - 未知样式：输出收集到的标题文本（不带 ATX 前缀）

**章节来源**
- [src/tasks/mdCleanup/constants.ts:4-11](file://src/tasks/mdCleanup/constants.ts#L4-L11)
- [src/tasks/mdCleanup/stateMachine.ts:60-72](file://src/tasks/mdCleanup/stateMachine.ts#L60-L72)
- [src/tasks/mdCleanup/stateMachine.ts:127-132](file://src/tasks/mdCleanup/stateMachine.ts#L127-L132)

### 图像标签优化策略
- 单行内联图片
  - 使用正则一次性替换完整 <img .../> 或 <img ...> 为 Markdown 语法
  - 从 src 属性提取 alt 文本（文件名去扩展名）
- 多行图片处理
  - 记录起始行前缀与中间行，直至闭合
  - 闭合后若存在尾随文本，先处理尾随文本中的内联图片，再决定状态转移
- 错误处理
  - 无 src 的图片：保留原样并发出警告
  - 未闭合的多行图片：保留原样并发出警告
- figure 块中的图片
  - 从内部行抽取 src 与 caption 文本，输出标准 Markdown 图片
- **跨行 div 标签块中的图片**
  - 通过全局正则替换处理，提取标签内部内容

**章节来源**
- [src/tasks/mdCleanup/helpers.ts:34-43](file://src/tasks/mdCleanup/helpers.ts#L34-L43)
- [src/tasks/mdCleanup/helpers.ts:57-81](file://src/tasks/mdCleanup/helpers.ts#L57-L81)
- [src/tasks/mdCleanup/stateMachine.ts:226-280](file://src/tasks/mdCleanup/stateMachine.ts#L226-L280)
- [src/tasks/mdCleanup/stateMachine.ts:144-167](file://src/tasks/mdCleanup/stateMachine.ts#L144-L167)

### 清理规则优先级与执行顺序
- 规则顺序
  1) 进入正文段落块：丢弃包装器，保留内部文本
  2) 进入标题块：提取中文序号映射为 ATX 前缀，收集标题文本
  3) 进入 figure 块：抽取 src 与 caption，输出 Markdown 图片
  4) 进入 table 块：原样透传
  5) 其余行：先剥离引用块前缀，再替换内联图片，最后检测未闭合的 <img>
  6) **全局处理**：处理跨行 div 自定义样式标签块
  7) **最终清理**：删除所有标签的 id、class、style、data-*、aria-* 属性
  8) **最后处理**：合并连续空行
- 优先级说明
  - 块级规则（正文、标题、figure、table）优先于行内替换
  - 行内替换按"完整内联图片 → 未闭合跨行图片"顺序处理
  - 未知标题样式与无 src 图片会发出警告但不中断流程
  - **全局正则替换在状态机处理之后执行，确保处理可靠性**

**章节来源**
- [src/tasks/mdCleanup/stateMachine.ts:53-110](file://src/tasks/mdCleanup/stateMachine.ts#L53-L110)
- [src/tasks/mdCleanup/stateMachine.ts:144-167](file://src/tasks/mdCleanup/stateMachine.ts#L144-L167)
- [src/tasks/mdCleanup/stateMachine.ts:172-191](file://src/tasks/mdCleanup/stateMachine.ts#L172-L191)
- [src/tasks/mdCleanup/stateMachine.ts:226-280](file://src/tasks/mdCleanup/stateMachine.ts#L226-L280)
- [src/tasks/mdCleanup/stateMachine.ts:325-351](file://src/tasks/mdCleanup/stateMachine.ts#L325-L351)

### 配置选项与可扩展点
- 中文标题映射表
  - 可通过修改映射表扩展更多中文序号到 ATX 级别的映射
- 正则模式
  - 可根据 pandoc 输出变化调整匹配模式（如包装器属性、标题样式）
  - **新增**：跨行 div 标签块的全局正则模式
- 警告回调
  - 通过 warn 回调统一记录清理过程中的异常与风险提示
- 输出路径
  - 任务自动写入 out/mdCleanup/ 目录，文件名与上一阶段一致
- **可扩展性增强**
  - 全局正则替换机制支持添加新的跨行标签处理规则
  - 状态机保持简洁，专注于块级结构处理

**章节来源**
- [src/tasks/mdCleanup/constants.ts:4-11](file://src/tasks/mdCleanup/constants.ts#L4-L11)
- [src/tasks/mdCleanup/helpers.ts:34-43](file://src/tasks/mdCleanup/helpers.ts#L34-L43)
- [src/tasks/mdCleanup/task.ts:44-48](file://src/tasks/mdCleanup/task.ts#L44-L48)

### 性能优化策略
- 正则表达式优化
  - 使用锚定与非贪婪匹配，减少回溯
  - 对重复使用的模式进行常量化，避免重复构造
  - **全局正则替换使用非贪婪匹配，避免过度匹配**
- 扫描策略
  - 单次线性扫描，按行处理，内存占用低
  - 小缓冲区处理多行块，避免一次性加载整文件
  - **状态机只处理块级结构，全局替换处理跨行标签**
- 批量处理
  - 逐行替换内联图片，减少多次遍历
  - **全局正则替换一次性处理所有跨行标签块**
- 幂等性
  - cleanMarkdown 为纯函数，重复应用不会改变结果，适合重试与调试

**章节来源**
- [src/tasks/mdCleanup/constants.ts:13-46](file://src/tasks/mdCleanup/constants.ts#L13-L46)
- [src/tasks/mdCleanup/stateMachine.ts:346-368](file://src/tasks/mdCleanup/stateMachine.ts#L346-L368)

### 日志记录与错误处理
- 日志系统集成
  - 使用 ProcessLogger 单例管理日志输出
  - 支持 DEBUG/INFO/WARN/ERROR 四种日志级别
  - 自动创建带时间戳的日志文件
- 错误处理机制
  - 文件读取失败时提供详细错误信息
  - 清理过程中发现的问题通过 warn 回调报告
  - 任务执行异常时记录完整错误堆栈
  - **新增**：跨行 div 标签块处理的错误处理

**章节来源**
- [src/tasks/mdCleanup/task.ts:22-35](file://src/tasks/mdCleanup/task.ts#L22-L35)
- [src/tasks/mdCleanup/task.ts:44-48](file://src/tasks/mdCleanup/task.ts#L44-L48)
- [src/logger.ts:70-96](file://src/logger.ts#L70-L96)

## 依赖关系分析
- 模块内聚
  - mdCleanup.ts 自包含：状态机、正则、辅助函数、任务实现
- 外部依赖
  - Listr2：任务编排与进度输出
  - Node fs/promises：文件读写
  - 日志系统：ProcessLogger 单例
- 上下文耦合
  - 依赖 AppContext.lastContext 提供上一阶段输出路径
  - 依赖 OutputContext 结构传递文件名、输出路径、媒体路径

```mermaid
graph LR
INDEX["src/tasks/mdCleanup/index.ts"]
CONST["src/tasks/mdCleanup/constants.ts"]
HELP["src/tasks/mdCleanup/helpers.ts"]
STATE["src/tasks/mdCleanup/stateMachine.ts"]
TASK["src/tasks/mdCleanup/task.ts"]
TYPES["src/tasks/mdCleanup/types.ts"]
CTX["src/context.ts"]
MAIN["src/main.ts"]
RUN["src/runner.ts"]
LOG["src/logger.ts"]
MAIN --> RUN
RUN --> LOG
RUN --> INDEX --> STATE --> TASK
INDEX --> CONST
INDEX --> HELP
INDEX --> TYPES
TASK --> CTX
TASK --> LOG
```

**图表来源**
- [src/tasks/mdCleanup/index.ts:7-15](file://src/tasks/mdCleanup/index.ts#L7-L15)
- [src/context.ts:10-21](file://src/context.ts#L10-L21)
- [src/main.ts:8](file://src/main.ts#L8)
- [src/runner.ts:4-9](file://src/runner.ts#L4-L9)
- [src/logger.ts:100](file://src/logger.ts#L100)

**章节来源**
- [src/tasks/mdCleanup/index.ts:7-15](file://src/tasks/mdCleanup/index.ts#L7-L15)
- [src/context.ts:10-21](file://src/context.ts#L10-L21)
- [src/main.ts:8](file://src/main.ts#L8)
- [src/runner.ts:4-9](file://src/runner.ts#L4-L9)
- [src/logger.ts:100](file://src/logger.ts#L100)

## 性能考虑
- 时间复杂度
  - 单次线性扫描 O(n)，每行最多一次正则匹配与替换
  - **全局正则替换 O(k)，k 为跨行标签块数量**
- 空间复杂度
  - 输出数组累积，最坏 O(n)；状态机缓冲区较小，近似 O(1)
  - **全局正则替换使用惰性匹配，避免大文本复制**
- I/O
  - 仅在任务入口与出口进行文件读写，避免频繁小块 I/O
- 可靠性
  - EOF 时对未闭合块进行兜底输出，避免数据丢失
  - **全局正则替换确保跨行标签块的完整性处理**

**章节来源**
- [src/tasks/mdCleanup/stateMachine.ts:346-368](file://src/tasks/mdCleanup/stateMachine.ts#L346-L368)
- [src/tasks/mdCleanup/stateMachine.ts:320-341](file://src/tasks/mdCleanup/stateMachine.ts#L320-L341)

## 故障排查指南
- 无法读取源文件
  - 现象：任务抛出错误并终止
  - 处理：检查上一阶段输出路径是否正确，确认文件存在且可读
- 未知标题样式
  - 现象：输出中标题未带 ATX 前缀并伴随警告
  - 处理：检查 pandoc 输出的标题样式字符串是否符合预期
- figure 块无图片
  - 现象：警告"Figure 块不含 <img> 标签 — 块移除"
  - 处理：确认 figure 内是否包含有效图片标签
- 多行图片无 src
  - 现象：警告"多行 <img> 无 src — 保持原样"
  - 处理：检查图片标签是否包含 src 属性
- 未闭合的多行图片
  - 现象：警告"未闭合多行 <img> 无 src — 保持原样"
  - 处理：修复 HTML 标签闭合问题
- 文件写入失败
  - 现象：清理完成后无法写入输出文件
  - 处理：检查输出目录权限，确认磁盘空间充足
- **跨行 div 标签块处理问题**
  - 现象：跨行 div 标签块未被正确处理
  - 处理：检查全局正则替换模式是否匹配目标标签格式

**章节来源**
- [src/tasks/mdCleanup/task.ts:25-35](file://src/tasks/mdCleanup/task.ts#L25-L35)
- [src/tasks/mdCleanup/stateMachine.ts:159](file://src/tasks/mdCleanup/stateMachine.ts#L159)
- [src/tasks/mdCleanup/stateMachine.ts:270](file://src/tasks/mdCleanup/stateMachine.ts#L270)

## 结论
mdCleanup 模块通过简洁的状态机与正则扫描，在单次线性遍历中高效完成 HTML 标记清理，满足正文段落移除、中文标题映射、figure 转换、内联图片替换与表格透传等需求。**最新的状态机重构移除了 IN_DATA_CUSTOM_STYLE 和 IN_CUSTOM_STYLE 状态处理器，采用全局正则替换处理跨行 div 标签块，显著提升了处理可靠性和覆盖率。**其纯函数设计便于测试与维护，结合 warn 回调和完整的日志系统提供了良好的可观测性。模块实现了健壮的错误处理机制，确保在各种异常情况下都能提供有用的诊断信息。建议在后续版本中增加配置化映射表与更丰富的过滤规则，以适配更多 pandoc 输出风格。

## 附录
- 设计文档要点
  - 规则覆盖：正文段落、标题、figure、table、内联图片、**跨行 div 标签块**
  - 正确性性质：内容顺序不变、幂等性、无包装器标签残留
  - **状态机简化**：移除 IN_DATA_CUSTOM_STYLE 和 IN_CUSTOM_STYLE 状态
- 实施计划
  - 扩展上下文类型、实现 cleanMarkdown、注册任务、集成测试
- 当前实现状态
  - 模块已完全实现，包含所有设计要求的功能
  - 集成了完整的日志记录和错误处理系统
  - 通过了所有基本功能测试
  - **新增**：跨行 div 标签块处理功能

**章节来源**
- [src/tasks/mdCleanup/index.ts:1-16](file://src/tasks/mdCleanup/index.ts#L1-L16)
- [src/tasks/mdCleanup/constants.ts:1-54](file://src/tasks/mdCleanup/constants.ts#L1-L54)
- [src/tasks/mdCleanup/helpers.ts:1-82](file://src/tasks/mdCleanup/helpers.ts#L1-L82)
- [src/tasks/mdCleanup/stateMachine.ts:1-355](file://src/tasks/mdCleanup/stateMachine.ts#L1-L355)
- [src/tasks/mdCleanup/task.ts:1-72](file://src/tasks/mdCleanup/task.ts#L1-L72)
- [src/tasks/mdCleanup/types.ts:1-49](file://src/tasks/mdCleanup/types.ts#L1-L49)