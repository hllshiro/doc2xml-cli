/**
 * Markdown 拆分任务
 *
 * 将 Markdown 根据二级标题将章节拆分到多份文档，以标题作为文件名
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ListrTask } from 'listr2'
import type { AppContext } from '../../context.js'
import { saveOutputContext } from '../../context.js'
import { logger } from '../../logger.js'
import { parseChapters, generateFilename } from './helpers.js'

const layer = 'mdSplit'
const SPLIT_LEVEL = 2

export const mdSplitTask: ListrTask<AppContext> = {
  title: '拆分 Markdown 章节',
  task: (ctx, task) =>
    new Promise<void>(async (resolve, reject) => {
      const { outFilename, outputPath: srcPath, mediaPath: srcMedia } = ctx.lastContext!
      const outdir = join(ctx.outputPath, layer)

      logger.info(`开始拆分 Markdown: ${outFilename}`, '拆分 Markdown 章节')

      let source: string
      try {
        source = await readFile(srcPath, 'utf-8')
        logger.debug(`读取源文件成功，长度: ${source.length} 字符`, '拆分 Markdown 章节')
      } catch (err) {
        logger.error(
          `无法读取源文件 ${srcPath}: ${err instanceof Error ? err.message : String(err)}`,
          '拆分 Markdown 章节'
        )
        return reject(
          new Error(
            `无法读取源文件 ${srcPath}: ${err instanceof Error ? err.message : String(err)}`
          )
        )
      }

      try {
        task.output = '解析章节'
        const chapters = parseChapters(source, SPLIT_LEVEL)
        logger.info(`解析到 ${chapters.length} 个章节`, '拆分 Markdown 章节')

        if (chapters.length === 0) {
          logger.warn('未找到二级标题，跳过拆分', '拆分 Markdown 章节')
          // 如果没有二级标题，复制原文件到输出目录
          await mkdir(outdir, { recursive: true })
          const outPath = join(outdir, outFilename)
          await writeFile(outPath, source, 'utf-8')

          ctx.lastContext = {
            outFilename,
            outputPath: outPath,
            mediaPath: srcMedia,
          }
          await saveOutputContext(ctx.outputPath, layer, ctx.lastContext)
          return resolve()
        }

        task.output = '创建输出目录'
        await mkdir(outdir, { recursive: true })
        logger.debug(`输出目录已创建: ${outdir}`, '拆分 Markdown 章节')

        task.output = `拆分 ${chapters.length} 个章节`
        const splitFiles: string[] = []

        for (let i = 0; i < chapters.length; i++) {
          const chapter = chapters[i]
          const filename = generateFilename(i, chapter.title)
          const filePath = join(outdir, filename)

          task.output = `写入章节 ${i + 1}/${chapters.length}: ${filename}`
          await writeFile(filePath, chapter.content, 'utf-8')
          splitFiles.push(filename)
          logger.debug(`已写入章节文件: ${filePath}`, '拆分 Markdown 章节')
        }

        logger.info(`已拆分 ${splitFiles.length} 个章节到: ${outdir}`, '拆分 Markdown 章节')

        // 使用第一个文件作为 lastContext 的输出路径
        // 实际使用时可能需要调整这个逻辑
        const firstFile = join(outdir, splitFiles[0])
        ctx.lastContext = {
          outFilename: splitFiles[0],
          outputPath: firstFile,
          mediaPath: srcMedia,
        }
        await saveOutputContext(ctx.outputPath, layer, ctx.lastContext)

        resolve()
      } catch (err) {
        logger.error(
          `拆分过程出错: ${err instanceof Error ? err.message : String(err)}`,
          '拆分 Markdown 章节'
        )
        reject(err)
      }
    }),
}
