# Herdr PR Steward

See your open GitHub pull requests below Agents in Herdr App. The sidebar shows the review decision and latest commit checks separately, so you can spot an approved PR with a failing build. It includes drafts and private repositories visible to your active GitHub CLI account.

## Install or update

Use a running Herdr App with `herdr-app` on your PATH, an authenticated `gh` with GraphQL pagination and `--slurp` support, and Node.js 20 or newer for setup and tests. Tested with Herdr App 0.1.21 on Linux and macOS. No npm dependencies are needed.

```sh
git clone https://github.com/victorhsb/herdr-pr-steward.git
cd herdr-pr-steward
gh auth status
node install.js
herdr-app status
```

On first install, Herdr clones the built-in `main` layout as `herdr-prs` and switches to it. The installer adds a resizable section below Agents. If the personal layout already exists, the installer reuses it. To select it manually, run `herdr-app do layout.switch --name herdr-prs`.

The installer copies the five runtime files from [my-open-prs](my-open-prs/) into `~/.config/herdr-app/mods/my-open-prs/` and uses `layouts/herdr-prs.json` under the same app home. It honors `HERDR_APP_HOME`. Edit the files in the checkout and run `node install.js` again to deploy them. Updates replace the installed mod files. Each machine has its own copy.

## Use

- Click a PR to open it on GitHub. Hover to see its full title, branch, and status.
- Click the red count to show only PRs with failing checks. Click again to clear the filter.
- Click **Pull requests** to search by title, repository, branch, or number. Use ↑ and ↓ to select, Enter to open, and Esc to close.
- In any layout, open **My open pull requests** from the command palette with Ctrl+Shift+P on Linux or Cmd+Shift+P on macOS.
- Drag the divider to resize the section. Hide it in **Settings → Look → Pull requests** or switch back with `herdr-app do layout.switch --name main`.

The mod reads GitHub through the local `gh` account when opened and refreshes every two minutes while the Herdr window is visible. The sidebar skips polling when disabled in Look. Use the refresh icon to check immediately. A failed refresh keeps the last results visible with a warning. The mod keeps PR data in memory and never writes to GitHub.

## Develop

```sh
node --test
herdr-app check ./my-open-prs
```

[main.js](my-open-prs/main.js) renders the docked and dialog views. [github.js](my-open-prs/github.js) queries the authenticated viewer and filters results. [sidebar.js](sidebar.js) adds the layout section and its visibility switch. The tests use synthetic PRs and layouts.

After installing a UI change, open the sidebar and the full dialog in Herdr. Check the failure filter, keyboard selection, and collapsed sidebar, then inspect `herdr-app status` for errors. The static check covers only the initial render.
