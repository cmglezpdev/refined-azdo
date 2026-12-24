/** The shapes of the extension's own status icons, copied from `src/features/pr-list/PrStatus.tsx`. */
const CIRCLE = '<circle cx="8" cy="8" r="6"/>'

export const STATUS = {
  openComments: '<path d="M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z"/>',
  needsApproval: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4"/>',
  building: '<circle cx="8" cy="8" r="6" opacity=".3"/><path class="spin" d="M8 2a6 6 0 0 1 6 6"/>',
  buildFailed: `${CIRCLE}<path d="M5.8 5.8l4.4 4.4m0-4.4l-4.4 4.4"/>`,
  conflicts: '<circle cx="4.5" cy="3.8" r="1.5"/><circle cx="4.5" cy="12.2" r="1.5"/><circle cx="11.5" cy="8" r="1.5"/><path d="M4.5 5.3v5.4M4.5 5.3c0 2.2 2 2.7 5.5 2.7"/>',
  ready: `${CIRCLE}<path d="M5.4 8.2l1.8 1.8 3.4-3.6"/>`,
}

/** The small icons of the steps in the status card. */
export const TONE = {
  good: '<path d="M3.5 8.5l3 3 6-6.5"/>',
  bad: '<path d="M4.5 4.5l7 7m0-7l-7 7"/>',
  running: '<circle cx="8" cy="8" r="5.5"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor"/>',
  pending: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.5l2 1.5"/>',
  neutral: '<circle cx="8" cy="8" r="5.5"/>',
}

/** Generic line icons, drawn for this page. */
export const LINE = {
  branch: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5" r="1.5"/><path d="M4.5 5v6M11.5 6.5c0 2.5-3 2.5-7 3.5"/>',
  chat: '<path d="M2.5 4.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H7L4.5 13v-2.5a2 2 0 0 1-2-2z"/>',
  note: '<path d="M2.5 2.5h11v7l-4 4h-7zM13.5 9.5h-4v4M5 5.5h6M5 8h3"/>',
  down: '<path d="M3 5.5l5 5 5-5"/>',
  right: '<path d="M5.5 3l5 5-5 5"/>',
  close: '<path d="M3.5 3.5l9 9m0-9l-9 9"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3 3"/>',
  copy: '<rect x="5" y="2" width="7.5" height="9.5" rx="1"/><path d="M10.5 11.5V14H3.5V4.5H5"/>',
  filter: '<path d="M2 4h12M4.5 8h7M6.5 12h3"/>',
  flask: '<path d="M6 2h4M6.8 2v4.5L3.5 13a.7.7 0 0 0 .6 1h7.8a.7.7 0 0 0 .6-1L9.2 6.5V2M5 10.5h6"/>',
  file: '<path d="M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3"/>',
  folder: '<path d="M1.5 3.5h4.5l1.5 2h7v8h-13z"/>',
  check: '<path d="M2.5 8.5l3.5 3.5 7.5-8"/>',
  clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
}

export type StatusName = keyof typeof STATUS
export type ToneName = keyof typeof TONE
export type LineName = keyof typeof LINE

/** The color that each status has in the extension. */
export const STATUS_TONE: Record<StatusName, ToneName> = {
  openComments: 'bad',
  needsApproval: 'pending',
  building: 'running',
  buildFailed: 'bad',
  conflicts: 'bad',
  ready: 'good',
}
