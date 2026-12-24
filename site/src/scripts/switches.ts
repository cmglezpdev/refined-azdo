import { mount, reducedMotion } from '@/scripts/films'

const isOn = (button: Element) => button.getAttribute('aria-checked') === 'true'
const turn = (button: Element, on: boolean) => button.setAttribute('aria-checked', String(on))

/** The attributes that belong to the scene. A film sets all the others. */
const OWN = /^(film|stock|astro)/

/**
 * Joins the switch of a demo with its scene. With motion it starts off, and turns itself on once when its scene is on
 * screen. The first one does not wait for that, because on a phone its scene can be under the fold.
 */
function wire(demo: HTMLElement): void {
  const button = demo.querySelector('[role="switch"]')!
  const scene = demo.querySelector<HTMLElement>('.az')!
  const player = scene.dataset.film ? mount(scene) : undefined
  let visible = false
  let waiting = !reducedMotion.matches

  const flip = (on: boolean) => {
    turn(button, on)
    demo.toggleAttribute('data-off', !on)
    scene.toggleAttribute('data-stock', !on)
    if (on) return visible && player?.play()
    player?.pause()
    scene.querySelector('.cursor')!.classList.remove('shown')
    for (const key of Object.keys(scene.dataset)) if (!OWN.test(key)) delete scene.dataset[key]
  }

  const turnOnSoon = () => setTimeout(() => waiting && ((waiting = false), flip(true)), 1000)

  if (waiting) flip(false)
  if ('hero' in demo.dataset) {
    demo.dataset.wired = ''
    turnOnSoon()
  }
  button.addEventListener('click', () => {
    waiting = false
    flip(!isOn(button))
  })
  new IntersectionObserver(
    ([entry]) => {
      visible = entry!.isIntersecting
      if (!visible) return player?.pause()
      if (isOn(button)) return player?.play()
      if (waiting) turnOnSoon()
    },
    { threshold: 0.4 },
  ).observe(demo.querySelector('.shot')!)
}

function wireSettings(panel: HTMLElement): void {
  const master = panel.querySelector('[data-master]')!
  const switches = [...panel.querySelectorAll('[data-feature] [role="switch"]')]
  const update = () => {
    const count = switches.filter(isOn).length
    panel.querySelector('[data-count]')!.textContent = String(count)
    turn(master, count > 0)
    panel.toggleAttribute('data-off', count === 0)
  }
  for (const button of switches)
    button.addEventListener('click', () => {
      turn(button, !isOn(button))
      update()
    })
  master.addEventListener('click', () => {
    const on = !isOn(master)
    for (const button of switches) turn(button, on)
    update()
  })
}

for (const demo of document.querySelectorAll<HTMLElement>('[data-demo]')) wire(demo)
for (const panel of document.querySelectorAll<HTMLElement>('[data-settings]')) wireSettings(panel)
