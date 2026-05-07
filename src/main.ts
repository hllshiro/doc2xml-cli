import { parseCliArgs, validateCiRequirements } from './cli.js'
import { createContext } from './context.js'
import { createRunner } from './runner.js'
import { logger } from './logger.js'

import { userInputTask } from './tasks/userInput/index.js'
import { pandocCheckTask } from './tasks/pandocCheck.js'
import { docxConvertTask } from './tasks/docxConvert.js'
import { mediaConvertTask } from './tasks/mediaConvert.js'
import { mdCleanupTask } from './tasks/mdCleanup/index.js'
import { imageRecognitionTask } from './tasks/imageRecognition/index.js'
import { xmlGenerateTask } from './tasks/xmlGenerate/index.js'
// import { mdSplitTask } from './tasks/mdSplit/index.js'

import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, isAbsolute, join } from 'node:path'
import type { ListrTask } from 'listr2'
import type { AppContext } from './context.js'

function withSkipOnOutputFormat(task: ListrTask<AppContext>, index: number): ListrTask<AppContext> {
  return {
    ...task,
    skip: (ctx: AppContext): string | false => {
      // 恢复跳过逻辑
      if (ctx.startFrom !== undefined && index < ctx.startFrom) {
        return `\x1b[9m${task.title as string}\x1b[29m`
      }
      // CI 模式下根据 outputFormat 跳过超出范围的任务
      if (ctx.cli.ci && ctx.cli.outputFormat === 'md' && index > 5) {
        return `\x1b[9m${task.title as string}\x1b[29m`
      }
      return false
    },
  }
}

const cliOpts = parseCliArgs()
if (cliOpts.ci) validateCiRequirements(cliOpts)

const ctx = createContext(cliOpts)
const runner = createRunner(ctx)

runner.add(userInputTask)
runner.add(withSkipOnOutputFormat(pandocCheckTask, 1))
runner.add(withSkipOnOutputFormat(docxConvertTask, 2))
runner.add(withSkipOnOutputFormat(mediaConvertTask, 3))
runner.add(withSkipOnOutputFormat(mdCleanupTask, 4))
runner.add(withSkipOnOutputFormat(imageRecognitionTask, 5))
runner.add(withSkipOnOutputFormat(xmlGenerateTask, 6))
// runner.add(withSkipOnOutputFormat(mdSplitTask, 7))

async function pause(): Promise<void> {
  if (ctx.cli.ci) return
  process.stdout.write('\n按任意键退出...')
  process.stdin.setRawMode(true)
  process.stdin.resume()
  return new Promise((resolve) =>
    process.stdin.once('data', () => {
      process.stdin.setRawMode(false)
      process.stdin.pause()
      resolve()
    })
  )
}

function printLogPath(): void {
  const logPath = logger.getLogPath()
  console.log(`\n详细日志已保存至: ${logPath}`)
}

const startTime = Date.now()

runner
  .run()
  .then(async () => {
    // CI 模式下将最终结果复制到 --output 指定路径
    if (ctx.cli.ci && ctx.cli.output && ctx.lastContext) {
      const outputPath = isAbsolute(ctx.cli.output)
        ? ctx.cli.output
        : join(process.cwd(), ctx.cli.output)
      await mkdir(dirname(outputPath), { recursive: true })
      await copyFile(ctx.lastContext.outputPath, outputPath)
      logger.info(`已将结果复制到: ${outputPath}`)
    }
    const elapsed = Math.floor((Date.now() - startTime) / 1000)
    console.log(`\n✓ 执行完成 (总用时 ${elapsed}s)`)
    printLogPath()
    await pause()
    process.exit(0)
  })
  .catch(async (err) => {
    const msg = err instanceof Error ? err.message : String(err)
    // 用户 CTRL+C 时 inquirer 抛出 ExitPromptError，直接退出不等待
    if (err instanceof Error && err.name === 'ExitPromptError') {
      printLogPath()
      process.exit(130)
    }
    // 记录错误
    const elapsed = Math.floor((Date.now() - startTime) / 1000)
    logger.error(`执行失败: ${msg}`)
    console.error(`\n✗ ${msg} (总用时 ${elapsed}s)`)
    printLogPath()
    await pause()
    process.exit(1)
  })
