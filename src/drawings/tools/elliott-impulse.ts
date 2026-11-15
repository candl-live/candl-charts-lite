import { createElliottTool } from './elliott-shared'

/** Five-wave motive structure: 0 then 1-2-3-4-5. */
export const elliottImpulseTool = createElliottTool(
  'elliott-impulse',
  'Elliott Impulse Wave (1·2·3·4·5)',
  '<path d="M4.5 19.5L8 13 10.5 16.5 14.5 7.5 16.5 11 19.5 5.5"/><circle cx="8" cy="13" r="1.2" fill="currentColor" stroke="none"/><circle cx="10.5" cy="16.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="16.5" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="19.5" cy="5.5" r="1.2" fill="currentColor" stroke="none"/>',
)
