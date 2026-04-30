import { validateXML } from 'xmllint-wasm'
import { logger } from '../../logger.js'

export interface XmlValidationResult {
  valid: boolean
  errors: string[]
  rawOutput: string
}

export async function validateXmlAgainstXsd(
  xmlContent: string,
  xsdContent: string
): Promise<XmlValidationResult> {
  const result = await validateXML({
    xml: [{ fileName: 'output.xml', contents: xmlContent }],
    schema: [{ fileName: 'schema.xsd', contents: xsdContent }],
  })

  if (result.valid) {
    logger.info('XML 通过 XSD 校验', 'xmlGenerate')
    return { valid: true, errors: [], rawOutput: '' }
  }

  const rawOutput = result.errors.map((e) => e.message).join('\n')
  const errors = result.errors.map((e) => e.message)

  logger.warn(`XML 未通过 XSD 校验，共 ${errors.length} 个错误`, 'xmlGenerate')
  logger.debug(`校验错误详情:\n${rawOutput}`, 'xmlGenerate')

  return { valid: false, errors, rawOutput }
}

export function formatValidationErrors(result: XmlValidationResult): string {
  if (result.errors.length === 0) return '无错误'
  return result.errors.map((e, i) => `${i + 1}. ${e}`).join('\n')
}
