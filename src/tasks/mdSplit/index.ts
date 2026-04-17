/**
 * Markdown 拆分模块
 *
 * 将 Markdown 根据二级标题将章节拆分到多份文档，以标题作为文件名
 */

// 导出主要功能
export { mdSplitTask } from './task.js'

// 导出辅助函数
export { parseChapters, generateFilename, sanitizeFilename } from './helpers.js'

// 导出类型
export type { Chapter, SplitConfig } from './types.js'
