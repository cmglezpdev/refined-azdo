# Changelog

## [0.5.0](https://github.com/cmglezpdev/refined-azdo/compare/v0.4.0...v0.5.0) (2026-12-27)


### Features

* **updates:** check for a new version from the settings page, and show what each version brought ([#32](https://github.com/cmglezpdev/refined-azdo/issues/32)) ([394f317](https://github.com/cmglezpdev/refined-azdo/commit/394f317ee8c01d9b2c4dcd5fe5355a9963e07fa3))

## [0.4.0](https://github.com/cmglezpdev/refined-azdo/compare/v0.3.1...v0.4.0) (2026-12-22)


### Features

* **pr-list:** sort Assigned to me by open comments ([#27](https://github.com/cmglezpdev/refined-azdo/issues/27)) ([e496b48](https://github.com/cmglezpdev/refined-azdo/commit/e496b48c7057f68613cd5dfee1e4f2652f2f4d10))
* **settings:** an orange icon and the settings page tell the copy from GitHub apart from the store one ([#26](https://github.com/cmglezpdev/refined-azdo/issues/26)) ([3a9c6fe](https://github.com/cmglezpdev/refined-azdo/commit/3a9c6fea7d486ef19660e0378caf7b9a891ff7e1))
* **waiting-on:** show the status of pull requests in other organizations with a saved read-only token ([#13](https://github.com/cmglezpdev/refined-azdo/issues/13)) ([699375b](https://github.com/cmglezpdev/refined-azdo/commit/699375b7ddff4e7d0f09509c6f17abeb46901aa5))

## [0.3.1](https://github.com/cmglezpdev/refined-azdo/compare/v0.3.0...v0.3.1) (2026-12-18)


### Bug Fixes

* **updates:** a copy from the Chrome Web Store leaves its updates to the store ([#21](https://github.com/cmglezpdev/refined-azdo/issues/21)) ([dd7cac8](https://github.com/cmglezpdev/refined-azdo/commit/dd7cac84cdf0b7c9b1cacfc228b9ff673a0ab7e2))

## [0.3.0](https://github.com/cmglezpdev/refined-azdo/compare/v0.2.0...v0.3.0) (2026-12-17)


### Features

* **pr-list:** the status card lists the required reviewers who still have to approve ([#18](https://github.com/cmglezpdev/refined-azdo/issues/18)) ([4fc9c54](https://github.com/cmglezpdev/refined-azdo/commit/4fc9c545978d18cbf5fdf2ba5c73a49ae4798b55))


### Bug Fixes

* **pr-list:** the status says when a pull request is a draft or has merge conflicts ([#20](https://github.com/cmglezpdev/refined-azdo/issues/20)) ([b69088b](https://github.com/cmglezpdev/refined-azdo/commit/b69088b864b37349cfb56fdfdaf9678ded5610ea))

## [0.2.0](https://github.com/cmglezpdev/refined-azdo/compare/v0.1.0...v0.2.0) (2026-12-17)


### Features

* **pr-files:** new files show their name in blue, in place of the + tag ([#15](https://github.com/cmglezpdev/refined-azdo/issues/15)) ([4d31097](https://github.com/cmglezpdev/refined-azdo/commit/4d3109740b3b1f19f01c3cdaf549ce00fa7d6c4c))
* **pr-list:** an icon before each pull request's title says what it waits on ([#17](https://github.com/cmglezpdev/refined-azdo/issues/17)) ([e9441be](https://github.com/cmglezpdev/refined-azdo/commit/e9441beefb7e0b95bcc1d2421784a05418620886))
* **pr-page:** merge order says which pull requests to merge first, and the change-target button goes away ([#11](https://github.com/cmglezpdev/refined-azdo/issues/11)) ([c37b2e1](https://github.com/cmglezpdev/refined-azdo/commit/c37b2e1e2f191ad566128850e427d9340d066197))
* **prompts:** copy a prompt to review the pull request ([#14](https://github.com/cmglezpdev/refined-azdo/issues/14)) ([0a63d5e](https://github.com/cmglezpdev/refined-azdo/commit/0a63d5ec0746f6224063c21fb8735a327ae5bf2c))
* **updates:** the icon shows when a new version is out ([#16](https://github.com/cmglezpdev/refined-azdo/issues/16)) ([0c51893](https://github.com/cmglezpdev/refined-azdo/commit/0c518936376ce815a93e44fd7f5fc5e87cee3e90))
* **work-items:** show the time spent and the estimate on linked work items ([#8](https://github.com/cmglezpdev/refined-azdo/issues/8)) ([0dfb660](https://github.com/cmglezpdev/refined-azdo/commit/0dfb66059ef071da6477ca0cc9f3a8e4509a96a0))


### Bug Fixes

* **blame:** load the open file's history early, and put the note after the line ([#12](https://github.com/cmglezpdev/refined-azdo/issues/12)) ([9db9264](https://github.com/cmglezpdev/refined-azdo/commit/9db9264e418387f37f9e228b184a2419ec240dd6))

## 0.1.0 (2026-12-14)


### Features

* add target branch, prompt, stack and filter tools to the PR page ([a2b32d1](https://github.com/cmglezpdev/azdo-browser-extension/commit/a2b32d1ac4dbbef409ac7ea6371c0c9297be1cf3))
* answer at once in repositories with many open PRs ([8214b79](https://github.com/cmglezpdev/azdo-browser-extension/commit/8214b79a6a5815965a1c8f43bcf637cfbccb0ee1))
* browse the whole repository and hide test files in the Files tab ([54b10ef](https://github.com/cmglezpdev/azdo-browser-extension/commit/54b10ef1a99eac7f3a84cd60c41fcbe55d9bce78))
* build prompt text from comments and failed builds ([2f1a8f5](https://github.com/cmglezpdev/azdo-browser-extension/commit/2f1a8f56d0ea41238ff2105985a24a68ddb1b021))
* close review bot summaries with an undo ([6050a7b](https://github.com/cmglezpdev/azdo-browser-extension/commit/6050a7b39947cde049ae059f659033e38fc660d5))
* **file-icons:** show Material icons on files and folders ([2d2c6ad](https://github.com/cmglezpdev/azdo-browser-extension/commit/2d2c6adc360330b246950b1a4a1a3b823e51cd2f))
* follow moved files in blame ([fb6efe2](https://github.com/cmglezpdev/azdo-browser-extension/commit/fb6efe2a214a08c67d6cb079afca6f921ab76dda))
* look up Material icons and ship them in the build ([c75c4d3](https://github.com/cmglezpdev/azdo-browser-extension/commit/c75c4d320ff923ec4608c712962b4bdf41554f83))
* **pr-list:** add comment excerpts, ages and direct stack dependencies ([807d9e0](https://github.com/cmglezpdev/azdo-browser-extension/commit/807d9e000a98f144e12d4b16ad5467353883326f))
* **pr-list:** filter by tag, conflicts, open comments and last update ([d9a13d1](https://github.com/cmglezpdev/azdo-browser-extension/commit/d9a13d1fd98d2a36d3102bf80b39b2de6d6b9382))
* **pr-list:** filter by tag, conflicts, open comments and last update ([396fade](https://github.com/cmglezpdev/azdo-browser-extension/commit/396fadeb46d29152dceac5d49b4b066496974b09))
* **pr-list:** show open comments by author and stacked PRs in each row ([0654a8c](https://github.com/cmglezpdev/azdo-browser-extension/commit/0654a8c890f0507816d0738919bbcd75c4b34aa2))
* **pr-page:** add a prompt for the merge conflicts ([dea2415](https://github.com/cmglezpdev/azdo-browser-extension/commit/dea2415d99cd15871cbcec3647687eb6b553660c))
* **pr-page:** fold resolved comments and pushes on the overview ([#4](https://github.com/cmglezpdev/azdo-browser-extension/issues/4)) ([857cd5e](https://github.com/cmglezpdev/azdo-browser-extension/commit/857cd5e6a9c20631d78ac18a22a549653813d322))
* say which version of a file each editor shows ([8b8bd69](https://github.com/cmglezpdev/azdo-browser-extension/commit/8b8bd69d99929f1e47eac9c5daf08d540864b994))
* scaffold the extension with domain logic, API client and test harness ([75b2203](https://github.com/cmglezpdev/azdo-browser-extension/commit/75b2203045e6d549ff3999733e651fb26d72fbba))
* **settings:** add the settings page ([277adde](https://github.com/cmglezpdev/azdo-browser-extension/commit/277adde3ebe9146636d71b4185e95dbfd2ccc09e))
* **settings:** store each setting in parts that fit chrome.storage.sync ([5c0d075](https://github.com/cmglezpdev/azdo-browser-extension/commit/5c0d075cd9b4851ead60919867aafe8260be870f))
* **settings:** turn each feature on or off ([#7](https://github.com/cmglezpdev/azdo-browser-extension/issues/7)) ([705d575](https://github.com/cmglezpdev/azdo-browser-extension/commit/705d5759983bd90f74a2b859f6c7adf7efdc982f))
* show blame while the pull request loads and follow the version on screen ([0e89175](https://github.com/cmglezpdev/azdo-browser-extension/commit/0e89175ea859c036023577cbd6d3749946e42614))
* show Material icons on files and folders ([68f2e37](https://github.com/cmglezpdev/azdo-browser-extension/commit/68f2e3787faba2889ddbaf649d3b25c3525b27b1))
* show who last changed a line, and mark lines from other PRs ([caacef4](https://github.com/cmglezpdev/azdo-browser-extension/commit/caacef433fd6c99f20538dca718ea358e8b43dbb))
* use the same icons in the Repository tree ([a0aac4d](https://github.com/cmglezpdev/azdo-browser-extension/commit/a0aac4da7589469fd4d12dd4e287dc0bc7781404))
* **waiting-on:** list the pull requests that a pull request waits on ([#3](https://github.com/cmglezpdev/azdo-browser-extension/issues/3)) ([92eeb14](https://github.com/cmglezpdev/azdo-browser-extension/commit/92eeb1461ef9a59ce564e61deff33e874af15bc4))


### Bug Fixes

* read failures of builds that never started and logs by id ([0ef4f82](https://github.com/cmglezpdev/azdo-browser-extension/commit/0ef4f82f6f9b045d7f21152cfd87e6afd024c79f))
* read the new address after a navigation, not the old one ([8dc836d](https://github.com/cmglezpdev/azdo-browser-extension/commit/8dc836dede1b640d93a339a1217ad4165f8982c5))


### Performance Improvements

* trace blame in runs of lines, and say which lines are settled ([4fbab4c](https://github.com/cmglezpdev/azdo-browser-extension/commit/4fbab4cb87f73f4f703a971110414a09a6b6ab27))
