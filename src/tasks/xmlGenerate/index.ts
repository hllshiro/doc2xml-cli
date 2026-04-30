import type { ListrTask } from 'listr2'
import type { AppContext } from '../../context.js'
import { generateXmlTask } from './task.js'

export const xmlGenerateTask: ListrTask<AppContext> = {
  title: 'AI 生成 XML 文档',
  task: (ctx, task) => task.newListr([generateXmlTask(ctx)], { concurrent: false }),
}
