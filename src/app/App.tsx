import { QueryClientProvider } from '@tanstack/react-query'
import { Component, type ReactNode } from 'react'
import { queryClient } from '@/azdo/queries'
import { AutoClose } from '@/features/auto-close/AutoClose'
import { Blame } from '@/features/blame/Blame'
import { StockIcons } from '@/features/file-icons/StockIcons'
import { PrFiles } from '@/features/pr-files/PrFiles'
import { PrFilters } from '@/features/pr-filters/PrFilters'
import { PrList } from '@/features/pr-list/PrList'
import { PrPage } from '@/features/pr-page/PrPage'
import { WaitingOn } from '@/features/waiting-on/WaitingOn'
import { WorkItemTimes } from '@/features/work-items/WorkItemTimes'
import { FoldedFeed } from '@/features/folded-feed/FoldedFeed'
import { parseRoute, repoUrl, type Route } from './route'
import type { Settings } from './settings'
import { ToastProvider } from './toast'
import { UpdatedToast } from './updatedToast'
import { useSettings } from './useSettings'

export type PrRoute = Extract<Route, { kind: 'pr' }>

export function App({ href }: { href: string }) {
  const settings = useSettings()
  if (!settings) return null
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <Contained>
          <UpdatedToast />
        </Contained>
        {settings.materialIcons && (
          <Contained>
            <StockIcons />
          </Contained>
        )}
        <Features route={parseRoute(href)} settings={settings} />
      </ToastProvider>
    </QueryClientProvider>
  )
}

/** Keeps a crash in one feature from taking the others off the page. */
class Contained extends Component<{ children: ReactNode }> {
  override state = { crashed: false }
  static getDerivedStateFromError = () => ({ crashed: true })
  override render() {
    return this.state.crashed ? null : this.props.children
  }
}

function Features({ route, settings }: { route: Route; settings: Settings }) {
  switch (route.kind) {
    case 'pr-list':
      return (
        <>
          <Contained>
            <AutoClose repoRef={route.repoRef} prId={null} settings={settings} />
          </Contained>
          <Contained>
            <PrList repoRef={route.repoRef} settings={settings} />
          </Contained>
          {/* Filters draw every row, and these tabs go back years. */}
          {(settings.prFilters || settings.sectionTabs || settings.reviewTabs) && route.tab !== 'completed' && route.tab !== 'abandoned' && (
            <Contained key={`filters-${repoUrl(route.repoRef)}`}>
              <PrFilters repoRef={route.repoRef} settings={settings} />
            </Contained>
          )}
        </>
      )
    case 'pr':
      return (
        <>
          <Contained key={`close-${route.prId}`}>
            <AutoClose repoRef={route.repoRef} prId={route.prId} settings={settings} />
          </Contained>
          <Contained key={`page-${route.prId}`}>
            <PrPage route={route} settings={settings} />
          </Contained>
          {route.tab === 'overview' && settings.waitingOn && (
            <Contained key={`waiting-${route.prId}`}>
              <WaitingOn route={route} />
            </Contained>
          )}
          {route.tab === 'overview' && settings.workItemTime && (
            <Contained key={`work-items-${route.prId}`}>
              <WorkItemTimes route={route} />
            </Contained>
          )}
          {route.tab === 'overview' && settings.foldFeed && (
            <Contained key={`feed-${route.prId}`}>
              <FoldedFeed route={route} settings={settings} />
            </Contained>
          )}
          {route.tab === 'files' && (
            <>
              <Contained key={`files-${route.prId}`}>
                <PrFiles route={route} settings={settings} />
              </Contained>
              <Contained key={`blame-${route.prId}`}>
                <Blame route={route} settings={settings} />
              </Contained>
            </>
          )}
        </>
      )
    case 'other':
      return null
  }
}
