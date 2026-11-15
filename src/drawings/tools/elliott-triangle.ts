import { createElliottTool } from './elliott-shared'

/** Five-wave triangle (contracting/expanding/running): 0 then A-B-C-D-E. */
export const elliottTriangleTool = createElliottTool(
  'elliott-triangle',
  'Elliott Triangle Wave (A·B·C·D·E)',
  '<path d="M3.5 5.5L6.5 18.5 10 7.5 13 16.5 16 9.5 19 14.5"/><circle cx="6.5" cy="18.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="10" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="13" cy="16.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="16" cy="9.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="19" cy="14.5" r="1.2" fill="currentColor" stroke="none"/>',
)
