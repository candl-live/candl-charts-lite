import { pitchforkTool } from './pitchfork-shared'

export const modifiedSchiffPitchforkTool = pitchforkTool(
  'modified-schiff-pitchfork',
  'Modified Schiff Pitchfork',
  '<g opacity="0.8" stroke-dasharray="1.8 2.2" stroke-linecap="butt"><path d="M7.5 12.5H9.5"/></g><path d="M9.5 12.5H20.5M12.5 5.5V19.5M12.5 5.5H20.5M12.5 19.5H20.5"/><circle cx="5.5" cy="12.5" r="2"/><circle cx="9.5" cy="12.5" r="1.2" fill="currentColor" stroke="none"/>',
)
