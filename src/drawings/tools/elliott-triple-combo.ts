import { createElliottTool } from './elliott-shared'

/** Three corrective legs joined by two X waves: 0 then W-X-Y-X-Z. */
export const elliottTripleComboTool = createElliottTool(
  'elliott-triple-combo',
  'Elliott Triple Combo Wave (W·X·Y·X·Z)',
  '<path d="M3.5 6.5L6.5 17.5 10 8.5 13 17.5 16.5 8.5 19.5 17.5"/><circle cx="6.5" cy="17.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="10" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="13" cy="17.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="16.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="19.5" cy="17.5" r="1.2" fill="currentColor" stroke="none"/>',
)
