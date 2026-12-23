import { View, div, svg } from "gpui-kit";
import { Input, InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, layoutOptions, notify, openOverlay,
  props, readTextFile, run, settings, theme, window, writeTextFile } from "herdr";
import { age, buckets } from "./github.js";
import { refresh } from "./cache.js";
import { groups, filters, ready, status, review, checkSummary } from "./model.js";

const icon = (name, color, size = 14) =>
  svg("mods/" + (["pull", "refresh"].includes(name) ? "my-open-prs" : "workspace-chrome") + "/" + name + ".svg")
    .size(size).flex_none().text_color(color);
const colors = { success: "ansi2", failed: "ansi1", running: "ansi3", skipped: "dim", unknown: "ansi5" };
const label = (text, color) => div().flex_none().text_color(color).child(text);
const button = (id, hint, action) => h_flex().id(id).items_center().justify_center().rounded(5)
  .cursor_pointer().tooltip(hint).hover(s => s.bg(theme().hover)).on_click(action);

function bar(pr, t, stale) {
  return h_flex().w_full().flex_none().h(3).rounded(2).overflow_hidden().bg(t.border)
    .when(stale, el => el.opacity(0.4))
    .children(buckets.filter(key => pr.counts[key]).map(key =>
      div().h_full().flex_basis(0).flex_grow(pr.counts[key]).bg(t[colors[key]])));
}

function detail(pr) {
  return [pr.repo + "#" + pr.number, pr.title, pr.headRefName, review(pr),
    pr.mergeStateStatus, checkSummary(pr)].join("  ·  ");
}

function openDetails(pr) {
  openOverlay({ mod: "my-open-prs", kind: "dialog", width: 810, height: 648, props: { target: pr.url } });
}

export default class MyOpenPRs extends View {
  init(_props, cx) {
    this.docked = !props()?.overlay;
    this.width = 268;
    this.pulls = [];
    this.mode = "All";
    this.folded = new Set();
    this.selected = this.expanded = props()?.target;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Search title, repo, branch, #PR or stack…" });
    this.input.on("focus", (_, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_, cx) => { this.typing = false; cx.notify(); });
    this.input.on("change", (_, cx) => this.resetList(cx));
    this.input.on("submit", (_, cx) => {
      const pr = this.current(this.list().rows);
      if (pr) cx.open_url(pr.url);
    });
    if (checking()) return;
    if (!this.docked) this.handle.focus();
    this.reload(cx);
    cx.timer.every(120000, cx => {
      if (window()?.visible && (!props()?.sidebar || layoutOptions().pull_requests !== false)) this.reload(cx);
    });
  }

  get stale() {
    return !!this.error || !!this.cached || Date.now() - this.updated > 180000;
  }

  apply(snapshot, cached) {
    if (this.login && this.login !== snapshot.login) {
      this.folded.clear();
      this.selected = this.expanded = null;
    }
    this.login = snapshot.login;
    this.pulls = snapshot.pulls;
    this.updated = snapshot.updated;
    this.cached = cached;
    if (!cached && this.expanded && !this.pulls.some(pr => pr.url === this.expanded)) this.expanded = null;
  }

  reload(cx, force = false) {
    if (this.loading) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async cx => {
      try {
        const result = await refresh({ exec, readTextFile, writeTextFile, login: this.login,
          path: appHome() + "/data/my-open-prs/cache" }, force, snapshot => {
          if (!this.login) { this.apply(snapshot, true); cx.notify(); }
        });
        this.error = "";
        this.cacheError = result.cacheError;
        this.apply(result.snapshot, false);
        if (this.expanded || (!this.docked && this.selected)) this.reveal(this.expanded || this.selected);
        for (const pr of result.alerts) {
          notify({ title: "Ready to merge · " + pr.repo + "#" + pr.number,
            body: pr.title, level: "success", timeout: 8000,
            action: { name: "mod.open", args: { name: "my-open-prs" } } });
        }
      } catch (error) {
        if (error.auth) { this.pulls = []; this.login = this.updated = null; }
        this.error = error instanceof SyntaxError ? "Invalid response from GitHub." : error.message;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  list() {
    const items = [], rows = [];
    const query = this.input.value();
    for (const group of groups(this.pulls, query, this.mode, this.stale)) {
      if (group.rows[0].stack) {
        const folded = this.folded.has(group.key);
        items.push({ group, folded });
        if (folded) continue;
      }
      for (const pr of group.rows) { rows.push(pr); items.push({ pr }); }
    }
    return { items, rows };
  }

  current(rows) {
    return rows.find(pr => pr.url === this.selected) || rows[0];
  }

  reveal(url) {
    const index = this.list().items.findIndex(item => item.pr?.url === url);
    if (index >= 0) this.scroll.scroll_to_item(index);
  }

  resetList(cx) {
    this.folded.clear();
    this.expanded = this.selected = null;
    this.scroll.scroll_to_item(0);
    cx.notify();
  }

  filter(mode, cx) {
    this.mode = this.mode === mode ? "All" : mode;
    this.resetList(cx);
  }

  expand(pr, cx, show = this.expanded !== pr.url) {
    this.selected = pr.url;
    this.expanded = show ? pr.url : null;
    this.handle.focus();
    this.reveal(pr.url);
    cx.notify();
  }

  copy(pr, compact, cx) {
    cx.write_to_clipboard(compact ? pr.repo + "#" + pr.number : pr.url);
    this.feedback = compact ? "Reference copied" : "URL copied";
    this.clearFeedback?.cancel();
    this.clearFeedback = cx.timer.after(2200, cx => { this.feedback = ""; cx.notify(); });
    cx.notify();
  }

  key(e, cx, rows) {
    const pr = this.current(rows);
    const k = e.key;
    if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
    if (k === "escape") {
      if (this.typing) this.handle.focus();
      else if (this.expanded) this.expanded = null;
      else return closeOverlay(props().overlay);
    } else if (pr && (k === "up" || k === "down")) {
      const i = (rows.indexOf(pr) + (k === "up" ? -1 : 1) + rows.length) % rows.length;
      this.selected = rows[i].url;
      this.expanded = null;
      this.handle.focus();
      this.reveal(this.selected);
    } else if (this.typing) return;
    else if (k === "/" || e.key_char === "/") this.input.focus();
    else if (k === "r") this.reload(cx, true);
    else if (pr && k === "enter") cx.open_url(pr.url);
    else if (pr && k.toLowerCase() === "c") this.copy(pr, e.modifiers.shift, cx);
    else if (pr && (k === "left" || k === "right")) this.expand(pr, cx, k === "right");
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  stackHeader({ group, folded }, t, rail) {
    const { stack, repo } = group.rows[0];
    const title = "Stack #" + stack.number;
    return button(group.key, title + " · " + repo, (_, cx) => {
      if (folded) this.folded.delete(group.key);
      else this.folded.add(group.key);
      if (group.rows.some(pr => pr.url === this.expanded)) this.expanded = null;
      cx.notify();
    }).h(26).flex_none().gap(5).px(5).text_color(t.accent).text_size(11.5)
      .child(icon(folded ? "chevron-right" : "chevron-down", t.accent, 13))
      .when(!rail, el => el.child(div().flex_1().truncate().child(title + " · " + (this.docked ? repo.split("/").pop() : repo)))
        .child(label(String(group.rows.length), t.muted)));
  }

  compact(pr, t, rail) {
    const [state, color] = status(pr, this.stale);
    const stack = pr.stack;
    const position = stack ? stack.position + "/" + stack.size : "";
    if (rail) return button(pr.url, detail(pr), (_, cx) => cx.open_url(pr.url)).h(30).flex_none()
      .child(icon("pull", t[color], 15));
    const name = pr.title.replace(/^(?:\S+\s+)?\[[^\]]+\]\s+/, "") || pr.title;
    return v_flex().h(42).flex_none().px(6).rounded(6).gap(1)
      .when(!!stack, el => el.ml(5).border_l(2).border_color(t.accent + "55"))
      .when(ready(pr, this.stale), el => el.bg(t.ansi2 + "16"))
      .child(button(pr.url, detail(pr), (_, cx) => cx.open_url(pr.url)).h(18).gap(5)
        .when(!!stack, el => el.child(label(position, t.dim).text_size(10.5)))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).text_size(12.5).child(name)))
      .child(v_flex().id("detail-" + pr.url).gap(2).cursor_pointer().rounded(3).hover(s => s.bg(t.hover))
        .tooltip(detail(pr) + " · Show checks").on_click(() => openDetails(pr))
        .child(h_flex().h(14).gap(6).items_center().text_size(11)
          .child(label("#" + pr.number, t.muted))
          .when(this.width >= 245 && !stack, el => el.child(div().truncate().text_color(t.dim).child(pr.repo.split("/").pop())))
          .child(div().flex_1().min_w(0).truncate().text_right().text_color(t[color]).child(state)))
        .child(bar(pr, t, this.stale)));
  }

  jobs(pr, t) {
    return v_flex().flex_none().gap(4).pt(4)
      .child(h_flex().gap(8).items_center().text_size(11.5).text_color(t.muted)
        .child(div().flex_1().truncate().child(pr.headRefName))
        .child(button("url", "Copy URL (C)", (_, cx) => this.copy(pr, false, cx)).p(4).text_color(t.accent).child("Copy URL"))
        .child(button("ref", "Copy owner/repo#number (Shift+C)", (_, cx) => this.copy(pr, true, cx)).p(4).text_color(t.accent).child("Copy reference")))
      .when(!!pr.checks.length, el => el.child(v_flex().id("jobs-" + pr.url)
        .h(Math.min(144, 24 * pr.checks.length)).flex_none().overflow_y_scrollbar().bg(t.background).rounded(5)
        .children(pr.checks.map((job, i) => h_flex().id("job-" + i).px(9).h(24).flex_none().gap(8).items_center()
          .text_size(11.5).text_color(t[colors[job.bucket]])
          .when(!!job.url, row => row.cursor_pointer().hover(s => s.bg(t.hover))
            .tooltip(job.url).on_click((_, cx) => cx.open_url(job.url)))
          .child(div().flex_1().truncate().child(job.name))
          .child(job.status).child(job.url ? "↗" : "")))));
  }

  card(pr, t, selected) {
    const [state, color] = status(pr, this.stale);
    const expanded = this.expanded === pr.url;
    const canMerge = ready(pr, this.stale);
    const pos = pr.stack ? pr.stack.position + "/" + pr.stack.size + "  ·  " : "";
    return v_flex().flex_none().px(12).py(5).mb(4).rounded(8).gap(2)
      .border(1).border_color(selected ? t.accent : canMerge ? t.ansi2 : t.border)
      .bg(canMerge ? t.ansi2 + "12" : selected ? t.selected : t.surface)
      .child(h_flex().gap(10).items_center()
        .child(h_flex().id(pr.url).flex_1().min_w(0).cursor_pointer().tooltip(detail(pr))
          .hover(s => s.text_color(t.accent)).on_click((_, cx) => cx.open_url(pr.url))
          .child(div().flex_1().truncate().font_semibold().text_size(13).child(pr.title)))
        .child(button("state-" + pr.url, "Toggle details", (_, cx) => this.expand(pr, cx))
          .px(7).h(19).text_size(11.5).font_semibold().text_color(t[color])
          .when(canMerge, el => el.bg(t.ansi2).text_color(t.background)).child(state)))
      .child(h_flex().items_center().gap(10).text_color(t.muted).text_size(11.5)
        .child(div().min_w(0).truncate().child(pos + pr.repo + "#" + pr.number + "  ·  " + age(pr.updatedAt)))
        .child(div().flex_1())
        .when(pr.isDraft && state !== "Draft", el => el.child("Draft"))
        .child(label(review(pr), pr.reviewDecision === "CHANGES_REQUESTED" ? t.ansi1 : t.muted))
        .when(pr.mergeStateStatus === "BLOCKED" && state !== "Blocked", el => el.child(label("Blocked", t.ansi3)))
        .when(pr.mergeStateStatus === "BEHIND" && state !== "Behind", el => el.child(label("Behind", t.ansi3)))
        .child("Discussion " + pr.discussion).child("Inline " + pr.inline))
      .child(v_flex().id("checks-" + pr.url).gap(2).cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_, cx) => this.expand(pr, cx))
        .child(bar(pr, t, this.stale))
        .child(h_flex().gap(5).items_center().text_size(11).text_color(t.muted)
          .child(icon(expanded ? "chevron-down" : "chevron-right", t.muted, 12))
          .child(checkSummary(pr))))
      .when(expanded, el => el.child(this.jobs(pr, t)));
  }

  header(t, rail) {
    const dock = this.docked;
    const n = this.pulls.filter(pr => pr.failed).length;
    const count = this.login ? "  " + this.pulls.length : "";
    const title = (this.width < 185 ? "PRs" : "Pull requests") + count;
    const open = () => run("mod.open", { name: "my-open-prs" });
    return h_flex().flex_none().h(dock ? 34 : 48).px(rail ? 0 : dock ? 9 : 18)
      .items_center().gap(5).text_color(t.muted).text_size(dock ? 11.5 : 13)
      .when(dock, el => el.child(button("open-dialog", "Search my pull requests", open)
        .h(25).flex_1().min_w(0)
        .when(rail, b => b.child(svg("icons/gh.svg").size(16)))
        .when(!rail, b => b.pl(6).child(div().flex_1().truncate().font_medium().child(title)))))
      .when(!dock, el => el.child(svg("icons/gh.svg").size(19).text_color(t.foreground))
        .child(div().mx(6).font_semibold().text_size(15).text_color(t.foreground).child("My open pull requests" + count))
        .when(!!this.login, b => b.child("@" + this.login)).child(div().flex_1()))
      .when(dock && !rail && (n > 0 || this.mode === "Failing"), el => el.child(
        button("failed-only", "Toggle failing checks", (_, cx) => this.filter("Failing", cx))
          .h(21).px(5).gap(1).text_color(t.ansi1)
          .when(this.mode === "Failing", b => b.bg(t.ansi1 + "22").border(1).border_color(t.ansi1))
          .child(icon("x", t.ansi1, 13)).child(String(n))))
      .when(!rail, el => el.child(button("refresh", this.updated ? "Refresh · Updated " + age(this.updated) : "Refresh",
        (_, cx) => this.reload(cx, true)).size(23).child(this.loading
          ? icon("spinner", t.accent).spin(900) : icon("refresh", t.muted))))
      .when(!dock, el => el.child(button("close", "Close", () => closeOverlay(props().overlay))
        .size(24).child(icon("x", t.muted, 16))));
  }

  controls(t) {
    return h_flex().px(17).pb(10).flex_none().items_center().gap(4)
      .child(h_flex().flex_1().min_w(0).mr(5).px(8).h(32).items_center().gap(6)
        .bg(t.background).border(1).border_color(this.typing ? t.accent : t.input).rounded(6)
        .child(icon("search", t.muted))
        .child(Input.new(this.input).flex_1().h_full().text_size(12.5).text_color(t.foreground)))
      .children(Object.entries(filters).map(([name, match]) => {
        const n = this.pulls.filter(pr => match(pr, this.stale)).length;
        return button("mode-" + name, name, (_, cx) => this.filter(name, cx))
          .px(7).h(29).gap(5).text_size(11.5).text_color(t.muted)
          .when(name === this.mode, el => el.bg(t.selected).text_color(t.foreground).font_semibold())
          .child(name).child(label(String(n), name === "Ready" ? t.ansi2 : name === "Failing" ? t.ansi1 : t.muted));
      }));
  }

  render() {
    const t = theme();
    const { rows, items } = this.list();
    const selected = this.current(rows);
    const rail = this.docked && this.width < 150;
    const empty = this.loading ? "Loading pull requests…" : !this.pulls.length
      ? "No open pull requests" : "No matching pull requests";
    const warning = this.error || (this.cacheError ? "Could not save cache." : "");
    const info = this.updated ? (this.stale ? "Stale · " : "Updated ") + age(this.updated) : "";
    return v_flex().id("my-open-prs").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .when(this.docked, el => el.on_size_change((size, cx) => {
        const width = Math.round(size.width / settings().zoom);
        if (width !== this.width) { this.width = width; cx.notify(); }
      }))
      .when(!this.docked, el => el.track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx, rows)))
      .child(this.header(t, rail))
      .when(!this.docked, el => el.child(this.controls(t)))
      .when(!!warning || this.stale, el => el.child(div().px(12).pb(5).text_color(t.ansi3).text_size(11)
        .child(rail ? "!" : [this.stale ? info : "", warning].filter(Boolean).join(" · "))))
      .child(v_flex().id("pull-list").flex_1().min_h(0).px(rail ? 2 : this.docked ? 8 : 16)
        .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
        .when(!items.length && !rail && !this.error, el => el.child(div().mt(12).text_center().text_color(t.muted).child(empty)))
        .children(items.map(item => item.group ? this.stackHeader(item, t, rail)
          : this.docked ? this.compact(item.pr, t, rail) : this.card(item.pr, t, item.pr === selected))))
      .when(!this.docked, el => el.child(h_flex().flex_none().h(36).px(18).items_center().border_t(1).border_color(t.border)
        .text_size(11.5).text_color(t.muted)
        .child(this.typing ? "↑ ↓  Select    Enter  Open    Esc  Leave search"
          : "/  Search    ↑ ↓  Select    ← →  Checks    Enter  Open    C  Copy URL    Shift+C  Reference    R  Refresh")
        .child(div().flex_1()).child(label(this.feedback || (this.loading ? "Refreshing…" : info), this.feedback ? t.accent : t.muted))));
  }
}
