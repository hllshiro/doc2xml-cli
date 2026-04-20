import type { ListrTask } from 'listr2'
import type { AppContext } from '../../context.js'
import { docxInputTask } from './docxInput.js'
import { xsdInputTask } from './xsdInput.js'
import { aiConfigTask } from './aiConfig.js'

export const userInputTask: ListrTask<AppContext> = {
  title: '用户输入',
  task: (_ctx, task) =>
    task.newListr([docxInputTask, xsdInputTask, aiConfigTask], {
      concurrent: false,
    }),
}
