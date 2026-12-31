// Open a folder, clone a repository or create an empty project.
// Record the request so the watcher can finish it after the dialog closes.
import { t } from "../core/language.js";
import { randomUUID } from "crypto";
import { div } from "gpui-kit";
import { h_flex, v_flex, Button, InputState, Input } from "gpui-base";
import { exec, home, notify, pickFolder, closeOverlay, readTextFile, shared, setShared, checking, writeTextFile } from "herdr";
import { color } from "../shared/theme.js";
import { button, key, heading, icon, message, skeleton, glassWindow, glassArea, pill, radius } from "../shared/components.js";
import { folderLabel, platform, pathKey, newIdentity } from "../shared/project.js";
import { isAbsolutePath } from "../core/path.js";
import { emptyBoard, write } from "../core/board.js";
import { activeStates } from "./watcher.js";

const PREPARATION = "agent-paddock.newProjectSetup";
const SOURCES = [["folder", "Open folder"], ["github", "Clone from GitHub"], ["empty", "Empty project"]];
const fullPath = (path) => path.trim().replace(/^~(?=$|[\\/])/, home());
const repositoryLabel = (address) => folderLabel(address.trim().replace(/[\\/]+$/, "").replace(/\.git$/, "")).split(":").pop();

export default class NewProject {
  constructor(_view, props) {
    this.p = props;
    this.source = "folder";
    this.error = null;
    this.board = true;
  }

  get operation() { return shared("agent-paddock.download") ?? null; }
  get preparing() { return Boolean(sessionStorage.getItem(PREPARATION)); }
  get busy() { return this.preparing || activeStates.includes(this.operation?.state); }

  init(cx) {
    this.address = InputState.new({ placeholder: t("https://github.com/user/project") });
    this.target = InputState.new({ placeholder: t("~/Dev/new-project") });
    this.folder = InputState.new({ placeholder: t("~/Dev/new-project") });
    this.path = InputState.new({ placeholder: t("~/Dev/new-project") });
    this.name = InputState.new({ placeholder: "" });
    this.path.on("submit", (_e, cx) => this.add(cx));
    this.name.on("submit", (_e, cx) => this.add(cx));
    // Suggest a destination from the repository address until the user edits it.
    this.suggestion = "";
    this.address.on("change", (_e, cx) => {
      if (this.target.value() === this.suggestion) {
        const name = repositoryLabel(this.address.value());
        this.suggestion = name ? `~/Dev/${name}` : "";
        this.target.set_value(this.suggestion);
      }
      cx.notify();
    });
    this.address.on("submit", (_e, cx) => this.download(cx));
    this.target.on("submit", (_e, cx) => this.download(cx));
    this.folder.on("submit", (_e, cx) => this.create(cx));
    if (checking()) return;
    setShared("agent-paddock.quotaWindow", this.p.overlay);
    // Restore an active or failed operation.
    const operation = this.operation;
    if (operation?.state === "done") setShared("agent-paddock.download", null);
    else if (operation) {
      if (activeStates.includes(operation.state)) this.isIdentity = operation.identity;
      this.source = operation.kind;
      if (operation.kind === "github") {
        this.address.set_value(operation.address);
        this.suggestion = operation.target;
        this.target.set_value(operation.target);
      } else if (operation.kind === "empty") this.folder.set_value(operation.target);
      else this.path.set_value(operation.target);
    }
    cx.timer.every(300, () => {
      if (this.operation?.state === "done" && this.operation.identity === this.isIdentity) {
        setShared("agent-paddock.download", null);
        this.dismiss();
      }
    });
  }

  close() {
    if (checking()) return;
    this.dropPreparation(this.preparation);
    if (shared("agent-paddock.quotaWindow") === this.p.overlay) setShared("agent-paddock.quotaWindow", null);
  }

  dropPreparation(identity) {
    if (identity && sessionStorage.getItem(PREPARATION) === identity) sessionStorage.removeItem(PREPARATION);
  }

  dismiss() { closeOverlay(this.p.overlay); }

  requiredPath(input) {
    const path = fullPath(input.value());
    if (!isAbsolutePath(path, platform())) throw new Error(t("Enter a full folder path, e.g. ~/Dev/new-project."));
    return path;
  }

  writeRequest(kind, { address = "", target }) {
    const previous = this.operation;
    // Reuse a destination prepared by a previous attempt.
    const ready = kind === "folder" || Boolean(previous?.ready && previous.kind === kind && previous.address === address && pathKey(previous.target) === pathKey(target));
    const identity = newIdentity();
    setShared("agent-paddock.download", { kind, address, target, ready, identity, state: "requested", error: null });
    this.isIdentity = identity;
  }

  request(cx, kind, prepare) {
    if (this.busy) return;
    this.error = null;
    try {
      this.writeRequest(kind, prepare());
    } catch (e) {
      this.error = String(e?.message ?? e);
    }
    cx.notify();
  }

  select(cx) {
    if (this.busy) return;
    cx.spawn(async (cx) => {
      try {
        const path = await pickFolder({ prompt: t("Open project") });
        if (path && !this.busy && this.source === "folder") this.path.set_value(path);
      } catch (e) {
        this.error = t("Couldn't pick a folder. Try again. ({error})", { error: e?.message ?? e });
      }
      cx.notify();
    });
  }

  // Validate the folder and optionally create its board before opening it.
  add(cx) {
    if (this.busy) return;
    this.error = null;
    let target;
    try {
      target = this.requiredPath(this.path);
    } catch (e) {
      this.error = String(e?.message ?? e);
      cx.notify();
      return;
    }
    const name = this.name.value().trim();
    const board = this.board;
    const identity = this.preparation = randomUUID();
    sessionStorage.setItem(PREPARATION, identity);
    const current = () => sessionStorage.getItem(PREPARATION) === identity;
    cx.spawn(async (cx) => {
      try {
        const result = await exec("git", ["-C", target, "version"]);
        if (!current()) return;
        if (result.code !== 0) throw new Error(t("Folder not found. Check the path or use “Choose folder”."));
        if (board) await this.createBoard(target, current);
        if (!current()) return;
        if (name) setShared("agent-paddock.names", { ...shared("agent-paddock.names"), [pathKey(target)]: name });
        this.writeRequest("folder", { target });
      } catch (e) {
        if (current()) this.error = String(e?.message ?? e);
      } finally {
        this.dropPreparation(identity);
        cx.notify();
      }
    });
    cx.notify();
  }

  // Keep an existing board and allow opening even if creating one fails.
  async createBoard(target, current) {
    const file = `${target.replace(/[\\/]+$/, "")}/.herdr/board.json`;
    try {
      if (await readTextFile(file) === null && current()) await writeTextFile(file, write(emptyBoard()), null);
    } catch (e) {
      if (current()) notify({ title: t("Couldn't create the board file"), body: t("It will be created with the first task. ({error})", { error: e?.message ?? e }), level: "warning" });
    }
  }

  download(cx) {
    this.request(cx, "github", () => {
      const address = this.address.value().trim();
      if (!address) throw new Error(t("Enter the GitHub address."));
      return { address, target: this.requiredPath(this.target) };
    });
  }

  create(cx) {
    this.request(cx, "empty", () => ({ target: this.requiredPath(this.folder) }));
  }

  space(label, state) {
    const colors = color();
    return v_flex().gap(4)
      .child(div().text_size(13).text_color(colors.muted).child(label))
      .child(glassArea(h_flex().h(40).px(12).items_center().rounded(pill(40)).border_1().border_color(colors.border).bg(colors.page), pill(40))
        .child(Input.new(state).flex_1().disabled(this.busy).text_color(colors.foreground)));
  }

  form() {
    const colors = color();
    if (this.source === "github") return v_flex().gap(16)
      .child(this.space(t("GitHub address"), this.address))
      .child(this.space(t("Target folder"), this.target));
    if (this.source === "empty") return this.space(t("Folder to create"), this.folder);
    return v_flex().gap(12)
      .child(h_flex().items_end().gap(8)
        .child(this.space(t("Folder path"), this.path).flex_1().min_w_0())
        .child(button("new-select", t("Choose folder"), (cx) => this.select(cx), { closed: this.busy }).h(40).rounded(pill(40))))
      .child(this.space(t("Project name"), this.name))
      .child(Button.new("new-board").flex().flex_none().items_center().justify_start().w_full().gap(8).h(28).rounded(radius("chip")).cursor_pointer()
        .border_1().border_color("#00000000").focus((s) => s.border_color(colors.focusStroke))
        .accessibility_label(t(this.board ? "Create board file, selected" : "Create board file, not selected"))
        .disabled(this.busy)
        .on_click((_e, cx) => { if (!this.busy) { this.board = !this.board; cx.notify(); } })
        .child(div().flex().flex_none().items_center().justify_center().size(16).rounded(4).border_1()
          .border_color(this.board ? colors.accent : colors.muted)
          .when(this.board, (el) => el.bg(colors.accent).child(icon("ok", 12).text_color(colors.accent_foreground))))
        .child(div().child(t("Create a board file in the project folder"))));
  }

  render() {
    const colors = color();
    const operation = this.operation;
    const error = this.error ?? (operation?.state === "error" && operation.kind === this.source ? operation.error : null);
    const [label, action] = {
      folder: [t("Add project"), (cx) => this.add(cx)],
      github: [t("Clone and open"), (cx) => this.download(cx)],
      empty: [t("Create and open"), (cx) => this.create(cx)],
    }[this.source];
    const box = glassWindow(v_flex().id("new-project").max_h_full().min_h(0).p(16).gap(16).rounded(radius("panel"))
      .border_1().border_color(colors.border).bg(colors.popover).text_size(14).text_color(colors.foreground)
      .child(heading(t("Add new project")))
      .child(key("source", SOURCES.map(([k, name]) => [k, t(name)]), this.source, (k, cx) => {
        if (this.busy) return;
        this.source = k;
        this.error = null;
        cx.notify();
      }, { left: true }))
      .child(v_flex().id("new-body").flex_shrink(1).min_h(0).gap(12).overflow_y_scroll()
        .child(this.form())
        .when(this.busy && this.source !== "folder", (el) => el.child(skeleton()))
        .when(Boolean(error), (el) => el.child(message(t("Couldn't add the project"), error, { error: true, kind: "innerCard" }))))
      .child(h_flex().flex_none().gap(8)
        .child(button("new-confirm", this.busy ? t("Wait…") : label, action, { primary: true, closed: this.busy }))
        .child(button("new-cancel", t("Cancel"), () => this.dismiss()))));
    // A centered 76% dialog starts 12% below the top.
    return v_flex().size_full().child(box);
  }
}
