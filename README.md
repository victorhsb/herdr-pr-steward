# Herdr PR Steward

[![CI](https://github.com/victorhsb/herdr-pr-steward/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/victorhsb/herdr-pr-steward/actions/workflows/ci.yml)

Track your open GitHub pull requests below Agents in Herdr App. Expand a stack, find the first failing job, and open its log. The dashboard also includes drafts and private repositories visible to the local GitHub CLI account.

![Herdr PR Steward dashboard showing a three-PR stack, a merge conflict, requested changes and a draft](docs/images/dashboard.png)

*All screenshots use fictional pull requests.*

## Install or update

Start Herdr App and make sure `herdr-app` and the GitHub CLI (`gh`) are on your PATH. Sign in to github.com with `gh auth login` if needed. Setup and tests need Node.js 20 or newer. Tested with Herdr App 0.1.21 on Linux and macOS. No npm dependencies are needed.

```sh
git clone https://github.com/victorhsb/herdr-pr-steward.git
cd herdr-pr-steward
gh auth status
node install.js
herdr-app status
```

On first install, Herdr clones the built-in `main` layout as `herdr-prs` and switches to it. The installer adds a resizable section below Agents. If the personal layout already exists, the installer reuses it. To select it manually, run `herdr-app do layout.switch --name herdr-prs`.

The installer copies [my-open-prs](my-open-prs/) into `~/.config/herdr-app/mods/my-open-prs/` and uses `layouts/herdr-prs.json` under the same app home. It honors `HERDR_APP_HOME`. Run `node install.js` again after updating the checkout. Each machine has its own copy.

## Sidebar

<img align="right" width="286" src="docs/images/sidebar.png" alt="Compact Herdr sidebar showing stack positions, merge readiness and check bars">

- Click a stack heading to fold or expand it. Stacks and standalone PRs are ordered by their latest update. Each stack keeps GitHub's bottom-to-top positions even when a filter hides some members.
- Click a title to open the PR. Click the status or check bar to inspect jobs in Herdr. Hover for the full title, branch, review, and merge state.
- Click the red count to toggle failing CI only. Click **Pull requests** for the full dashboard.
- Drag the divider to resize. Hide the section in **Settings → Look → Pull requests** or switch back with `herdr-app do layout.switch --name main`.

<br clear="right">

## Dashboard

Open **My open pull requests** from the command palette with Ctrl+Shift+P on Linux or Cmd+Shift+P on macOS. Search by title, repository, branch, PR number or stack. **Needs attention** includes conflicts, branches behind base, blocked merges, requested changes and failed checks. Other filters show failures, ready PRs, running CI or drafts.

| Key | Action |
| --- | --- |
| / | Focus search |
| ↑ / ↓ | Select a PR |
| → / ← | Expand or collapse details |
| Enter | Open the PR in the browser |
| C / Shift+C | Copy the URL or `owner/repo#number` |
| R | Refresh immediately |
| Esc | Leave search, collapse details, then close |

Letter shortcuts stay inactive while typing. Click a card's status or bar to expand it. Jobs with an HTTPS link have an arrow and open the provider's job page. **Discussion** counts PR conversation comments. **Inline** counts review comments and replies from submitted reviews, including dismissed reviews and resolved threads. Neither count indicates unread items.

![Needs attention filter showing an approved PR blocked by a failed offline download test, with links to individual jobs](docs/images/checks.png)

## Reading the signals

Bar widths reflect the number of checks in each group. Failures come first, followed by running, unknown, passed and skipped checks. The drawer shows each original status. New attempts replace older attempts of the same job within an app and workflow. Cancelled and neutral jobs count as skipped.

**Ready to merge** requires fresh data, a non-draft PR, a clean and mergeable GitHub state, approval or no review decision, at least one passing job and no failed, running or unknown checks. A PR can be approved and still conflict with its base.

A Herdr notification appears once when a PR previously seen with review required or changes requested becomes approved and ready. If CI finishes later, the notification waits. Each machine tracks its own review cycles. An initially approved PR stays silent.

## Refresh and local data

The mod only reads GitHub. It polls every two minutes while the window is visible and skips the sidebar when disabled in Look. The dialog can reuse a snapshot less than 30 seconds old. The refresh button bypasses that shortcut.

The two views share a snapshot in `~/.config/herdr-app/data/my-open-prs/cache/snapshot.json` by default. It includes repository names, PR titles, branch names, job URLs, comment counts and pending review cycles. The mod creates a private cache directory and leaves authentication to `gh`. It does not request PR descriptions or comment text. Remove the snapshot with Herdr closed to clear history.

**Keep live data private.** Notifications and screenshots can show private PR titles. When reporting a bug, share the Herdr version, operating system, and reproduction steps. Use [synthetic examples](test/fixtures.js) for PR data and leave out snapshots, job URLs, and terminal output containing personal or company information.

On a failed refresh, the previous results are marked stale. Stale data cannot show a ready badge or send a notification. A login error clears the displayed list. If a snapshot cannot be saved, including when it exceeds Herdr's 1 MiB read limit, the live result still displays and notifications are suppressed for that refresh.

## Develop

GitHub Actions checks JavaScript syntax and runs the test suite on Linux (Node.js 20 and 24) and macOS (Node.js 24). Run the native Herdr check locally.

```sh
node --test
herdr-app check ./my-open-prs
```

[main.js](my-open-prs/main.js) renders both views. [github.js](my-open-prs/github.js) paginates PRs, jobs and reviews. [model.js](my-open-prs/model.js) handles filtering, stacks and readiness. [cache.js](my-open-prs/cache.js) coordinates refreshes. [sidebar.js](sidebar.js) adds the layout section. The tests use synthetic PRs.

After installing a UI change, try the compact rail, stack folding, search, copy actions, and expanded checks. Inspect `herdr-app status` for errors. The static check covers only the initial render.

## License

[MIT](LICENSE) © 2026 victorhsb
