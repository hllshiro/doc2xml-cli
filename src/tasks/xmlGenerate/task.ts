import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import type { ListrTask } from 'listr2'
import type { AppContext } from '../../context.js'
import { saveOutputContext } from '../../context.js'
import { logger } from '../../logger.js'
import { aiConfig } from '../imageRecognition/config.js'
import { layer } from './constants.js'
import {
  confirmRetryWithTimeout,
  extractXmlContent,
  fillTemplate,
  formatTimeDisplay,
  loadPrompt,
} from './helpers.js'
import { streamXmlGeneration, TimeoutError } from './generate.js'
import { formatValidationErrors, validateXmlAgainstXsd } from './validate.js'

export function generateXmlTask(ctx: AppContext): ListrTask<AppContext> {
  return {
    title: '生成并校验 XML',
    task: async (_ctx, task): Promise<void> => {
      const { outFilename, outputPath: srcPath, mediaPath } = ctx.lastContext!
      const xmlFilename = outFilename.replace(/\.md$/i, '.xml')
      const outdir = join(ctx.outputPath, layer)
      const outPath = join(outdir, xmlFilename)

      if (!ctx.xsdSchema) {
        throw new Error('未提供 XSD Schema，无法生成 XML')
      }

      // Phase 1: 读取输入
      logger.info(`开始 XML 生成: ${outFilename}`, 'xmlGenerate')
      task.output = '读取 Markdown 源文件'
      const markdownContent = await readFile(srcPath, 'utf-8')
      logger.debug(`读取 Markdown 文件，大小: ${markdownContent.length} 字符`, 'xmlGenerate')

      // Phase 2: 加载提示词模板
      task.output = '加载提示词模板'
      const generateTemplate = await loadPrompt('generate')
      const retryTemplate = await loadPrompt('retry')
      logger.debug('提示词模板加载完成', 'xmlGenerate')

      // Phase 3: 创建 AI Provider
      const provider = createOpenAICompatible({
        name: 'ai-xml-provider',
        baseURL: aiConfig.baseURL,
        apiKey: aiConfig.apiKey,
      })
      logger.debug(`AI 提供者已创建，接口: ${aiConfig.baseURL}`, 'xmlGenerate')

      // Phase 4: 生成 + 校验循环
      let attempt = 1
      let currentXml = ''
      let lastErrors = ''
      let validationPassed = false
      const taskStartTime = Date.now()

      while (true) {
        // 组装提示词
        let prompt: string
        if (attempt === 1) {
          prompt = fillTemplate(generateTemplate, {
            XSD_SCHEMA: ctx.xsdSchema.content,
            MARKDOWN_CONTENT: markdownContent,
          })
        } else {
          prompt = fillTemplate(retryTemplate, {
            XSD_SCHEMA: ctx.xsdSchema.content,
            MARKDOWN_CONTENT: markdownContent,
            PREVIOUS_XML: currentXml,
            VALIDATION_ERRORS: lastErrors,
          })
        }

        // 启动计时器（CI 模式下禁用高频刷新）
        let currentSnippet = ''
        const genStartTime = Date.now()
        const ciMode = ctx.cli.ci
        const timerInterval = ciMode
          ? null
          : setInterval(() => {
              const totalElapsed = Math.floor((Date.now() - taskStartTime) / 1000)
              const genElapsed = Math.floor((Date.now() - genStartTime) / 1000)
              task.output = `生成 XML (尝试 ${attempt}) ${formatTimeDisplay(genElapsed, aiConfig.timeout)} 总耗时 ${totalElapsed}s | ${currentSnippet}`
            }, 100)
        if (ciMode) {
          task.output = `生成 XML (尝试 ${attempt}) - 开始`
        }

        logger.info(`开始生成 XML (尝试 ${attempt})`, 'xmlGenerate')

        try {
          const rawText = await streamXmlGeneration({
            provider,
            modelId: aiConfig.model,
            prompt,
            timeoutMs: aiConfig.timeout * 1000,
            onProgress: (snippet, _elapsed) => {
              currentSnippet = snippet
            },
          })

          if (timerInterval) clearInterval(timerInterval)
          currentXml = extractXmlContent(rawText)
          logger.info(
            `XML 生成完成 (尝试 ${attempt})，长度: ${currentXml.length} 字符`,
            'xmlGenerate'
          )
        } catch (err) {
          if (timerInterval) clearInterval(timerInterval)
          if (err instanceof TimeoutError) {
            logger.warn(`XML 生成超时 (尝试 ${attempt})`, 'xmlGenerate')
            task.output = `生成超时 (尝试 ${attempt})`
            // 超时时若已有部分内容，尝试使用
            if (currentXml.length === 0) {
              throw new Error('XML 生成超时，未获得任何内容')
            }
            // 使用之前的结果（如果有的话），跳出循环
            break
          }
          throw err
        }

        // 校验 XML
        task.output = `校验 XML (尝试 ${attempt})...`
        logger.info(`校验 XML (尝试 ${attempt})`, 'xmlGenerate')

        const validation = await validateXmlAgainstXsd(currentXml, ctx.xsdSchema.content)

        if (validation.valid) {
          validationPassed = true
          logger.info('XML 通过 XSD 校验', 'xmlGenerate')
          break
        }

        // 校验失败
        lastErrors = formatValidationErrors(validation)
        const totalElapsed = Math.floor((Date.now() - taskStartTime) / 1000)
        task.output = `XSD 校验未通过 (尝试 ${attempt})，${validation.errors.length} 个错误，总耗时 ${totalElapsed}s`
        logger.warn(
          `XSD 校验未通过 (尝试 ${attempt})，${validation.errors.length} 个错误:\n${lastErrors}`,
          'xmlGenerate'
        )

        // 询问用户是否重试
        const retryConfirmed = await confirmRetryWithTimeout(
          (msg) => {
            task.output = msg
          },
          validation.errors.length,
          { ci: ctx.cli.ci, maxRetries: ctx.cli.maxRetries, currentRetry: attempt - 1 }
        )

        if (!retryConfirmed) {
          logger.info('用户取消重试，使用当前 XML', 'xmlGenerate')
          break
        }

        logger.info('用户确认重试', 'xmlGenerate')
        attempt++
      }

      // Phase 5: 写出结果
      task.output = '创建输出目录'
      await mkdir(outdir, { recursive: true })

      task.output = '写出 XML 文件'
      await writeFile(outPath, currentXml, 'utf-8')
      logger.info(`XML 文件已写出: ${outPath}`, 'xmlGenerate')

      // 更新上下文
      ctx.lastContext = { outFilename: xmlFilename, outputPath: outPath, mediaPath }
      await saveOutputContext(ctx.outputPath, layer, ctx.lastContext)

      const totalElapsed = Math.floor((Date.now() - taskStartTime) / 1000)
      if (validationPassed) {
        task.output = `XML 生成完成，校验通过 (${attempt} 次尝试，总耗时 ${totalElapsed}s)`
      } else {
        task.output = `XML 生成完成，校验未通过 (${attempt} 次尝试，总耗时 ${totalElapsed}s)`
      }
      logger.info(
        `XML 生成完成，校验${validationPassed ? '通过' : '未通过'}，共 ${attempt} 次尝试，总耗时 ${totalElapsed}s`,
        'xmlGenerate'
      )
    },
  }
}
