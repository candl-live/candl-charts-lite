import { createElliottTool } from './elliott-shared'

/** Two corrective legs joined by one X wave: 0 then W-X-Y. */
export const elliottDoubleComboTool = createElliottTool(
  'elliott-double-combo',
  'Elliott Double Combo Wave (W·X·Y)',
  '<path d="M4.5 6.5L9.5 17.5 14.5 8.5 19.5 17.5"/><circle cx="9.5" cy="17.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="14.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="19.5" cy="17.5" r="1.2" fill="currentColor" stroke="none"/>',
)
