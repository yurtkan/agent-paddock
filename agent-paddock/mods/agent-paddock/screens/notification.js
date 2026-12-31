import { t } from "../core/language.js";
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { checking, closeOverlay, hc, notify, setShared, shared } from "herdr";
import { agentLabel, toolSquare, link, glassWindow, button, glassArea, radius } from "../shared/components.js";
import { color } from "../shared/theme.js";
import { BoardAccess } from "../shared/board.js";
import { shouldClear } from "../core/interaction.js";
import { PERMISSION_WAIT, replyQuestion } from "../shared/reply.js";
import { goToAgent, goToTask } from "../shared/git.js";

export const NOTIFICATION_CLOSED = "agent-paddock.dismissedNotifications";
export const NOTIFICATION_SUBMISSION = "agent-paddock.notificationSending";
export const NOTIFICATION_DRAFT = "agent-paddock.notificationDraft";
export const NOTIFICATION_METRICS = "agent-paddock.notificationMetrics";
// Share the current card and draft with notifications.js.
const PEEK = "agent-paddock.notificationPeek";
const DRAFT = NOTIFICATION_DRAFT;
const ROW = 12;

export default class Notification {
  constructor(_view, props) {
    this.p = props;
    this.error = props.error;
    this.peek = Boolean(props.peek);
    this.rows = null;
  }

  init(cx) {
    if (checking()) return;
    this.reply = InputState.new({ placeholder: t("Write another reply") });
    this.reply.set_value(shared(DRAFT)?.[this.p.identity] ?? "");
    // The overlay can be replaced after measurement. Save each edit as it happens.
    this.reply.on("change", () => this.writeDraft(this.reply.value()));
    this.reply.on("submit", (_e, cx) => this.freeReply(cx));
    if (this.peek) this.read(cx);
  }

  writeDraft(text) {
    const { [this.p.identity]: _, ...remaining } = shared(DRAFT) ?? {};
    setShared(DRAFT, text ? { ...remaining, [this.p.identity]: text } : remaining);
  }

  // Only cards with options have a free-text input.
  freeReply(cx) {
    const text = this.reply.value();
    if (text.trim()) this.sendReply(cx, text);
  }

  dismiss() {
    setShared(PEEK, null);
    closeOverlay(this.p.overlay);
  }

  close() {
    this.closed = true;
    setShared(NOTIFICATION_CLOSED, this.p.example);
  }

  read(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["read", this.p.address, "--lines", String(ROW)]);
        this.rows = r.code === 0 ? r.stdout.trimEnd().split(/\r?\n/).slice(-ROW) : [r.stderr.trim() || t("Couldn't read the terminal.")];
      } catch (e) {
        this.rows = [t("Couldn't read the terminal. {error}", { error: e?.message ?? e })];
      }
      cx.notify();
    });
  }

  openPeek(cx) {
    setShared(PEEK, this.p.identity);
    this.peek = true;
    this.read(cx);
    cx.notify();
  }

  open(cx) {
    const { path, task, address } = this.p;
    try {
      if (task) goToTask(path, task.number);
      else goToAgent(path, address);
      this.dismiss();
    } catch (e) {
      this.error = e.message;
      cx.notify();
    }
  }

  terminal(cx) {
    try {
      goToAgent(this.p.path, this.p.address);
      this.dismiss();
    } catch (e) {
      this.error = e.message;
      cx.notify();
    }
  }

  sendReply(cx, text) {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    const { path, task, address, example } = this.p;
    setShared(NOTIFICATION_SUBMISSION, example);
    cx.spawn(async (cx) => {
      try {
        await replyQuestion(cx, new BoardAccess(() => [], () => false), path, task, text.trim(), address);
        // Use the shared draft if the overlay was replaced.
        if (shouldClear(shared(DRAFT)?.[this.p.identity], text)) this.writeDraft("");
        if (!this.closed) this.dismiss();
      } catch (e) {
        this.error = String(e?.message ?? e);
        if (this.closed) notify({ title: t("Couldn't complete the reply"), body: this.error, level: "error" });
      } finally {
        this.busy = false;
        if (shared(NOTIFICATION_SUBMISSION) === example) setShared(NOTIFICATION_SUBMISSION, null);
        cx.notify();
      }
    }, { owner: null });
  }

  render() {
    const colors = color();
    const { task, agent, project, tool, address, width, maxHeight, zoom, contentHeight, example } = this.p;
    const measuring = contentHeight === null;
    const closed = this.busy || measuring;
    const text = (content) => div().w_full().min_w_0().whitespace_normal().child(content);
    const top = h_flex().flex_none().items_center().justify_between().gap(12).text_size(13).text_color(colors.muted)
      .child(h_flex().items_center().gap(8).min_w_0()
        .child(toolSquare(tool))
        .child(div().min_w_0().truncate().child(`${address ? agentLabel(address) : agent}, ${project}`)))
      .when(this.peek, (el) => el.child(link("notification-close", t("Close"), () => this.dismiss())));
    const question = text(task ? task.question.text : t("The agent is waiting for you.")).font_medium().flex_none();
    const error = this.error ? text(this.error).text_size(13).text_color(colors.blocked).flex_none() : null;
    const options = () => (task?.question.options ?? []).map((s, i) =>
      button(`notification-reply-${i}`, div().min_w_0().whitespace_normal().child(s), (cx) => this.sendReply(cx, s),
        { primary: i === 0, closed })
        .h_auto().min_h(36).max_w_full().py(4).accessibility_label(s));

    const card = glassWindow(v_flex().id("notification").w(width).max_h(maxHeight).rounded(radius("panel")).overflow_hidden()
      .border_1().border_color(colors.blockEdge).bg(colors.popover).text_color(colors.foreground).text_size(14).line_height("20px")
      .when(measuring, (el) => el.opacity(0))
      .on_size_change(({ height }) => {
        const measuredHeight = Math.ceil(height / zoom);
        if (measuredHeight !== contentHeight && measuredHeight > 0) setShared(NOTIFICATION_METRICS, { example, height: measuredHeight, error: this.error });
      }), { frame: true });
    if (!this.peek) {
      return card.child(v_flex().px(16).py(12).min_h(0)
        .child(top)
        .child(v_flex().id("notification-question").min_h(0).overflow_y_scrollbar().pt(4).child(question))
        .when(Boolean(error), (el) => el.child(error))
        .child(h_flex().flex_none().gap(8).pt(12)
          .child(button("notification-peek", t("Peek and reply"), (cx) => this.openPeek(cx), { primary: true, closed }))
          .child(button("notification-later", t("Later"), () => this.dismiss(), { closed }))));
    }
    return card
      .child(v_flex().flex_none().px(16).py(12).child(top))
      // Cap the terminal preview at 176 px.
      .child(v_flex().id("notification-terminal").max_h(176).min_h(0).overflow_y_scrollbar().px(16).py(12).bg(colors.surface)
        .font_family("JetBrains Mono").text_size(13.5).line_height("22px")
        .children((this.rows ?? [t("Reading…")]).map((s) => div().flex_none().w_full().min_w_0().whitespace_normal().child(s || " "))))
      .child(v_flex().flex_none().px(16).py(12).gap(8)
        .child(v_flex().id("notification-question").max_h(120).overflow_y_scrollbar().child(question))
        .when(Boolean(error), (el) => el.child(error))
        .when(this.error === t(PERMISSION_WAIT), (el) => el.child(h_flex()
          .child(button("notification-permission", t("Open terminal"), (cx) => this.terminal(cx)))))
        .child(h_flex().flex_wrap().gap(8).pt(4)
          .children(options())
          .when(!task, (el) => el.child(button("notification-open", t("Open terminal"), (cx) => this.open(cx), { primary: true, closed })))
          // Let the input wrap below the options when space is tight.
          .when(Boolean(task && this.reply), (el) => el.child(h_flex().flex_1().flex_basis(260).min_w(216).gap(8)
            .child(glassArea(h_flex().flex_1().min_w_0().h(36).px(12).items_center().rounded(radius("space")).border_1().border_color(colors.border).bg(colors.raised))
              .child(Input.new(this.reply).flex_1().text_color(colors.foreground)))
            .child(button("notification-send", t("Send"), (cx) => this.freeReply(cx), { closed })))))
        .when(Boolean(task), (el) => el.child(h_flex().child(link("notification-open", t("Open task"), (cx) => this.open(cx))))));
  }
}
