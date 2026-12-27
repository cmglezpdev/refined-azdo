# Refined AzDO

A browser extension that improves the pull request and file pages of Azure DevOps, in the spirit of Refined GitHub. It works on `dev.azure.com` and `*.visualstudio.com`, in Brave, Chrome, Edge and other Chromium browsers.

It is not affiliated with Microsoft.

## Features

Every feature is on at first. You can turn each one off in the [settings](#settings).

### Pull request list

| Feature | Description |
| --- | --- |
| **Open comments by author** | Each row shows who wrote the open comments and how many each person has. Your own comments count as notes, so you can tell a reminder from a review. |
| **Comment preview** | Hover the count to read the open comments, grouped by author. Each one shows its file, line and age, and links to its thread. |
| **Filters** | Four more fields in the filter bar of **Mine** and **Active**: tags, open comments from other people, conflicts and last update. On **Active** a filter looks at every open pull request, not only the first page. It stays on when you open a pull request and come back. |
| **Tabs for your own pull requests** | On **Mine**, your section gets tabs for the ones with open comments from other people and the ones with conflicts, with their counts. |
| **Assigned to me by open comments** | On **Mine**, **Waiting for author** in **Assigned to me** keeps only the pull requests where you voted Waiting for author and a comment is still open. When the author resolves every comment, the pull request moves to **Active**. Your vote stays as it is. Hover a tab to read what it holds. |
| **Stacked pull requests** | `after !123` means the pull request builds on !123. Hover it to see how many commits the branch is behind. |
| **Status** | An icon before the title shows what the pull request waits on: a work item, an approval, open comments, or its build. Its shape says which step, and its color how it stands. Hover it to read the status, every step in order, and the steps of a running build. In the settings, turn off each status you do not want to see. |

### Pull request page

| Feature | Description |
| --- | --- |
| **Active comments first** | Opens the discussion on **Active comments**. It stays on **Show everything** when there are none. |
| **Fold resolved comments and pushes** | Each resolved comment is one line with its file, and neighbours share one bar. Each push is one line with the titles of its commits. Click to open them. Active comments stay in full. |
| **Copy the target branch** | Adds a copy button next to the target branch in the header. |
| **Close bot summaries** | Closes a review bot's "has reviewed your changes" and summary comments, with an undo. It never closes a finding, and never closes again what you reopened. By default it acts only on pull requests you created. |
| **Merge order** | Under the header, says which open pull requests to merge before this one, in order, with their reviews and required checks. A pull request that others build on lists them. |
| **Waiting on** | A section in the sidebar lists the pull requests that this one waits on, with their live status. They can be in another organization. The list is every pull request that the author links to, in the description or in a comment. To change it, edit that text. The X hides one in your browser only, and the **hidden** line at the bottom brings it back. |
| **Time on work items** | Each linked work item in the sidebar shows the time spent and the estimate next to its state, such as `3.5h / 8h`, in place of its last update. Hover it to see what is left. The numbers come from the **Completed Work** and **Original Estimate** fields. If you use a time tracker such as 7pace, set it to fill in **Completed Work**. |
| **Prompt for a failing build** | **Copy prompt** copies the errors of the failing build, ready to paste into a coding agent. |
| **Prompt for the comments** | Copies every active comment from other people with its file, line, replies and link. Each open comment also has its own copy button. |
| **Prompt for the conflicts** | Copies the files in conflict and what each branch did to them. |

### Files tab

| Feature | Description |
| --- | --- |
| **Browse the whole repository** | Switch the tree from **Changes** to **Repository** to see every file. Files that the pull request did not change open in a viewer. |
| **Search all files** | Find any file in the repository by part of its name or path. |
| **Hide tests** | Hides test files from the tree. The patterns are yours to edit. |
| **Changes from other pull requests** | When another open pull request is merged into yours, its files carry its number and its lines are marked. |
| **Only my changes** | Hides the files that came from those other pull requests. |
| **Blame on click** | Click a line to see who last changed it, when, and in which pull request. Orange means over a year ago. Blame follows moved files. |

### File and folder icons

| Feature | Description |
| --- | --- |
| **Material icons** | Files and folders show their [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) icon, the same ones as in Material Icons for GitHub. They are in **Repos > Files** and in the changed files of pull requests, commits and branch comparisons. |

### Extension

| Feature | Description |
| --- | --- |
| **New versions** | When a new release is out, the extension's icon shows **NEW**. Click it, and the settings page says what changed and how to update. |
| **Orange icon** | The copy from GitHub has an orange icon, so you can tell it apart from the copy from the Chrome Web Store when both are installed. You can turn it off in the settings. |

## Install

Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/jibefoecmllkdbgnmodladeepcpbjbfd), and the browser updates it for you. Each new version reaches the store after Google reviews it.

To get each release as soon as it is out, install the copy from GitHub with the steps below. Each release has a zip with the built extension, so you do not need Node.js or a copy of this repository. The settings page says which copy you have. To change the code, see [Contributing](#contributing).

### 1. Download the extension

On macOS or Linux, run this command in a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/cmglezpdev/refined-azdo/main/install.sh | sh
```

On Windows, run this command in PowerShell:

```powershell
irm https://raw.githubusercontent.com/cmglezpdev/refined-azdo/main/install.ps1 | iex
```

The command puts the latest release in a `refined-azdo` folder in your home folder. You can read what it does in [install.sh](install.sh) and [install.ps1](install.ps1).

To download it by hand, get `azdo-browser-extension-<version>-chrome.zip` from the [latest release](https://github.com/cmglezpdev/refined-azdo/releases/latest) and unzip it into a folder. Do not use **Source code (zip)**, because it holds the repository and not the built extension.

### 2. Add it to the browser

1. Open `chrome://extensions`, `brave://extensions` or `edge://extensions`, and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `refined-azdo` folder.
3. Click the extension's icon to open its settings.

Keep the folder. The browser loads the extension from there every time it starts.

### Update

The browser does not update an extension that you added this way. Instead, the extension's icon shows **NEW** when a new release is out, and its settings page shows the version you have.

1. Run the same command again. If you downloaded the zip by hand, replace the contents of the folder with the contents of the new zip.
2. Click **Reload the extension** on the settings page, or the reload arrow on the extension's card. Then reload the Azure DevOps tab.

Use the same folder each time, because the browser gives an unpacked extension its ID from the folder's path. In another folder the extension gets a new ID and starts with empty settings.

## Settings

| Setting | Description | Default |
| --- | --- | --- |
| **Features** | A switch for each feature. A change shows at once in the open tabs. | All on |
| **Test files** | Patterns that **Hide tests** uses. | Common .NET and JavaScript names |
| **Bot names** | Display names of your review bots, one per line. | `Cursor` |
| **Close bot summary comments** | Only on your pull requests, on every one you open, or off. | Only on yours |
| **Prompts** | Edit, add or remove the prompts that the copy buttons fill in. | One of each kind |
| **Organization tokens** | A read-only token for each other organization, so **Waiting on** shows its pull requests without a sign-in there. | None |

## Privacy

The extension talks to Azure DevOps, with the session of your browser. It has no server and no tracking. Your settings are in the browser's own sync storage.

Every 6 hours, and when you open its settings page, it also asks GitHub for the latest release of this repository. That call has no sign-in and sends nothing from Azure DevOps. To stop it, turn off **New versions** in the settings.

The **Waiting on** section writes nothing to the pull request. What you hide there is saved in this browser only. When a linked pull request is in another organization, the extension reads it from there, with your sign-in to that organization or with the token you saved for it. A token stays in this browser, unencrypted, and goes only to its own organization.

## Status

This is an early version. The browser tests run against live public Azure DevOps projects with nobody signed in. Actions that need an account, such as closing a comment, are tested with simulated responses.

## Contributing

### Build from source

You need [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/cmglezpdev/refined-azdo.git
cd refined-azdo
pnpm install
pnpm build
```

Add the build to the browser as in [Install](#2-add-it-to-the-browser), but choose the `.output/chrome-mv3` folder. In the macOS file dialog, press `Cmd+Shift+.` to see hidden folders. After a new build, click the reload arrow on the extension's card, then reload the Azure DevOps tab.

While you work, use `pnpm dev` instead. It starts a browser with the extension and reloads it on change.

### Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts a browser with the extension and reloads it on change. |
| `pnpm build` | Builds the extension in `.output/chrome-mv3`. |
| `pnpm typecheck` | Checks the types. |
| `pnpm test` | Runs the unit tests. |
| `pnpm e2e` | Builds the extension and runs the browser tests. |
| `pnpm zip` | Builds the same zip as a release, in `.output`. |

`pnpm typecheck` and `pnpm test` also check the rules of the code: `src/domain/tsconfig.json` keeps the domain pure, and `src/conventions.test.ts` checks the rest.

### Open a pull request

1. Run `pnpm typecheck`, `pnpm test` and `pnpm e2e`. CI does not run the browser tests. Before your first `pnpm e2e`, run `pnpm exec playwright install chromium`.
2. Start the pull request's title with one of the prefixes in [Releases](#releases). If the pull request has only one commit, give that commit the same prefix, because GitHub then uses its subject for the commit on `main`.

### Releases

The commits on `main` decide the next version and its changelog:

| Commit | Next version after 0.1.0 | In `CHANGELOG.md` |
| --- | --- | --- |
| `fix:` or `perf:` | 0.1.1 | Yes |
| `feat:` | 0.2.0 | Yes |
| Breaking, such as `feat!:` | 0.2.0. After 1.0.0 it is 2.0.0. | Yes |
| `docs:`, `chore:`, `refactor:`, `test:` or `ci:` | No new version | No |

1. After each push to `main`, the Release workflow opens or updates a pull request named `chore(main): release <version>`. It holds the new version and the changelog.
2. Merge that pull request when you want to release. The workflow then tags the version and publishes a GitHub Release with the notes and the zip.

Merge your other pull requests with **Squash and merge**, so each one is one line in the changelog. With a merge commit, the changelog lists the pull request's title a second time, and it misses commits that are older than the last release.

Never edit the version in `package.json` or `CHANGELOG.md` by hand. The workflow writes both.

## License

[MIT](LICENSE)

The file and folder icons come from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), also under the MIT license.
