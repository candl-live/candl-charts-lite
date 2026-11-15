import { createElliottTool } from './elliott-shared'

/** Three-wave corrective structure: 0 then A-B-C. */
export const elliottCorrectiveTool = createElliottTool(
  'elliott-corrective',
  'Elliott Corrective Wave (A·B·C)',
  '<path d="M4.5 4.5L9.5 14.5 13.5 9.5 19.5 19.5"/><circle cx="9.5" cy="14.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="13.5" cy="9.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="19.5" cy="19.5" r="1.2" fill="currentColor" stroke="none"/>',
)
