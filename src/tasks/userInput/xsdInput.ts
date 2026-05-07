import { input } from '@inquirer/prompts'
import { ListrInquirerPromptAdapter } from '@listr2/prompt-adapter-inquirer'
import type { ListrTask } from 'listr2'
import type { AppContext } from '../../context.js'
import { loadCache, saveCache } from '../../utils.js'
import { logger } from '../../logger.js'

import { access, readFile } from 'fs/promises'
import { isAbsolute, join } from 'path'

/**
 * 验证 XSD 文件路径是否存在
 */
export async function validateXsdPath(value: string): Promise<string | undefined> {
  if (value.trim() === '') {
    return '请输入有效的 XSD 文件路径'
  }
  const exists = await access(value)
    .then(() => true)
    .catch(() => false)
  if (!exists) {
    return '文件不存在，请确认后重新输入'
  }
  return undefined
}

/**
 * 验证 XSD 内容是否合法
 * 基础验证：检查是否包含 xs:schema 根元素
 */
export function validateXsdContent(content: string): { valid: boolean; error?: string } {
  // 去除 BOM 和前后空白
  const trimmed = content.replace(/^\uFEFF/, '').trim()

  if (trimmed.length === 0) {
    return { valid: false, error: 'XSD 文件内容为空' }
  }

  // 检查是否包含 schema 根元素（支持 xs: 和 xsd: 前缀，以及默认命名空间）
  const schemaPattern = /<\s*(?:xs:schema|xsd:schema|schema)\s+/i
  if (!schemaPattern.test(trimmed)) {
    return { valid: false, error: 'XSD 文件格式不正确，缺少 xs:schema 根元素' }
  }

  // 检查是否包含 xmlns 命名空间声明
  const xmlnsPattern = /xmlns(?:\s*:\s*\w+)?\s*=\s*["'][^"']+["']/i
  if (!xmlnsPattern.test(trimmed)) {
    return { valid: false, error: 'XSD 文件缺少 XML 命名空间声明' }
  }

  return { valid: true }
}

export const xsdInputTask: ListrTask<AppContext> = {
  title: '输入 XSD Schema 路径',
  task: async (ctx, task) => {
    logger.info('开始获取 XSD Schema 路径', 'XSD输入')

    // CI 模式：直接使用 CLI 参数
    if (ctx.cli.ci) {
      // md 输出不需要 XSD
      if (ctx.cli.outputFormat === 'md') {
        logger.info('CI 模式 - md 输出，跳过 XSD 输入', 'XSD输入')
        return
      }
      const xsdPath = ctx.cli.xsd!
      const absolutePath = isAbsolute(xsdPath) ? xsdPath : join(process.cwd(), xsdPath)
      let content: string
      try {
        content = await readFile(absolutePath, 'utf-8')
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        throw new Error(`读取 XSD 文件失败: ${msg}`)
      }
      const validation = validateXsdContent(content)
      if (!validation.valid) throw new Error(`XSD 文件格式不合法: ${validation.error}`)
      ctx.xsdSchema = { path: absolutePath, content }
      logger.info(`CI 模式 - XSD Schema 已加载: ${absolutePath}`, 'XSD输入')
      return
    }

    // 交互模式
    const cache = await loadCache()
    logger.debug(`已加载缓存: ${JSON.stringify(cache)}`, 'XSD输入')

    // 恢复模式：从缓存静默加载
    if (ctx.startFrom !== undefined && ctx.startFrom > 0 && cache.xsdInputPath) {
      const cachedPath = isAbsolute(cache.xsdInputPath)
        ? cache.xsdInputPath
        : join(process.cwd(), cache.xsdInputPath)
      try {
        const content = await readFile(cachedPath, 'utf-8')
        const validation = validateXsdContent(content)
        if (validation.valid) {
          ctx.xsdSchema = { path: cachedPath, content }
          task.output = `✓ XSD Schema 已从缓存加载: ${cachedPath}`
          logger.info(`恢复模式 - 已从缓存加载 XSD: ${cachedPath}`, 'XSD输入')
          return
        }
        logger.warn(
          `恢复模式 - 缓存的 XSD 内容验证失败: ${validation.error}，回退到交互输入`,
          'XSD输入'
        )
      } catch {
        logger.warn('恢复模式 - 缓存的 XSD 文件无法读取，回退到交互输入', 'XSD输入')
      }
    } else if (ctx.startFrom !== undefined && ctx.startFrom > 0) {
      logger.warn('恢复模式 - 缓存中无 XSD 路径，回退到交互输入', 'XSD输入')
    }

    // 交互输入
    const xsdPath = await task.prompt(ListrInquirerPromptAdapter).run(input, {
      message: '请输入 XSD Schema 文件路径（用于验证 XML 结构）：',
      default: ctx.cli.xsd ?? cache.xsdInputPath,
      validate: async (value: string) => {
        const error = await validateXsdPath(value)
        return error ?? true
      },
    })

    logger.info(`用户输入路径: ${xsdPath}`, 'XSD输入')

    // 解析为绝对路径
    const absolutePath = isAbsolute(xsdPath) ? xsdPath : join(process.cwd(), xsdPath)

    // 读取文件内容
    task.output = '正在读取 XSD 文件...'
    let content: string
    try {
      content = await readFile(absolutePath, 'utf-8')
      logger.info(`成功读取 XSD 文件，大小: ${content.length} 字符`, 'XSD输入')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error(`读取 XSD 文件失败: ${msg}`, 'XSD输入')
      throw new Error(`读取 XSD 文件失败: ${msg}`)
    }

    // 验证 XSD 内容
    task.output = '正在验证 XSD 格式...'
    const validation = validateXsdContent(content)
    if (!validation.valid) {
      logger.error(`XSD 验证失败: ${validation.error}`, 'XSD输入')
      throw new Error(`XSD 文件格式不合法: ${validation.error}`)
    }

    logger.info('XSD 内容验证通过', 'XSD输入')

    // 保存到上下文（仅内存传递，不持久化）
    ctx.xsdSchema = {
      path: absolutePath,
      content: content,
    }

    // 只缓存用户输入的路径
    await saveCache({ xsdInputPath: xsdPath })
    logger.debug('已保存路径缓存', 'XSD输入')

    task.output = `✓ XSD Schema 已加载: ${absolutePath}`
    logger.info(`XSD Schema 处理完成 - 路径: ${absolutePath}`, 'XSD输入')
  },
}
