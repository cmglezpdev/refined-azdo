import { useRef, useState, type KeyboardEvent } from 'react'
import { Slot } from '@/app/dom'
import { HoverCard } from '@/features/pr-list/HoverCard'

const ARROWS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }

interface TabInfo {
  id: string
  label: string
  hint?: string
  count: number
}

interface SectionTabsProps {
  /** The native title of the section. The tabs go under it. */
  title: Element
  hasMore: boolean
  tabs: TabInfo[]
  selected: string | undefined
  onSelect: (id: string) => void
}

/** The same markup as the tabs that Azure DevOps gives "Assigned to me". */
export function SectionTabs({ title, hasMore, tabs, selected, onSelect }: SectionTabsProps) {
  const ref = useRef<HTMLDivElement>(null)
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      return onSelect(tabs[index]!.id)
    }
    const step = ARROWS[event.key]
    if (!step) return
    event.preventDefault()
    ref.current!.querySelectorAll<HTMLElement>('[role=tab]')[(index + step + tabs.length) % tabs.length]!.focus()
  }
  return (
    <Slot anchor={title} place="after" className={`azx-section-tabs ${hasMore ? 'azx-has-more' : ''}`}>
      <div className="body-m bolt-tabbar flex-row flex-center flex-noshrink bolt-tabbar-grey">
        <div ref={ref} role="tablist" className="bolt-tabbar-tabs flex-grow flex-noshrink bolt-tabs flex-row tall">
          {tabs.map((tab, index) => (
            <Tab key={tab.id} tab={tab} isSelected={tab.id === selected} onSelect={onSelect} onKeyDown={(event) => onKeyDown(event, index)} />
          ))}
        </div>
      </div>
    </Slot>
  )
}

interface TabProps {
  tab: TabInfo
  isSelected: boolean
  onSelect: (id: string) => void
  onKeyDown: (event: KeyboardEvent) => void
}

function Tab({ tab: { id, label, hint, count }, isSelected, onSelect, onKeyDown }: TabProps) {
  const [element, setElement] = useState<HTMLElement | null>(null)
  return (
    <>
      <div
        ref={setElement}
        role="tab"
        aria-selected={isSelected}
        aria-description={hint}
        tabIndex={isSelected ? 0 : -1}
        className={`bolt-tab focus-treatment flex-noshrink ${isSelected ? 'selected' : ''}`}
        onClick={() => onSelect(id)}
        onKeyDown={onKeyDown}
      >
        <span className="bolt-tab-inner-container">
          <span className="bolt-tab-text" data-content={label}>
            {label}
          </span>
          <div className="bolt-tab-badge bolt-pill flex-row flex-center standard compact count">
            <div className="bolt-pill-content text-ellipsis">{count}</div>
          </div>
        </span>
      </div>
      {element && hint && (
        <HoverCard area={element} source={element} role="tooltip" className="azx-tooltip">
          {hint}
        </HoverCard>
      )}
    </>
  )
}
