import { Command } from 'commander'
import { extname } from 'node:path'
import { logger } from './logger.js'

export type OutputFormat = 'md' | 'xml'

export interface CliOptions {
  input?: string
  output?: string
  outputFormat?: OutputFormat
  xsd?: string
  aiUrl?: string
  aiKey?: string
  aiModel?: string
  aiValidation?: boolean
  aiTimeout?: number
  ci: boolean
  maxRetries: number
}

export function parseCliArgs(): CliOptions {
  const program = new Command()
  program
    .name('doc2xml-cli')
    .description('将 DOCX 文档转换为 XML')
    .option('--input <path>', '.docx 文件路径')
    .option('--output <path>', '输出文件路径（后缀 .md 或 .xml 决定执行范围）')
    .option('--xsd <path>', 'XSD Schema 文件路径')
    .option('--ai-url <url>', 'AI 视觉识别接口地址')
    .option('--ai-key <key>', 'API Key')
    .option('--ai-model <model>', 'AI 模型名称')
    .option('--ai-validation', '开启识别结果校验', false)
    .option(
      '--ai-timeout <seconds>',
      '模型识别超时时间（秒，默认 0 表示无限制）',
      (v) => parseInt(v, 10),
      0
    )
    .option('--ci', '启用 CI 模式（跳过所有交互）', false)
    .option('--max-retries <count>', '最大重试次数', (v) => parseInt(v, 10), 3)
    .parse()

  const opts = program.opts()

  // 解析 output format
  let outputFormat: OutputFormat | undefined
  if (opts.output) {
    const ext = extname(opts.output).toLowerCase()
    if (ext === '.md') outputFormat = 'md'
    else if (ext === '.xml') outputFormat = 'xml'
  }

  const result: CliOptions = {
    input: opts.input,
    output: opts.output,
    outputFormat,
    xsd: opts.xsd,
    aiUrl: opts.aiUrl,
    aiKey: opts.aiKey,
    aiModel: opts.aiModel,
    aiValidation: opts.aiValidation,
    aiTimeout: opts.aiTimeout,
    ci: opts.ci ?? false,
    maxRetries: opts.maxRetries ?? 3,
  }

  // 非 TTY 环境（如 CI/CD）强制启用 CI 模式
  if (!process.stdout.isTTY) {
    result.ci = true
    logger.warn('[WARN] 检测到非 TTY 环境，已强制启用 CI 模式（跳过所有交互）')
  }

  return result
}

export function validateCiRequirements(opts: CliOptions): void {
  const missing: string[] = []
  if (!opts.input) missing.push('--input')
  if (!opts.output) missing.push('--output')
  if (!opts.aiUrl) missing.push('--ai-url')
  if (!opts.aiModel) missing.push('--ai-model')

  // --xsd 仅在 xml 输出时必需
  if (opts.outputFormat === 'xml' && !opts.xsd) missing.push('--xsd')

  if (missing.length > 0) {
    console.error(`CI 模式下缺少必需参数: ${missing.join(', ')}`)
    process.exit(1)
  }

  // 校验 output 后缀
  if (opts.output && !opts.outputFormat) {
    console.error('--output 文件后缀必须为 .md 或 .xml')
    process.exit(1)
  }

  if (isNaN(opts.maxRetries) || opts.maxRetries < 1) {
    console.error('--max-retries 必须为 >= 1 的整数')
    process.exit(1)
  }

  if (opts.aiTimeout !== undefined && isNaN(opts.aiTimeout)) {
    console.error('--ai-timeout 必须为非负整数')
    process.exit(1)
  }
}
