/** The API_PROVIDER_KEY picker's words in English (setLocale replaces any of them; their names start with provider…). */
export const ENGLISH = {
  providerButton: 'Data provider key',
  providerHeading: 'Data provider key',
  providerSelect: 'Data provider',
  providerShow: 'Show',
  providerHide: 'Hide',
  providerShowField: 'Show {field}',
  providerHideField: 'Hide {field}',
  providerKeep: 'Keep the key',
  providerLocal: 'Remember on this device',
  providerSession: 'This session only',
  providerSave: 'Save',
  providerRemove: 'Remove',
  providerFill: 'Fill in {field}.',
  providerSavedLocal: 'Saved on this device.',
  providerSavedSession: 'Saved for this session.',
  providerSaveBlocked: 'This browser did not let the key be saved (its storage is blocked). Nothing was kept.',
  providerRemoved: 'Removed. No key is kept in this browser.',
  providerRemoveBlocked: 'This browser did not let the key be removed (its storage is blocked).',
  providerPrivate: 'Your API_PROVIDER_KEY stays in this browser: the chart never sends it anywhere.',
  providerNoFields: '{provider} needs no API_PROVIDER_KEY.',
  providerNone: 'No data providers are listed.',
  providerClose: 'Close',
}

export type Words = { [K in keyof typeof ENGLISH]?: string }
