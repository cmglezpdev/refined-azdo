# Privacy policy

Refined AzDO collects no personal data and sends nothing to its developer or to any third party.

## What it reads

The extension runs only on `dev.azure.com` and `*.visualstudio.com`. To show its features, it reads pull requests, comments, commits, files, builds and work items from the Azure DevOps REST API, with the session you are already signed in with. These requests go from your browser to Azure DevOps and nowhere else. The extension writes to Azure DevOps only when a feature does so on your behalf, such as closing a review bot's summary comment, which you can undo.

## What it stores

- Your settings, in your browser's synced extension storage, so they follow your browser profile.
- The commits of open pull requests and the pull requests you hid, in your browser's local extension storage, so pages load faster. Old entries are dropped.

Nothing of this leaves your browser, except that your browser syncs the settings with your own account.

## Other requests

A copy installed from a release zip, and not from a store, asks the GitHub API once every few hours for the latest release of this extension. That request carries no data about you or your Azure DevOps. You can turn it off in the settings. A copy installed from a store makes no such request.

## No tracking

The extension has no analytics, no ads and no remote code, and it does not sell or share data.

## Contact

Open an issue at https://github.com/cmglezpdev/refined-azdo/issues.
