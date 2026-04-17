/**
 * Markdown 拆分模块类型定义
 */

/** 章节信息 */
export interface Chapter {
  /** 章节标题 */
  title: string
  /** 章节内容 */
  content: string
  /** 章节级别 */
  level: number
}

/** 拆分配置 */
export interface SplitConfig {
  /** 按几级标题拆分，默认 2 */
  splitLevel: number
  /** 输出文件扩展名 */
  extension: string
}
