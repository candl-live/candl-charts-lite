import { createPositionTool } from './position-shared'

/** A short trade: target below the entry, stop above. */
export const shortPositionTool = createPositionTool(
  'short-position',
  'Short Position',
  '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="4.5,9.5 19.5,9.5 19.5,19.5 4.5,19.5"/></g><g opacity="0.6"><path d="M4.5 4.5H19.5M4.5 19.5H19.5"/></g><path d="M3.5 9.5H20.5M12.5 11.5V17M12.5 17.2L10.44 14.75M12.5 17.2L14.56 14.75"/>',
)
