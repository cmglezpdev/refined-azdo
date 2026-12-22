interface FeatureGroup<Key extends string> {
  title: string
  features: readonly {
    key: Key
    label: string
    hint: string
    /** The settings page shows this one only while the other is on. */
    needs?: Key
    /** Only for a copy from GitHub. The settings page of a copy from the Chrome Web Store leaves it out. */
    githubOnly?: true
  }[]
}

const GROUPS = [
  {
    title: 'Pull request list',
    features: [
      { key: 'commentAuthors', label: 'Open comments by author', hint: 'Each row shows who wrote the open comments, and how many.' },
      { key: 'commentPreview', label: 'Comment preview', hint: 'Hover the count to read the open comments.', needs: 'commentAuthors' },
      { key: 'prFilters', label: 'Filters', hint: 'More fields in the filter bar, for tags, open comments, conflicts and last update.' },
      { key: 'sectionTabs', label: 'Tabs for your own pull requests', hint: 'One for open comments and one for conflicts, with their counts.' },
      {
        key: 'reviewTabs',
        label: 'Assigned to me by open comments',
        hint: 'Waiting for author keeps only the pull requests with an open comment. The rest go back to Active.',
      },
      { key: 'stackPills', label: 'Stacked pull requests', hint: 'Shows "after !123" on a pull request that builds on !123.' },
      {
        key: 'prStatus',
        label: 'Status',
        hint: 'An icon before the title for the step that each pull request waits on, such as the step its build runs. Hover it to read it, with every step.',
      },
    ],
  },
  {
    title: 'Pull request page',
    features: [
      { key: 'openActiveComments', label: 'Show active comments first', hint: 'Opens the overview with the comment filter on Active comments.' },
      { key: 'foldFeed', label: 'Fold resolved comments and pushes', hint: 'Shows each one as a single line, and neighbouring comments as one bar. A click opens them.' },
      { key: 'copyTarget', label: 'Copy the target branch', hint: 'A copy button next to the target branch in the header.' },
      { key: 'mergeOrder', label: 'Merge order', hint: 'Says which open pull requests to merge before this one, and how close each is to its merge.' },
      { key: 'waitingOn', label: 'Waiting on', hint: 'A section in the sidebar with the live status of the pull requests that the author links to.' },
      { key: 'workItemTime', label: 'Time on work items', hint: 'Each linked work item shows the time spent and the estimate, in place of its last update.' },
      { key: 'promptMenu', label: 'Prompt menu', hint: 'A Copy prompt button in the header, for a failing build, the open comments, the conflicts and reviewing the pull request.' },
      { key: 'commentPrompts', label: 'Prompt for one comment', hint: 'A copy button on each open comment.' },
    ],
  },
  {
    title: 'Files tab',
    features: [
      { key: 'repositoryTree', label: 'Browse the whole repository', hint: 'Switch the tree to every file, and search them by name or path.' },
      { key: 'hideTestsButton', label: 'Hide tests', hint: 'A button that hides the tests from the tree.' },
      { key: 'otherPrChanges', label: 'Changes from other pull requests', hint: 'Marks the files and lines that came from another open pull request.' },
      { key: 'onlyMyChangesButton', label: 'Only my changes', hint: 'A button that hides the files that came from other pull requests.' },
      { key: 'colorNewFiles', label: 'New files in blue', hint: 'The tree shows the name of a new file in blue, in place of the + tag that takes room from it.' },
      { key: 'blame', label: 'Blame on click', hint: 'Click a line to see who last changed it, when, and in which pull request.' },
    ],
  },
  {
    title: 'Icons',
    features: [{ key: 'materialIcons', label: 'Material icons', hint: 'Files and folders show the icon of their type, also in Repos and in commits.' }],
  },
  {
    title: 'Extension',
    features: [
      {
        key: 'updateCheck',
        label: 'New versions',
        hint: 'Asks GitHub for the latest release every few hours, and marks the icon when there is a new one.',
        githubOnly: true,
      },
      {
        key: 'orangeIcon',
        label: 'Orange icon',
        hint: 'Tells this copy from GitHub apart from the one in the Chrome Web Store, when both are installed.',
        githubOnly: true,
      },
    ],
  },
] as const satisfies readonly FeatureGroup<string>[]

export type FeatureKey = (typeof GROUPS)[number]['features'][number]['key']

export const FEATURE_GROUPS: readonly FeatureGroup<FeatureKey>[] = GROUPS
