import { View, div, svg } from "gpui-kit";
import { Input, InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, layoutOptions, props, run, settings, theme, window } from "herdr";
import { age, filtered, loadPulls } from "./github.js";

const icon = (name, color, size = 14) =>
  svg("mods/" + (["pull", "refresh"].includes(name) ? "my-open-prs" : "workspace-chrome") + "/" + name + ".svg")
    .size(size).flex_none().text_color(color);

function review(pr, t) {
  if (pr.isDraft) return ["Draft", t.muted];
  switch (pr.reviewDecision) {
    case "APPROVED": return ["Approved", t.ansi2];
    case "CHANGES_REQUESTED": return ["Changes requested", t.ansi1];
    case "REVIEW_REQUIRED": return ["Review required", t.ansi3];
    default: return ["Open", t.muted];
  }
}

function checks(pr, t) {
  if (pr.failed) return ["Checks failed", t.ansi1, "x"];
  if (pr.check === "SUCCESS") return ["Checks passed", t.ansi2, "circle-check"];
  if (pr.check) return ["Checks pending", t.ansi3, "clock"];
  return ["No checks", t.muted, "minus"];
}

export default class MyOpenPRs extends View {
  init(_props, cx) {
    this.docked = !props()?.overlay;
    this.sidebarSlot = !!props()?.sidebar;
    this.width = 268;
    this.pulls = [];
    this.at = 0;
    this.failedOnly = false;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Filter by title, repository, branch or #number" });
    this.input.on("change", (_, cx) => this.select(0, cx));
    this.input.on("submit", (_, cx) => this.open(this.rows()[this.at], cx));
    if (checking()) return;
    if (!this.docked) this.input.focus();
    this.refresh(cx);
    cx.timer.every(120000, cx => {
      if (window()?.visible && (!this.sidebarSlot || layoutOptions().pull_requests !== false)) this.refresh(cx);
    });
  }

  rows() {
    return filtered(this.pulls, this.input.value(), this.failedOnly);
  }

  select(index, cx) {
    this.at = index;
    this.scroll.scroll_to_item(index);
    cx.notify();
  }

  open(pr, cx) {
    if (pr) cx.open_url(pr.url);
  }

  refresh(cx) {
    if (this.loading) return;
    this.loading = true;
    this.error = "";
    cx.notify();
    cx.spawn(async cx => {
      try {
        const { login, pulls } = await loadPulls(exec);
        const selected = this.rows()[this.at]?.url;
        this.login = login;
        this.pulls = pulls;
        this.updated = new Date().toISOString();
        const rows = this.rows();
        this.at = Math.max(0, rows.findIndex(pr => pr.url === selected));
        if (selected && rows[this.at]?.url === selected) this.scroll.scroll_to_item(this.at);
      } catch (err) {
        this.error = err instanceof SyntaxError ? "Invalid response from GitHub. Try refreshing." : err.message;
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  row(pr, index, t) {
    const [decision, color] = review(pr, t);
    const [status, tint, mark] = checks(pr, t);
    return h_flex().id(pr.url).h(64).flex_none().items_center().gap(13).px(13).rounded(8)
      .cursor_pointer().when(index === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover))
      .tooltip(pr.title + "  ·  " + pr.headRefName)
      .on_click((_, cx) => this.open(pr, cx))
      .child(icon("pull", pr.isDraft ? t.muted : t.ansi2, 17))
      .child(v_flex().flex_1().min_w(0).gap(5)
        .child(div().truncate().font_semibold().text_size(13.5).child(pr.title))
        .child(h_flex().items_center().text_size(12).gap(8).text_color(t.muted)
          .child(div().min_w(0).truncate().child(pr.repo))
          .child(div().flex_none().text_color(t.accent).child("#" + pr.number))
          .child(div().flex_none().child("·  " + age(pr.updatedAt)))
          .child(div().flex_1())
          .child(div().flex_none().text_color(color).child(decision))
          .child(div().mx(4).w(1).h(12).bg(t.input))
          .child(h_flex().w(115).flex_none().items_center().gap(5).text_color(tint)
            .child(icon(mark, tint)).child(status))));
  }

  sidebar(t, rows, failures, empty) {
    const rail = this.width < 150;
    const showDialog = () => run("mod.open", { name: "my-open-prs" });
    const header = h_flex().h(32).flex_none().mt(4).items_center().px(rail ? 0 : 8)
      .text_size(11.5).font_medium().text_color(t.dim)
      .child(h_flex().id("open-dialog").h(26).flex_1().min_w(0).gap(6).items_center().rounded(6)
        .cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Search all my pull requests").on_click(showDialog)
        .when(rail, el => el.justify_center().child(svg("icons/gh.svg").size(16)))
        .when(!rail, el => el.pl(8).child(this.width < 185 ? "PRs" : "Pull requests")
          .child(div().text_color(t.muted).child(this.login ? String(this.pulls.length) : ""))))
      .when(!rail && (failures || this.failedOnly), el => el.child(
        h_flex().id("failed-only").h(23).px(5).gap(2).items_center().rounded(5)
          .text_color(t.ansi1).cursor_pointer().hover(s => s.bg(t.hover))
          .when(this.failedOnly, el => el.bg(t.selected).border(1).border_color(t.ansi1))
          .tooltip(this.failedOnly ? "Show all pull requests" : "Show only failing checks")
          .on_click((_, cx) => { this.failedOnly = !this.failedOnly; cx.notify(); })
          .child(icon("x", t.ansi1, 13)).child(String(failures))))
      .when(!rail, el => el.child(h_flex().id("reload").size(24).items_center().justify_center()
        .rounded(5).cursor_pointer().hover(s => s.bg(t.hover))
        .tooltip("Refresh pull requests" + (this.updated ? " · Updated " + age(this.updated) : ""))
        .on_click((_, cx) => this.refresh(cx))
        .child(this.loading ? icon("spinner", t.accent, 14).spin(900) : icon("refresh", t.muted, 14))));

    return v_flex().id("pr-sidebar").size_full().min_h(0).overflow_hidden()
      .on_size_change((size, cx) => {
        const width = Math.round(size.width / settings().zoom);
        if (width !== this.width) { this.width = width; cx.notify(); }
      })
      .child(header)
      .when(!!this.error, el => el.child(div().text_color(t.ansi3).text_size(11).px(12)
        .child(rail ? "!" : (this.login ? "Showing previous results. " : "") + this.error)))
      .child(v_flex().id("sidebar-rows").flex_1().min_h(0).px(rail ? 2 : 8)
        .overflow_y_scrollbar().mode("hover")
        .when(!rows.length && !rail && !this.error, el => el.child(
          div().text_size(12).text_color(t.dim).px(8).py(4).child(empty)))
        .children(rows.map(pr => {
          const [decision, color] = review(pr, t);
          const [status, tint, mark] = checks(pr, t);
          // Put the description first when a scope tag would fill the whole line.
          const title = pr.title.replace(/^(?:\S+\s+)?\[[^\]]+\]\s+/, "") || pr.title;
          const detail = [pr.repo + " #" + pr.number, pr.title, pr.headRefName,
            decision, status, age(pr.updatedAt)].join("  ·  ");
          const item = h_flex().id(pr.url).h(rail ? 31 : 44).flex_none().items_center().rounded(7)
            .cursor_pointer().hover(s => s.bg(t.hover)).tooltip(detail).on_click((_, cx) => this.open(pr, cx));
          if (rail) return item.justify_center().child(icon("pull", this.error ? t.dim : tint, 15));
          return item.px(8).gap(7).child(icon(mark, tint, 14))
            .child(v_flex().flex_1().min_w(0).gap(2)
              .child(div().truncate().text_size(12.5).text_color(t.foreground).child(title))
              .child(h_flex().items_center().gap(6).text_size(11).text_color(t.muted)
                .child(div().flex_none().child("#" + pr.number))
                .when(this.width >= 245, el => el.child(div().flex_1().min_w(0).truncate().child(pr.repo.split("/").pop())))
                .child(div().min_w(0).truncate().text_color(color).child(decision))));
        })));
  }

  render() {
    const t = theme();
    const rows = this.rows();
    const failures = this.pulls.filter(pr => pr.failed).length;
    const dismiss = () => closeOverlay(props().overlay);
    const button = (id, label, image, action) =>
      h_flex().id(id).size(28).items_center().justify_center().rounded(6).cursor_pointer()
        .tooltip(label).hover(s => s.bg(t.hover)).on_click(action).child(image);
    const empty = !this.login ? (this.loading ? "Loading pull requests…" : "Unable to load pull requests")
      : !this.pulls.length ? "No open pull requests"
      : this.failedOnly && !failures ? "No failing checks" : "No matching pull requests";

    if (this.docked) return this.sidebar(t, rows, failures, empty);
    return v_flex().id("my-open-prs").size_full().text_color(t.foreground).text_size(13)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape") return dismiss();
        if (!rows.length || !["up", "down"].includes(e.key)) return;
        this.select((this.at + (e.key === "up" ? -1 : 1) + rows.length) % rows.length, cx);
        cx.stop_propagation();
      })
      .child(h_flex().h(56).flex_none().px(20).items_center().gap(10)
        .child(svg("icons/gh.svg").size(21).text_color(t.foreground))
        .child(div().font_semibold().text_size(16).child("My open pull requests"))
        .when(!!this.login, el => el
          .child(div().rounded(10).px(7).py(1).bg(t.raised).text_size(12).child(String(this.pulls.length)))
          .child(div().text_color(t.muted).child("@" + this.login)))
        .child(div().flex_1())
        .child(button("refresh", "Refresh", this.loading ? icon("spinner", t.accent, 16).spin(900)
          : icon("refresh", t.muted, 16), (_, cx) => this.refresh(cx)))
        .child(button("close", "Close", icon("x", t.muted, 17), dismiss)))
      .child(h_flex().flex_none().px(20).gap(10).pb(12)
        .child(h_flex().h(34).flex_1().items_center().gap(9).px(11).rounded(7).border(1)
          .border_color(t.input).bg(t.background).child(icon("search", t.muted, 15))
          .child(Input.new(this.input).flex_1().h_full().text_color(t.foreground).text_size(13)))
        .child(h_flex().id("failures").h(34).items_center().gap(8).px(12).rounded(7)
          .border(1).border_color(this.failedOnly ? t.ansi1 : t.input)
          .when(this.failedOnly, el => el.bg(t.selected))
          .cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_, cx) => {
            this.failedOnly = !this.failedOnly;
            this.input.focus();
            this.select(0, cx);
          })
          .child(div().size(7).rounded(4).bg(failures ? t.ansi1 : t.dim))
          .child("Failing checks")
          .child(div().font_semibold().child(String(failures)))))
      .when(!!this.error, el => el.child(div().px(20).pb(8).text_color(t.ansi3)
        .child((this.login ? "Showing previous results. " : "") + this.error)))
      .child(v_flex().id("pull-list").flex_1().min_h(0).mx(10).overflow_y_scrollbar().track_scroll(this.scroll)
        .when(!rows.length, el => el.child(div().mt(85).text_center().text_color(t.muted).child(empty)))
        .children(rows.map((pr, i) => this.row(pr, i, t))))
      .child(h_flex().flex_none().h(42).px(22).items_center().border_t(1).border_color(t.border)
        .text_size(12).text_color(t.muted).gap(14)
        .child("↑ ↓  Select").child("Enter  Open in GitHub").child("Esc  Close")
        .child(div().flex_1())
        .child(this.loading ? "Refreshing…" : this.updated ? "Updated " + age(this.updated) : ""));
  }
}
