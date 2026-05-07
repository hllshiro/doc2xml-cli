# doc2xml-cli

一个交互式 CLI 工具，用于将 DOCX 文档转换为 Markdown 或 XML 格式，支持 AI 图像识别、矢量图转换、XSD 校验等高级功能。

> 由于矢量图转换使用了 Windows API 实现，目前仅支持 Windows 系统。

## 功能特性

- **DOCX 转 Markdown / XML**: 基于 Pandoc 的高质量文档转换
- **矢量图处理**: 将 EMF/WMF 矢量图转换为 SVG 格式
- **AI 图像识别**: 使用大语言模型识别图片内容，三级分类（ASCII / LaTeX / 描述）+ 可选校验
- **AI 生成 XML**: 根据 Markdown 内容和 XSD Schema，通过 AI 流式生成 XML 并自动校验
- **XSD 校验**: 基于 xmllint-wasm 对生成的 XML 进行 XSD Schema 校验，校验失败自动重试
- **CI 模式**: 支持 `--ci` 非交互模式，适配 CI/CD 流水线
- **断点续传**: 支持从任意步骤恢复执行，避免重复处理
- **输入缓存**: 自动缓存用户输入路径和 AI 配置，简化重复操作
- **单文件可执行**: 通过 Node.js SEA 技术打包为独立可执行文件

## 架构设计

### 整体架构

项目采用"入口控制 + 任务编排 + 任务实现"的分层架构：

```mermaid
graph TB
    subgraph 应用入口层
        A[src/main.ts<br/>CLI解析、任务注册、异常处理]
    end

    subgraph 任务编排层
        B[src/runner.ts<br/>基于 listr2 的串行任务调度]
    end

    subgraph 任务执行层
        C0[userInput<br/>用户输入]
        C1[pandocCheck<br/>环境检查]
        C2[docxConvert<br/>DOCX转换]
        C3[mediaConvert<br/>媒体转换]
        C4[mdCleanup<br/>Markdown清理]
        C5[imageRecognition<br/>AI图片识别]
        C6[xmlGenerate<br/>AI生成XML]
    end

    A --> B
    B --> C0 --> C1 --> C2 --> C3 --> C4 --> C5 --> C6

    subgraph C0_sub [userInput 子任务]
        S1[docxInput<br/>文档路径输入]
        S2[xsdInput<br/>XSD Schema输入]
        S3[aiConfig<br/>AI接口配置]
    end

    C0 -.-> C0_sub
```

> **注意**: `mdSplit`（Markdown 章节拆分）模块已实现但暂未启用。

### 核心组件

| 组件       | 文件             | 职责                                  |
| ---------- | ---------------- | ------------------------------------- |
| CLI 解析器 | `src/cli.ts`     | 基于 Commander 的命令行参数解析与校验 |
| 上下文管理 | `src/context.ts` | 定义应用状态、断点恢复、上下文持久化  |
| 任务调度器 | `src/runner.ts`  | 基于 listr2 的任务编排与执行          |
| 日志系统   | `src/logger.ts`  | 结构化日志记录，支持文件持久化        |
| 工具函数   | `src/utils.ts`   | 输入缓存、提示样式等通用工具          |

### 任务流水线

```mermaid
flowchart LR
    A[用户输入] --> B[Pandoc环境检查]
    B --> C[DOCX转Markdown]
    C --> D[媒体文件转换]
    D --> E[Markdown清理]
    E --> F[AI图片识别]
    F --> G[AI生成XML]

    A -.-> A1[文档路径<br/>XSD Schema<br/>AI配置<br/>断点恢复]
    B -.-> B1[检测pandoc<br/>可执行路径]
    C -.-> C1[生成原始<br/>Markdown]
    D -.-> D1[EMF/WMF转<br/>SVG/png]
    E -.-> E1[清理HTML<br/>标签残留]
    F -.-> F1[三级识别<br/>ASCII/LaTeX/描述<br/>可选校验+重试]
    G -.-> G1[XSD校验<br/>失败自动重试<br/>流式生成]
```

> `--output` 后缀为 `.md` 时，流水线在 imageRecognition（步骤 5）后终止；为 `.xml` 时，继续执行 xmlGenerate（步骤 6）。

### 混合技术栈

- **Node.js + TypeScript**: 核心 CLI 逻辑与任务编排
- **.NET (C#)**: EMF/WMF 矢量图转换模块 (`module/MetafileConverter/`)
- **Pandoc**: DOCX 到 Markdown 的基础转换

## 使用说明

### 环境要求

#### 开发环境

| 组件       | 版本   | 说明                                    |
| ---------- | ------ | --------------------------------------- |
| Node.js    | ≥ 20   | 运行时环境                              |
| pnpm       | ≥ 10   | 包管理器                                |
| .NET 8 SDK | 8.0.x  | 构建矢量图转换模块（MetafileConverter） |
| Pandoc     | 最新版 | DOCX 到 Markdown 的基础转换             |

> **注意**: .NET 8 SDK 包含运行时和构建工具，无需单独安装 Visual Studio 2022，使用命令行即可构建。

#### 运行环境

| 组件           | 版本   | 说明                                 |
| -------------- | ------ | ------------------------------------ |
| Node.js        | ≥ 20   | 运行开发版本                         |
| .NET 8 Runtime | 8.0.x  | 运行矢量图转换模块（SEA 打包后仍需） |
| Pandoc         | 最新版 | DOCX 转换依赖                        |

> **提示**: 如果通过 `pnpm build` 构建 SEA 可执行文件分发，目标机器只需安装 .NET 8 Runtime 和 Pandoc，无需 Node.js 开发环境。

### AI 模型推荐

用于图像识别（公式、图表转 LaTeX）和 XML 生成的推荐模型：

| 模型               | 推荐度   | 说明                                    |
| ------------------ | -------- | --------------------------------------- |
| **gemma-4-31b-it** | ⭐⭐⭐ 首选 | 准确度相当高，公式识别与XML生成效果优秀 |
| **gemma-4-e4b**    | ⭐⭐☆ 备选 | 表现尚可，资源占用较低                  |

> 配置方式：运行程序时按提示输入兼容 OpenAI API 的服务地址和模型名称即可，程序会自动获取可用模型列表供选择。

### 命令行参数

```
Usage: doc2xml-cli [options]

将 DOCX 文档转换为 XML

Options:
  --input <path>         .docx 文件路径
  --output <path>        输出文件路径（后缀 .md 或 .xml 决定执行范围）
  --xsd <path>           XSD Schema 文件路径
  --ai-url <url>         AI 视觉识别接口地址
  --ai-key <key>         API Key
  --ai-model <model>     AI 模型名称
  --ai-validation        开启识别结果校验
  --ai-timeout <seconds> 模型识别超时时间（秒，默认 0 无限制）
  --ci                   启用 CI 模式（跳过所有交互）
  --max-retries <count>  最大重试次数（默认 3）
  -h, --help             显示帮助信息
```

#### CI 模式

CI 模式下所有交互均被跳过，必须提供以下参数：
- `--input`、`--output`、`--ai-url`、`--ai-model` 必需
- 输出为 `.xml` 时 `--xsd` 必需
- 输出为 `.md` 时 `--xsd` 可选
- 最终结果自动复制到 `--output` 指定路径

示例：

```bash
# 转换为 Markdown
doc2xml-cli --ci --input doc.docx --output out.md --ai-url http://localhost:1234/v1 --ai-model gemma-4-31b-it

# 转换为 XML（需提供 XSD）
doc2xml-cli --ci --input doc.docx --output out.xml --xsd schema.xsd --ai-url http://localhost:1234/v1 --ai-model gemma-4-31b-it
```

### 安装依赖

```bash
pnpm install
```

### 开发运行

```bash
# 开发模式（自动构建 .NET 模块并运行）
pnpm dev

# 或手动构建 .NET 模块后运行
pnpm build:net
pnpm tsx src/main.ts
```

### 构建可执行文件

```bash
# 构建完整发布包（包含 SEA 可执行文件和 .NET 模块）
pnpm build

# 输出目录
# dist/
#   ├── doc2xml-cli.exe    # 主可执行文件
#   └── module/            # .NET 转换模块
```

### 使用流程

#### 交互模式

1. **启动程序**: 运行 `doc2xml-cli.exe` 或 `pnpm dev`
2. **输入路径**: 输入要转换的 `.docx` 文件路径
3. **输入 XSD** (可选): 输入 XSD Schema 文件路径（仅生成 XML 时需要）
4. **配置 AI**: 输入 AI 接口地址、API Key，选择模型，配置校验和超时
5. **断点恢复**: 如果检测到已有输出，可选择从指定步骤恢复
6. **等待完成**: 各任务自动串行执行，生成最终文件

#### CI 模式

通过 `--ci` 参数启用，所有交互提示跳过，必须通过命令行参数提供所有配置。详见上方「CI 模式」章节。

### 输出结构

```
out/
├── docxConvert/
│   ├── context.json       # 任务上下文
│   └── <filename>.md      # Pandoc 原始输出
├── mediaConvert/
│   ├── context.json
│   ├── <filename>.md      # 更新媒体路径后的 Markdown
│   └── media/             # 提取的媒体文件
├── mdCleanup/
│   ├── context.json
│   ├── <filename>.md      # 清理后的 Markdown
│   └── media/             # 媒体文件引用
├── imageRecognition/
│   ├── context.json
│   └── <filename>.md      # 含 AI 识别结果的 Markdown
└── xmlGenerate/
    ├── context.json
    └── <filename>.xml     # AI 生成的 XML 文件
```

## 开发说明

### 项目结构

```
doc2xml-cli/
├── src/
│   ├── main.ts                    # 应用入口（CLI解析、任务注册）
│   ├── cli.ts                     # Commander 命令行参数解析
│   ├── runner.ts                  # 任务调度器
│   ├── context.ts                 # 上下文管理 & 断点恢复点
│   ├── logger.ts                  # 日志系统
│   ├── utils.ts                   # 工具函数（输入缓存、样式）
│   └── tasks/                     # 任务实现
│       ├── userInput/             # 用户输入模块
│       │   ├── index.ts           #   组合子任务
│       │   ├── docxInput.ts       #   文档路径输入 + 断点恢复
│       │   ├── xsdInput.ts        #   XSD Schema 输入 + 校验
│       │   └── aiConfig.ts        #   AI 接口配置 + 模型列表获取
│       ├── pandocCheck.ts         # Pandoc 环境检查
│       ├── docxConvert.ts         # DOCX 转 Markdown
│       ├── mediaConvert.ts        # 媒体文件转换
│       ├── mdCleanup/             # Markdown 清理
│       │   ├── index.ts
│       │   ├── stateMachine.ts    #   状态机清理逻辑
│       │   ├── task.ts
│       │   ├── helpers.ts
│       │   ├── constants.ts
│       │   └── types.ts
│       ├── imageRecognition/      # AI 图像识别
│       │   ├── index.ts
│       │   ├── processTask.ts     #   主处理流程 + 重试
│       │   ├── recognition.ts     #   AI 识别 + 校验 + 超时
│       │   ├── config.ts          #   AI 配置单例
│       │   ├── helpers.ts         #   三级分类替换 + 计时器
│       │   ├── types.ts
│       │   └── constants.ts       #   Prompt + 重试限制
│       ├── xmlGenerate/           # AI XML 生成
│       │   ├── index.ts
│       │   ├── task.ts            #   生成 + 校验循环
│       │   ├── generate.ts        #   流式生成 + 超时控制
│       │   ├── validate.ts        #   XSD 校验 (xmllint-wasm)
│       │   ├── helpers.ts         #   模板填充 + 内容提取
│       │   └── constants.ts
│       └── mdSplit/               # Markdown 章节拆分（暂未启用）
│           ├── index.ts
│           ├── task.ts
│           ├── helpers.ts
│           └── types.ts
├── prompts/                       # AI 提示词模板
│   ├── generate.txt               # XML 生成提示词
│   └── retry.txt                  # XML 校验失败重试提示词
├── module/
│   └── MetafileConverter/         # .NET 矢量图转换模块
│       └── MetafileConverter/
│           ├── MetafileConverter.csproj
│           └── Program.cs
├── scripts/
│   ├── build.mjs                  # 构建脚本
│   ├── build-net.mjs              # 构建 .NET 模块
│   ├── clean.mjs                  # 清理构建产物
│   └── release.mjs                # 发布脚本
├── package.json
├── tsconfig.json
├── sea-config.json                # Node.js SEA 配置
└── eslint.config.js
```

### 添加新任务

1. 在 `src/tasks/` 下创建任务文件
2. 实现 `ListrTask<AppContext>` 接口
3. 在 `src/main.ts` 中注册任务

示例：

```typescript
import type { ListrTask } from 'listr2'
import type { AppContext } from '../context.js'

export const myTask: ListrTask<AppContext> = {
  title: '我的任务',
  task: async (ctx, task) => {
    // 任务逻辑
    task.output = '处理中...'
    // ...
  },
}
```

### 断点恢复机制

支持从以下步骤恢复执行：

| 步骤 | 任务             | 说明                 | 前置上下文       |
| ---- | ---------------- | -------------------- | ---------------- |
| 3    | mediaConvert     | 从矢量图渲染开始     | docxConvert      |
| 4    | mdCleanup        | 从 Markdown 清理开始 | mediaConvert     |
| 5    | imageRecognition | 从 AI 图片识别开始   | mdCleanup        |
| 6    | xmlGenerate      | 从 AI 生成 XML 开始  | imageRecognition |

恢复时自动加载前一步的上下文，确保数据连续性。如果 `context.json` 不存在，会从目录结构自动推导。

### 脚本命令

| 命令             | 说明                |
| ---------------- | ------------------- |
| `pnpm dev`       | 开发模式运行        |
| `pnpm build`     | 构建完整发布包      |
| `pnpm build:net` | 构建 .NET 模块      |
| `pnpm clean`     | 清理构建产物        |
| `pnpm release`   | 构建并发布          |
| `pnpm lint`      | ESLint 代码检查     |
| `pnpm format`    | Prettier 代码格式化 |
| `pnpm test`      | 运行测试 (Vitest)   |

## 许可证

ISC
