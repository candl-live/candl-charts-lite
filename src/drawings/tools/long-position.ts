import { createPositionTool } from './position-shared'

/** A long trade: target above the entry, stop below. */
export const longPositionTool = createPositionTool(
  'long-position',
  'Long Position',
  '<g fill="currentColor" fill-opacity="0.14" stroke="none"><polygon points="4.5,4.5 19.5,4.5 19.5,14.5 4.5,14.5"/></g><g opacity="0.6"><path d="M4.5 4.5H19.5M4.5 19.5H19.5"/></g><path d="M3.5 14.5H20.5M12.5 12.5V7M12.5 6.8L14.56 9.25M12.5 6.8L10.44 9.25"/>',
)
