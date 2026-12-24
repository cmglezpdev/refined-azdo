/** The `data-*` attributes of a scene. The CSS of the mocks does the rest. `near` moves the closer area of a phone. */
type State = Record<string, string>

interface Actor {
  /** Changes some attributes. An empty text removes one. */
  set(state: State): void
  wait(ms: number): Promise<void>
  /** Moves the pointer to an element and marks it as hovered. */
  point(selector: string): Promise<void>
  click(): Promise<void>
  type(selector: string, text: string): Promise<void>
}

interface Film {
  /** The frame that says the most, shown when the visitor asked for less motion. */
  still: State
  play(actor: Actor): Promise<void>
}

const films = {
  status: {
    still: { card: 'status' },
    async play({ set, wait, point }) {
      await wait(700)
      await point('[data-id="412"] .status')
      set({ card: 'status' })
      await wait(2000)
      set({ build: 'deploy' })
      await wait(1800)
      set({ build: 'ready' })
      await wait(2600)
    },
  },
  comments: {
    still: { card: 'comments', near: 'yes' },
    async play({ set, wait, point }) {
      await wait(900)
      set({ near: 'yes' })
      await point('[data-id="409"] .authors')
      set({ card: 'comments' })
      await wait(4200)
    },
  },
  stack: {
    still: { card: 'stack' },
    async play({ set, wait, point }) {
      await wait(800)
      await point('[data-id="415"] .pill')
      set({ card: 'stack' })
      await wait(3600)
    },
  },
  order: {
    still: {},
    async play({ set, wait }) {
      await wait(2600)
      set({ merged: '1' })
      await wait(2400)
      set({ merged: '2' })
      await wait(2800)
    },
  },
  prompt: {
    still: { paste: 'yes', near: 'yes' },
    async play({ set, wait, point, click }) {
      await wait(600)
      await point('.copy-prompt')
      await click()
      set({ menu: 'open' })
      await wait(700)
      await point('.prompts .opt')
      await click()
      set({ menu: '', near: 'yes' })
      await wait(600)
      await point('.agent pre')
      await click()
      set({ paste: 'yes' })
      await wait(4200)
    },
  },
  feed: {
    still: { fold: 'yes' },
    async play({ set, wait, point, click }) {
      await wait(1900)
      set({ fold: 'yes' })
      await wait(2300)
      await point('.done[data-n="6"] .bar')
      await click()
      set({ open: 'push' })
      await wait(2600)
    },
  },
  waiting: {
    still: {},
    async play({ set, wait }) {
      await wait(2400)
      set({ dep: 'merged' })
      await wait(3000)
    },
  },
  repository: {
    still: { tree: 'repo' },
    async play({ set, wait, point, click, type }) {
      await wait(700)
      await point('.m-repo')
      await click()
      set({ tree: 'repo' })
      await wait(1300)
      await point('.find')
      await click()
      await type('.typed', 'rout')
      set({ tree: 'search' })
      await wait(600)
      await point('[data-here="router"]')
      await click()
      set({ file: 'router' })
      await wait(3000)
    },
  },
  tests: {
    still: { tests: 'hidden' },
    async play({ set, wait, point, click }) {
      await wait(900)
      set({ near: 'yes' })
      await point('.hide-tests')
      await click()
      set({ tests: 'hidden' })
      await wait(700)
      set({ near: '' })
      await wait(3000)
    },
  },
  blame: {
    still: { blame: 'card', near: 'yes' },
    async play({ set, wait, point, click }) {
      await wait(600)
      await point('.blamed code')
      await click()
      set({ blame: 'note' })
      await wait(500)
      set({ near: 'yes' })
      await wait(900)
      await point('.blame')
      set({ blame: 'card' })
      await wait(3400)
    },
  },
} satisfies Record<string, Film>

export type FilmName = keyof typeof films

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

const FILM_KEYS = ['near', 'card', 'build', 'menu', 'paste', 'merged', 'fold', 'open', 'dep', 'tree', 'file', 'tests', 'blame']

export interface Player {
  /** Plays from the start and repeats until `pause`. */
  play(): void
  /** Stops and keeps the current frame. */
  pause(): void
  /** Stops and shows the frame that says the most. */
  still(): void
}

/** The player of a scene that has a film. */
export function mount(root: HTMLElement): Player {
  const film = root.dataset.film as FilmName
  const { still, play } = films[film]
  const cursor = root.querySelector<HTMLElement>(':scope > .cursor')!
  let run: AbortController | null = null

  const set = (state: State) => {
    for (const [key, value] of Object.entries(state)) {
      if (value) root.dataset[key] = value
      else delete root.dataset[key]
    }
  }
  const hover = (element?: Element | null) => {
    for (const old of root.querySelectorAll('.hover')) old.classList.remove('hover')
    element?.classList.add('hover')
  }
  const reset = (state: State = {}) => {
    set(Object.fromEntries(FILM_KEYS.map((key) => [key, ''])))
    set(state)
    hover()
    cursor.classList.remove('shown')
    for (const typed of root.querySelectorAll('.typed')) typed.textContent = ''
  }

  const actorFor = (signal: AbortSignal): Actor => {
    const wait = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason)
        const timer = setTimeout(resolve, ms)
        signal.addEventListener('abort', () => (clearTimeout(timer), reject(signal.reason)), { once: true })
      })
    return {
      set,
      wait,
      async point(selector) {
        const target = root.querySelector(selector)
        if (!target) throw new Error(`The film "${film}" points at ${selector}, which this scene does not have.`)
        const scene = root.getBoundingClientRect()
        const box = target.getBoundingClientRect()
        const scale = scene.width / root.offsetWidth || 1
        const x = (box.left - scene.left + Math.min(box.width / 2, 120 * scale)) / scale
        const y = (box.top - scene.top + Math.min(box.height / 2, 60 * scale)) / scale
        if (!cursor.classList.contains('shown')) {
          cursor.style.transitionDuration = '0s'
          cursor.style.translate = `${x + 90}px ${y + 110}px`
          void cursor.getBoundingClientRect()
          cursor.style.transitionDuration = ''
          cursor.classList.add('shown')
        }
        cursor.style.translate = `${x}px ${y}px`
        await wait(720)
        hover(target.matches('.status, .authors, .opt, .btn, .leaf, .bar') ? target : null)
      },
      async click() {
        cursor.classList.add('down')
        await wait(130)
        cursor.classList.remove('down')
        await wait(120)
      },
      async type(selector, text) {
        const target = root.querySelector(selector)!
        for (let length = 1; length <= text.length; length++) {
          target.textContent = text.slice(0, length)
          await wait(110)
        }
      },
    }
  }

  const player: Player = {
    play() {
      if (run) return
      if (reducedMotion.matches) return player.still()
      const { signal } = (run = new AbortController())
      const actor = actorFor(signal)
      const loop = async () => {
        while (!signal.aborted) {
          reset()
          await play(actor)
          cursor.classList.remove('shown')
          await actor.wait(300)
        }
      }
      loop().catch((error: unknown) => {
        if (!signal.aborted) console.error(error)
      })
    },
    pause() {
      run?.abort()
      run = null
    },
    still() {
      player.pause()
      reset(still)
    },
  }
  reset(reducedMotion.matches ? still : {})
  return player
}
