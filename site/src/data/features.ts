export interface Feature {
  name: string
  text: string
}

export interface FeatureGroup {
  id: 'list' | 'page' | 'files' | 'icons'
  title: string
  features: Feature[]
}

/** Every feature of the extension, with the names of its settings page. The README of the repository describes them in full. */
export const featureGroups: FeatureGroup[] = [
  {
    id: 'list',
    title: 'Pull request list',
    features: [
      { name: 'Status', text: 'An icon before each title shows what the pull request waits on: a work item, an approval, open comments or its build. Hover it for every step.' },
      { name: 'Open comments by author', text: 'Each row shows who wrote the open comments, and how many. Your own count as notes.' },
      { name: 'Comment preview', text: 'Hover the count to read the open comments, with their file, line and age.' },
      { name: 'Filters', text: 'Filter by tags, open comments, conflicts and last update. On Active, it looks at every open pull request and not only the first page.' },
      { name: 'Tabs for your own pull requests', text: 'On Mine, one tab for those with open comments and one for those with conflicts.' },
      { name: 'Assigned to me by open comments', text: 'Waiting for author keeps only the pull requests where a comment is still open.' },
      { name: 'Stacked pull requests', text: 'A tag such as "after !123" marks a pull request that builds on another one.' },
    ],
  },
  {
    id: 'page',
    title: 'Pull request page',
    features: [
      { name: 'Merge order', text: 'Lists the open pull requests to merge before this one, with their reviews and checks.' },
      { name: 'Show active comments first', text: 'Opens the discussion on Active comments when there are any.' },
      { name: 'Fold resolved comments and pushes', text: 'Each resolved comment and each push takes one line. Click it to open it.' },
      { name: 'Waiting on', text: 'The sidebar shows the live status of the pull requests that the author links to, also in other organizations.' },
      { name: 'Time on work items', text: 'Each linked work item shows the time spent and the estimate, such as 3.5h / 8h.' },
      { name: 'Prompt menu', text: 'Copy prompt gives your coding agent the errors of a failing build, the open comments, the files in conflict, or a review to do.' },
      { name: 'Prompt for one comment', text: 'A copy button on each open comment.' },
      { name: 'Copy the target branch', text: 'A copy button next to the target branch in the header.' },
      { name: 'Close bot summaries', text: 'Closes the summary comments of review bots, with an undo. At first it does so only on your own pull requests.' },
    ],
  },
  {
    id: 'files',
    title: 'Files tab',
    features: [
      { name: 'Browse the whole repository', text: 'Switch the tree from Changes to Repository to open any file, and search them by name or path.' },
      { name: 'Blame on click', text: 'Click a line to see who last changed it, when, and in which pull request.' },
      { name: 'Hide tests', text: 'One button takes the test files out of the tree. The patterns are yours to edit.' },
      { name: 'Changes from other pull requests', text: 'Marks the files and lines that came from another open pull request.' },
      { name: 'Only my changes', text: 'Hides the files that came from those other pull requests.' },
      { name: 'New files in blue', text: 'The tree shows the name of a new file in blue.' },
    ],
  },
  {
    id: 'icons',
    title: 'Files and folders',
    features: [{ name: 'Material icons', text: 'Files and folders show the icon of their type, in pull requests, commits and Repos.' }],
  },
]
