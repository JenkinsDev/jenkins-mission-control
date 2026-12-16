// "Pair a phone": makes a one-time pairing code on this computer, shows its
// QR and code, watches for a phone to pair, and lists paired phones.

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, exec, home, props, theme } from "herdr";
import {
  ERROR_TEXTS,
  QR_BORDER,
  QR_SIZE,
  classifyPairError,
  codeGroups,
  countdownText,
  errorText,
  isBridgeHealth,
  newPairedDevice,
  pairedDateText,
  qrRuns,
  viewState,
} from "./view.js";

const BRIDGE = ".local/share/jenkins-mission-control/extras/bridge/bridge.mjs";
const HEALTH_URL = "http://127.0.0.1:4318/health";
const POLL_MS = 2000;
const INSTRUCTION = "Open Mission Control on your phone, tap Machines, then Scan a code. Or type this code and address.";

class Qr extends View {
  init(p) {
    this.rows = p?.rows ?? [];
    this.size = p?.size ?? QR_SIZE;
  }

  render() {
    const layout = qrRuns(this.rows, this.size, QR_BORDER);
    return div().w(layout.side).h(layout.side).relative().rounded(12).bg("#ffffff").overflow_hidden()
      .children(layout.runs.map((run) =>
        div().absolute().left(run.x).top(run.y).w(run.w).h(run.h).bg("#12121f")));
  }
}

export default class PairPhone extends View {
  init(_props, cx) {
    this.phase = "loading"; // loading | code | paired | error
    this.error = "";
    this.code = null;
    this.url = "";
    this.expiresAt = null;
    this.qr = null;
    this.pairing = undefined; // undefined until read after the code was made
    this.missingPolls = 0;
    this.devices = [];
    this.knownIds = null;
    this.pairedDevice = null;
    this.confirmingId = null;
    this.revokingId = null;
    this.revokeError = "";
    this.devicesBusy = false;
    this.making = false;
    this.copied = false;
    this.copyTimer = null;
    this.pollTimer = null;
    this.ticker = null;
    this.closed = false;
    this.handle = cx.focus_handle();
    if (checking()) return;
    this.handle.focus();
    cx.spawn(async (cx) => {
      const baseline = await this.fetchDevices();
      if (this.closed) return;
      if (baseline) this.applyDevices(baseline);
      this.pollTimer = cx.timer.every(POLL_MS, (cx) => this.pollDevices(cx));
      await this.makeCode(cx);
    });
  }

  bridge() {
    return `${home()}/${BRIDGE}`;
  }

  stopTicker() {
    if (this.ticker) {
      this.ticker.cancel();
      this.ticker = null;
    }
  }

  clearCopy() {
    this.copied = false;
    if (this.copyTimer) {
      this.copyTimer.cancel();
      this.copyTimer = null;
    }
  }

  clearCode() {
    this.code = null;
    this.expiresAt = null;
    this.clearCopy();
    if (this.qr) {
      this.qr.release();
      this.qr = null;
    }
  }

  startTicker(cx) {
    this.stopTicker();
    this.ticker = cx.timer.every(1000, (cx) => {
      if (this.closed) return;
      if (this.showState().kind !== "code") {
        this.stopTicker();
        cx.notify();
        return;
      }
      cx.notify();
    });
  }

  showState() {
    return viewState({
      phase: this.phase,
      error: this.error,
      pairing: this.pairing,
      expiresAt: this.expiresAt,
      pairedName: this.pairedDevice?.name ?? "",
      now: Date.now(),
      missingPolls: this.missingPolls,
    });
  }

  async fetchDevices() {
    if (this.devicesBusy) return null;
    this.devicesBusy = true;
    try {
      const result = await exec("node", [this.bridge(), "devices", "--json"]);
      if (result.code !== 0) return null;
      return JSON.parse(result.stdout);
    } catch {
      return null;
    } finally {
      this.devicesBusy = false;
    }
  }

  applyDevices(data) {
    const devices = Array.isArray(data?.devices) ? data.devices.filter((d) => d && d.id) : [];
    const pairing = data && Object.hasOwn(data, "pairing") ? data.pairing : null;
    this.devices = devices;
    if (this.knownIds === null) {
      this.knownIds = new Set(devices.map((d) => d.id));
      this.pairing = pairing;
      return;
    }
    if (this.phase === "code") {
      const fresh = newPairedDevice(devices, this.knownIds, pairing);
      if (fresh) {
        this.pairedDevice = fresh;
        this.phase = "paired";
        this.pairing = pairing;
        this.clearCode();
        this.stopTicker();
        for (const d of devices) this.knownIds.add(d.id);
        return;
      }
      this.pairing = pairing;
      if (pairing === null) this.missingPolls += 1;
      else this.missingPolls = 0;
      if (this.missingPolls >= 2) this.stopTicker();
    } else if (this.phase === "paired") {
      this.pairing = pairing;
    }
  }

  pollDevices(cx) {
    if (this.closed || this.devicesBusy) return;
    cx.spawn(async (cx) => {
      const data = await this.fetchDevices();
      if (!data || this.closed) return;
      this.applyDevices(data);
      cx.notify();
    });
  }

  async health() {
    try {
      const res = await fetch(HEALTH_URL);
      if (!res.ok) return false;
      return isBridgeHealth(await res.json());
    } catch {
      return false;
    }
  }

  async cancelPair() {
    try {
      await exec("node", [this.bridge(), "pair", "--cancel"]);
    } catch {}
  }

  makeCode(cx) {
    if (this.closed || this.making) return;
    this.making = true;
    this.phase = "loading";
    this.error = "";
    this.pairedDevice = null;
    this.pairing = undefined;
    this.missingPolls = 0;
    this.clearCode();
    this.stopTicker();
    cx.notify();

    cx.spawn(async (cx) => {
      const fail = (message) => {
        this.making = false;
        if (this.closed) return;
        this.phase = "error";
        this.error = message;
        cx.notify();
      };

      if (!(await this.health())) {
        fail(ERROR_TEXTS.bridge);
        return;
      }
      if (this.closed) {
        this.making = false;
        return;
      }

      let result;
      try {
        result = await exec("node", [this.bridge(), "pair", "--json"]);
      } catch {
        if (this.closed) {
          this.making = false;
          await this.cancelPair();
          return;
        }
        fail(ERROR_TEXTS.node);
        return;
      }
      if (this.closed) {
        this.making = false;
        await this.cancelPair();
        return;
      }
      if (result.code !== 0) {
        fail(errorText(classifyPairError(result.stderr)));
        return;
      }

      let data = null;
      try {
        data = JSON.parse(result.stdout);
      } catch {}
      if (!data || typeof data.code !== "string" || !Array.isArray(data.qr) || typeof data.expiresAt !== "number") {
        await this.cancelPair();
        fail(ERROR_TEXTS.generic);
        return;
      }

      this.making = false;
      this.code = data.code;
      this.url = data.url ?? "";
      this.expiresAt = data.expiresAt;
      this.qr = cx.new(Qr, { rows: data.qr, size: QR_SIZE });
      this.phase = "code";
      this.pairing = undefined;
      this.missingPolls = 0;
      this.startTicker(cx);
      cx.notify();
    });
  }

  pairAgain(cx) {
    this.makeCode(cx);
  }

  copyCode(cx) {
    if (!this.code) return;
    cx.write_to_clipboard(this.code);
    this.copied = true;
    if (this.copyTimer) this.copyTimer.cancel();
    this.copyTimer = cx.timer.after(1500, (cx) => {
      this.copyTimer = null;
      this.copied = false;
      cx.notify();
    });
    cx.notify();
  }

  revoke(id, cx) {
    if (this.revokingId) return;
    cx.spawn(async (cx) => {
      this.revokingId = id;
      this.revokeError = "";
      cx.notify();
      let ok = false;
      try {
        const result = await exec("node", [this.bridge(), "revoke", id]);
        ok = result.code === 0;
      } catch {}
      if (this.closed) return;
      this.revokingId = null;
      if (ok) {
        this.devices = this.devices.filter((d) => d.id !== id);
        this.knownIds?.delete(id);
        this.confirmingId = null;
      } else {
        this.revokeError = "Couldn't remove this phone.";
      }
      cx.notify();
    });
  }

  async close() {
    this.closed = true;
    this.stopTicker();
    this.clearCopy();
    if (this.pollTimer) {
      this.pollTimer.cancel();
      this.pollTimer = null;
    }
    if (this.qr) {
      this.qr.release();
      this.qr = null;
    }
    if (checking()) return;
    await this.cancelPair();
  }

  primaryButton(t, id, label, onClick, disabled = false) {
    return h_flex().id(id).h(28).px(12).flex_none().items_center().rounded(6).cursor_pointer()
      .border(1).border_color(t.solid).bg(t.solid).text_color(t.solid_foreground).text_size(12)
      .when(disabled, (el) => el.opacity(0.5))
      .when(!disabled, (el) => el.hover((s) => s.opacity(0.88)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (!disabled) onClick(cx);
      })
      .child(label);
  }

  smallButton(t, id, label, danger, onClick, disabled = false) {
    return h_flex().id(id).h(24).px(8).flex_none().items_center().rounded(6).cursor_pointer().border(1)
      .border_color(danger ? `${t.blocked}80` : t.border)
      .bg(danger ? `${t.blocked}26` : t.raised)
      .text_color(danger ? t.blocked : t.foreground).text_size(12)
      .when(disabled, (el) => el.opacity(0.5))
      .when(!disabled, (el) => el.hover((s) => s.border_color(t.dim)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        if (!disabled) onClick(cx);
      })
      .child(label);
  }

  actionLink(t, id, label, onClick) {
    return h_flex().id(id).cursor_pointer().text_size(13).text_color(t.accent)
      .hover((s) => s.text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      })
      .child(label);
  }

  renderLoading(t) {
    return v_flex().flex_none().w_full()
      .child(v_flex().w_full().items_center().gap(16)
        .child(div().w(300).h(300).rounded(12).bg(t.raised))
        .child(h_flex().h(32).items_center().justify_center()
          .child(div().w(176).h(24).rounded(6).bg(t.raised))))
      .child(div().mt(6).h(18))
      .child(div().mt(12).text_size(13).line_height("18px").text_color(t.muted).child(INSTRUCTION))
      .child(h_flex().mt(12).w_full().h(20).items_center().justify_between()
        .child(div().w(190).h(14).rounded(4).bg(t.raised))
        .child(div().w(56).h(14).rounded(4).bg(t.raised)));
  }

  renderError(t, state, cx) {
    return v_flex().flex_none().h(300).w_full().items_center().justify_center().gap(14)
      .child(div().max_w(300).text_size(13).line_height("19px").text_center().text_color(t.foreground)
        .child(state.message))
      .child(this.primaryButton(t, "pair-retry", "Try again", (cx) => this.pairAgain(cx)));
  }

  renderPairedState(t, state, cx) {
    return v_flex().flex_none().h(300).w_full().items_center().justify_center().gap(14)
      .child(div().text_size(16).font_semibold().text_color(t.foreground).text_center()
        .child(`${state.name} is paired`))
      .child(this.primaryButton(t, "pair-another", "Pair another", (cx) => this.pairAgain(cx)));
  }

  renderStopped(t, state, cx) {
    return v_flex().flex_none().h(300).w_full().items_center().justify_center().gap(14)
      .child(div().max_w(300).text_size(14).text_center().text_color(t.foreground).child(state.message))
      .child(this.actionLink(t, "pair-new", "New code", (cx) => this.pairAgain(cx)));
  }

  renderCode(t, cx) {
    const [first, second] = codeGroups(this.code);
    const codeLine = h_flex().items_center().font_family("Geist Mono").font_weight(600).text_size(25)
      .text_color(t.foreground)
      .child(div().child(first))
      .child(div().w(12))
      .child(div().child(second));
    const copy = h_flex().id("pair-copy").h(24).px(8).flex_none().items_center().rounded(6).cursor_pointer()
      .border(1).border_color(t.border).bg(t.raised).text_size(12).text_color(this.copied ? t.foreground : t.muted)
      .hover((s) => s.text_color(t.foreground).border_color(t.dim))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.copyCode(cx);
      })
      .child(this.copied ? "Copied" : "Copy");
    return v_flex().flex_none().w_full()
      .child(v_flex().w_full().items_center().gap(16)
        .child(div().h(300).items_center().justify_center().child(this.qr))
        .child(h_flex().h(32).items_center().justify_center().gap(12).child(codeLine).child(copy)))
      .child(div().mt(6).w_full().text_center().font_family("Geist Mono").text_size(12).text_color(t.muted).child(this.url))
      .child(div().mt(12).text_size(13).line_height("18px").text_color(t.muted).child(INSTRUCTION))
      .child(h_flex().mt(12).w_full().h(20).items_center().justify_between()
        .child(div().text_size(13).text_color(t.muted).child(countdownText(this.expiresAt, Date.now())))
        .child(this.actionLink(t, "pair-new", "New code", (cx) => this.pairAgain(cx))));
  }

  renderPairing(t, state, cx) {
    if (state.kind === "loading") return this.renderLoading(t);
    if (state.kind === "error") return this.renderError(t, state, cx);
    if (state.kind === "paired") return this.renderPairedState(t, state, cx);
    if (state.kind === "stopped") return this.renderStopped(t, state, cx);
    return this.renderCode(t, cx);
  }

  deviceRow(t, device, cx) {
    const confirming = this.confirmingId === device.id;
    const removing = this.revokingId === device.id;
    const actions = confirming
      ? h_flex().gap(6).items_center()
        .child(div().text_size(12).text_color(t.muted).child("Remove?"))
        .child(this.smallButton(t, `pair-cancel-${device.id}`, "Cancel", false, (cx) => {
          this.confirmingId = null;
          this.revokeError = "";
          cx.notify();
        }, removing))
        .child(this.smallButton(t, `pair-remove-yes-${device.id}`, "Remove", true, (cx) => this.revoke(device.id, cx), removing))
      : h_flex().id(`pair-remove-${device.id}`).cursor_pointer().text_size(13).text_color(t.blocked)
        .hover((s) => s.text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.confirmingId = device.id;
          this.revokeError = "";
          cx.notify();
        })
        .child("Remove");
    return h_flex().id(`pair-device-${device.id}`).mt(8).gap(12).items_center()
      .child(svg("mods/hd-pair/phone.svg").size(15).flex_none().text_color(t.muted))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(13).font_weight(500).text_color(t.foreground).truncate().child(device.name))
        .child(div().text_size(12).text_color(t.dim).child(pairedDateText(device.createdAt, Date.now()))))
      .child(actions);
  }

  renderPaired(t, cx) {
    return v_flex().flex_1().min_h(0).w_full()
      .child(div().flex_none().text_size(12).text_color(t.dim).child("Paired phones"))
      .child(v_flex().id("pair-devices").flex_1().min_h(0).w_full().overflow_y_scrollbar()
        .when(this.devices.length === 0, (el) => el.child(
          div().mt(8).text_size(12).text_color(t.dim).child("No paired phones yet.")))
        .children(this.devices.map((device) => this.deviceRow(t, device, cx)))
        .when(Boolean(this.revokeError), (el) => el.child(
          div().mt(8).text_size(12).text_color(t.blocked).child(this.revokeError))));
  }

  render(cx) {
    const t = theme();
    const state = this.showState();
    const close = () => closeOverlay(props()?.overlay);
    return v_flex().id("pair-dialog").track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        cx.stop_propagation();
        close();
      })
      .size_full().min_h(0).p(20).bg(t.surface).text_size(13)
      .child(h_flex().flex_none().justify_between().items_center().mb(16)
        .child(div().text_size(17).font_semibold().text_color(t.foreground).child("Pair a phone"))
        .child(h_flex().id("pair-close").size(24).items_center().justify_center().rounded(6).cursor_pointer()
          .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            close();
          })
          .child(svg("mods/workspace-chrome/x.svg").size(14))))
      .child(this.renderPairing(t, state, cx))
      .child(div().flex_none().mt(18).mb(14).h(1).w_full().bg(t.border))
      .child(this.renderPaired(t, cx));
  }
}
