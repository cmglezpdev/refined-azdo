/** Invented people. The same ones are in the images of the Chrome Web Store. */
export const people = {
  alex: { name: 'Alex Kim', initials: 'AK', color: '#0b6a0b' },
  priya: { name: 'Priya Shah', initials: 'PS', color: '#986f0b' },
  kenji: { name: 'Kenji Mori', initials: 'KM', color: '#750b1c' },
  ana: { name: 'Ana Ruiz', initials: 'AR', color: '#c239b3' },
  bo: { name: 'Bo Lind', initials: 'BL', color: '#8e3fb0' },
  mia: { name: 'Mia Stone', initials: 'MS', color: '#0f6b45' },
  copilot: { name: 'copilot', initials: 'C', color: '#4f6bed' },
}
export type Person = keyof typeof people
