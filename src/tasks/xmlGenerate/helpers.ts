import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import { RETRY_TIMEOUT_SECONDS, SNIPPET_MAX_LENGTH } from './constants.js'

// 定位 prompts 目录：
// - SEA 运行时：exe 同级的 prompts/ 目录
// - dev（ESM tsx）：项目根目录的 prompts/
// - dev（CJS）：同上，通过 __dirname 推导
const _dir = typeof __dirname !== 'undefined' ? __dirname : dirname(fileURLToPath(import.meta.url))
const seaPromptsDir = resolve(dirname(process.execPath), 'prompts')
// 从 src/tasks/xmlGenerate/helpers.ts 到根目录需 ../../../prompts
// 从 dist/bundle.cjs 到根目录需 ../prompts
const isSrcEnv = _dir.includes('/src/') || _dir.includes('\\src\\')
const devPromptsDir = isSrcEnv ? resolve(_dir, '../../../prompts') : resolve(_dir, '../prompts')
const promptsDir = existsSync(seaPromptsDir) ? seaPromptsDir : devPromptsDir

export async function loadPrompt(name: string): Promise<string> {
  return readFile(join(promptsDir, `${name}.txt`), 'utf-8')
}

export function fillTemplate(template: string, vars: Record<string, string>): string {
  let result = template
  for (const [key, value] of Object.entries(vars)) {
    result = result.replaceAll(`{{${key}}}`, value)
  }
  return result
}

export function extractSnippet(text: string, maxLength: number = SNIPPET_MAX_LENGTH): string {
  if (text.length === 0) return ''
  const singleLine = text.replace(/\r?\n/g, '\u21B5')
  if (singleLine.length <= maxLength) return singleLine
  return '...' + singleLine.slice(-maxLength)
}

export function extractXmlContent(rawText: string): string {
  // 剥离 markdown 围栏 ```xml ... ```
  const fenceMatch = /```(?:xml)?\s*\n([\s\S]*?)```/.exec(rawText)
  if (fenceMatch) return fenceMatch[1].trim()

  // 查找 <?xml 声明或首个 < 根元素
  const xmlDeclIndex = rawText.indexOf('<?xml')
  if (xmlDeclIndex >= 0) return rawText.slice(xmlDeclIndex).trim()

  const firstTagIndex = rawText.indexOf('<')
  if (firstTagIndex >= 0) return rawText.slice(firstTagIndex).trim()

  // 无法识别，返回原文
  return rawText.trim()
}

export function formatTimeDisplay(elapsedSeconds: number, timeoutSeconds: number): string {
  if (timeoutSeconds > 0) {
    return `(${elapsedSeconds}s/${timeoutSeconds}s)`
  }
  return `(${elapsedSeconds}s)`
}

export function confirmRetryWithTimeout(
  updateOutput: (msg: string) => void,
  errorCount: number,
  options: { ci: boolean; maxRetries: number; currentRetry: number }
): Promise<boolean> {
  if (options.currentRetry >= options.maxRetries) return Promise.resolve(false)
  if (options.ci) return Promise.resolve(true)
  return new Promise((resolve, reject) => {
    let remaining = RETRY_TIMEOUT_SECONDS

    const updateMsg = (): void => {
      updateOutput(`XSD 校验发现 ${errorCount} 个错误，${remaining} 秒后自动重试... (按 N 取消)`)
    }
    updateMsg()

    const interval = setInterval(() => {
      remaining--
      if (remaining <= 0) {
        cleanup()
        resolve(true)
      } else {
        updateMsg()
      }
    }, 1000)

    process.stdin.setRawMode(true)
    process.stdin.resume()

    const onData = (data: Buffer): void => {
      const key = data.toString()
      if (key === '\x03') {
        cleanup()
        const err = new Error('User cancelled')
        err.name = 'ExitPromptError'
        reject(err)
      } else if (key.toLowerCase() === 'n') {
        cleanup()
        resolve(false)
      }
    }

    process.stdin.on('data', onData)

    function cleanup(): void {
      clearInterval(interval)
      process.stdin.removeListener('data', onData)
      try {
        process.stdin.setRawMode(false)
        process.stdin.pause()
      } catch {
        /* ignore */
      }
    }
  })
}
