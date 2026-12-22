# Chrome Web Store listing

The texts to paste into the Chrome Web Store developer dashboard. The images are in `images/`. To take them again after the UI changes, run `pnpm store-images`.

## Store listing tab

### Name

Refined AzDO

### Summary

At most 132 characters.

```text
See what each Azure DevOps pull request waits on, the order to merge them, blame on click, and every file in the repository.
```

### Category

Developer Tools

### Language

English

### Description

The store shows this field as plain text, so it has no markdown.

```text
Refined AzDO improves the pull request and file pages of Azure DevOps. It runs on dev.azure.com and *.visualstudio.com, and nowhere else.

Every feature is on at first. Click the extension's icon to open its settings, where each feature has its own switch.

PULL REQUEST LIST

- Status. An icon before each title shows what the pull request waits on, such as a work item, an approval, open comments or its build. Hover it to read every step in order, and the stages of a running build.
- Open comments by author. Each row shows who wrote the open comments and how many each person has. Your own comments count as notes.
- Comment preview. Hover the count to read the open comments, grouped by author, with their file, line and age.
- Filters. The filter bar gets four more fields, for tags, open comments from other people, conflicts and last update. On Active, a filter looks at every open pull request, not only the first page.
- Tabs for your own pull requests. On Mine, your section gets a tab for those with open comments from other people, and one for those with conflicts.
- Stacked pull requests. "after !123" marks a pull request that builds on !123. Hover it to see how many commits the branch is behind.

PULL REQUEST PAGE

- Merge order. Under the header, it lists the open pull requests to merge before this one, in order, with their reviews and required checks.
- Waiting on. A section in the sidebar shows the live status of every pull request that the author links to. They can be in another organization.
- Fold resolved comments and pushes. Each resolved comment is one line with its file, and each push is one line with the titles of its commits. Active comments stay in full.
- Active comments first. The discussion opens on the active comments.
- Time on work items. Each linked work item shows the time spent and the estimate, such as 3.5h / 8h.
- Copy the target branch. A copy button sits next to the target branch in the header.
- Close bot summaries. It closes a review bot's summary comments, with an undo. It never closes a finding.
- Prompts. Buttons copy a failing build's errors, the active comments, the conflicts or a single comment, ready to paste into a coding agent.

FILES TAB

- Browse the whole repository. Switch the tree from Changes to Repository to see every file. Files that the pull request did not change open in a viewer.
- Search all files. Find any file by part of its name or path.
- Blame on click. Click a line to see who last changed it, when, and in which pull request. Blame follows moved files.
- Changes from other pull requests. When another open pull request is merged into yours, its files carry its number and its lines are marked.
- Only my changes. It hides the files that came from those other pull requests.
- Hide tests. It hides test files from the tree. You can edit the patterns.

FILE AND FOLDER ICONS

- Material icons. Files and folders show their Material Icon Theme icon in Repos, and in the changed files of pull requests, commits and branch comparisons.

PRIVACY

The extension talks only to Azure DevOps, with your browser's own session. It has no server and no tracking. Your settings stay in your browser's sync storage. If you add a read-only token for another organization, it stays in this browser and goes only to that organization.

Open source under the MIT license: https://github.com/cmglezpdev/refined-azdo

Not affiliated with Microsoft.
```

### Screenshots

Upload them in this order. Each is 1280x800.

| File | Caption |
| --- | --- |
| `images/pr-list.png` | See what each pull request waits on, and who left the open comments. |
| `images/pr-page.png` | Know which pull requests to merge first, and copy a prompt for your coding agent. |
| `images/pr-feed.png` | Resolved comments and pushes fold into single lines, and linked pull requests show their live status. |
| `images/files.png` | Browse and search every file in the repository, with Material icons. |
| `images/blame.png` | Click a line to see who last changed it, when, and why. |

### Promo tiles

| File | Size | Field |
| --- | --- | --- |
| `images/promo-small.png` | 440x280 | Small promo tile |
| `images/promo-marquee.png` | 1400x560 | Marquee promo tile |

## Privacy practices tab

### Single purpose

```text
Refined AzDO improves the pull request and file pages of Azure DevOps. It adds information and controls to those pages, such as pull request status, merge order, blame and a whole-repository file tree.
```

### Permission justifications

storage:

```text
Keeps the user's settings in sync storage. In local storage it keeps the commits of open pull requests between page loads, the pull requests that the user hid in the Waiting on section, and the latest release that the update check found.
```

alarms:

```text
Used only by the update check of copies installed from a GitHub release zip. An alarm asks GitHub for the latest release every few hours, so the icon can show NEW. Copies installed from the Chrome Web Store do not use it.
```

Host permissions (https://dev.azure.com/* and https://*.visualstudio.com/*):

```text
The extension changes the Azure DevOps pages on these hosts, and reads pull requests, comments, commits, builds and work items from the Azure DevOps API with the user's own session. The Waiting on section reads pull requests from other organizations on these hosts, which a page cannot do because of CORS. It uses the user's session there, or a read-only token that the user saved for that organization. It runs on no other site.
```

### Remote code

No, I am not using remote code.

### Data usage

Check no data types. The extension collects no user data. It sends nothing to the developer or to third parties.

Check all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

### Privacy policy URL

```text
https://github.com/cmglezpdev/refined-azdo/blob/main/PRIVACY.md
```
