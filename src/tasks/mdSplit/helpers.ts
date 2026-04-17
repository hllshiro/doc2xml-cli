/**
 * Markdown 拆分辅助函数
 */

import type { Chapter } from './types.js'

/**
 * 解析 Markdown 内容，提取章节
 * @param content Markdown 内容
 * @param splitLevel 拆分的标题级别，默认 2
 * @returns 章节列表
 */
export function parseChapters(content: string, splitLevel: number = 2): Chapter[] {
  const chapters: Chapter[] = []
  const lines = content.split('\n')

  // 构建标题正则表达式，匹配指定级别的标题
  const headingRegex = new RegExp(`^(#{${splitLevel}})\\s+(.+)$`)

  let currentChapter: Chapter | null = null
  let currentContent: string[] = []

  for (const line of lines) {
    const match = line.match(headingRegex)

    if (match) {
      // 保存之前的章节
      if (currentChapter) {
        currentChapter.content = currentContent.join('\n').trim()
        chapters.push(currentChapter)
      }

      // 开始新章节
      currentChapter = {
        title: match[2].trim(),
        content: '',
        level: splitLevel,
      }
      currentContent = [line]
    } else if (currentChapter) {
      // 继续收集当前章节内容
      currentContent.push(line)
    } else {
      // 在第一个标题之前的内容，作为引言（可选）
      // 这里我们选择忽略，或者可以创建一个无标题章节
    }
  }

  // 保存最后一个章节
  if (currentChapter) {
    currentChapter.content = currentContent.join('\n').trim()
    chapters.push(currentChapter)
  }

  return chapters
}

/**
 * 将标题转换为安全的文件名
 * @param title 标题
 * @returns 安全的文件名
 */
export function sanitizeFilename(title: string): string {
  // 移除或替换不安全的文件名字符
  return title
    .replace(/[\\/:*?"<>|]/g, '_') // Windows 非法字符
    .replace(/\s+/g, '_') // 空格替换为下划线
    .replace(/_+/g, '_') // 多个下划线合并
    .replace(/^_+|_+$/g, '') // 去除首尾下划线
    .substring(0, 100) // 限制长度
}

/**
 * 生成带序号的文件名
 * @param index 序号
 * @param title 标题
 * @param extension 扩展名
 * @returns 文件名
 */
export function generateFilename(index: number, title: string, extension: string = '.md'): string {
  const safeTitle = sanitizeFilename(title)
  const paddedIndex = String(index + 1).padStart(2, '0')
  return `${paddedIndex}_${safeTitle}${extension}`
}
