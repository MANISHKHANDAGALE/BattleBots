export type TouchAction = "attack" | "dash" | "side" | "emp" | "patch" | "item" | "ult";

export interface TouchControlSlot {
  id: string;
  label: string;
  xPct: number; // 0..100 viewport width percentage (anchor-relative for all phones/tablets)
  yPct: number; // 0..100 viewport height percentage
  scale: number; // 0.7..1.45
  opacity: number; // 0.35..1.0
  hidden: boolean;
  action?: TouchAction;
}

export type TouchPresetName = "thumb-arc" | "lefty" | "claw";

const STORAGE_KEY = "bb_touch_layout_v1";

const ACTION_LABELS: Record<TouchAction, string> = {
  attack: "ATK",
  dash: "DASH",
  side: "SIDE",
  emp: "EMP",
  patch: "HEAL",
  item: "ITEM",
  ult: "ULT",
};

export const TOUCH_PRESETS: Record<TouchPresetName, TouchControlSlot[]> = {
  "thumb-arc": [
    { id: "joystick-zone", label: "JOY", xPct: 14, yPct: 76, scale: 1.0, opacity: 0.92, hidden: false },
    { id: "t-atk", label: "ATK", xPct: 88, yPct: 80, scale: 1.15, opacity: 0.95, hidden: false, action: "attack" },
    { id: "t-dash", label: "DASH", xPct: 75, yPct: 84, scale: 1.0, opacity: 0.88, hidden: false, action: "dash" },
    { id: "t-side", label: "SIDE", xPct: 76, yPct: 68, scale: 0.96, opacity: 0.88, hidden: false, action: "side" },
    { id: "t-emp", label: "EMP", xPct: 89, yPct: 61, scale: 0.96, opacity: 0.88, hidden: false, action: "emp" },
    { id: "t-patch", label: "HEAL", xPct: 64, yPct: 76, scale: 0.9, opacity: 0.85, hidden: false, action: "patch" },
    { id: "t-item", label: "ITEM", xPct: 65, yPct: 58, scale: 0.9, opacity: 0.85, hidden: false, action: "item" },
    { id: "t-ult", label: "ULT", xPct: 80, yPct: 50, scale: 1.02, opacity: 0.92, hidden: false, action: "ult" },
  ],
  lefty: [
    { id: "joystick-zone", label: "JOY", xPct: 86, yPct: 76, scale: 1.0, opacity: 0.92, hidden: false },
    { id: "t-atk", label: "ATK", xPct: 12, yPct: 80, scale: 1.15, opacity: 0.95, hidden: false, action: "attack" },
    { id: "t-dash", label: "DASH", xPct: 25, yPct: 84, scale: 1.0, opacity: 0.88, hidden: false, action: "dash" },
    { id: "t-side", label: "SIDE", xPct: 24, yPct: 68, scale: 0.96, opacity: 0.88, hidden: false, action: "side" },
    { id: "t-emp", label: "EMP", xPct: 11, yPct: 61, scale: 0.96, opacity: 0.88, hidden: false, action: "emp" },
    { id: "t-patch", label: "HEAL", xPct: 36, yPct: 76, scale: 0.9, opacity: 0.85, hidden: false, action: "patch" },
    { id: "t-item", label: "ITEM", xPct: 35, yPct: 58, scale: 0.9, opacity: 0.85, hidden: false, action: "item" },
    { id: "t-ult", label: "ULT", xPct: 20, yPct: 50, scale: 1.02, opacity: 0.92, hidden: false, action: "ult" },
  ],
  claw: [
    { id: "joystick-zone", label: "JOY", xPct: 14, yPct: 78, scale: 1.05, opacity: 0.9, hidden: false },
    { id: "t-atk", label: "ATK", xPct: 88, yPct: 79, scale: 1.2, opacity: 0.95, hidden: false, action: "attack" },
    { id: "t-dash", label: "DASH", xPct: 88, yPct: 28, scale: 1.02, opacity: 0.9, hidden: false, action: "dash" },
    { id: "t-side", label: "SIDE", xPct: 12, yPct: 28, scale: 1.02, opacity: 0.9, hidden: false, action: "side" },
    { id: "t-emp", label: "EMP", xPct: 76, yPct: 78, scale: 0.95, opacity: 0.88, hidden: false, action: "emp" },
    { id: "t-patch", label: "HEAL", xPct: 24, yPct: 28, scale: 0.9, opacity: 0.84, hidden: false, action: "patch" },
    { id: "t-item", label: "ITEM", xPct: 76, yPct: 28, scale: 0.9, opacity: 0.84, hidden: false, action: "item" },
    { id: "t-ult", label: "ULT", xPct: 88, yPct: 58, scale: 1.04, opacity: 0.94, hidden: false, action: "ult" },
  ],
};

function cloneSlots(slots: TouchControlSlot[]): TouchControlSlot[] {
  return slots.map((s) => ({ ...s }));
}

export class TouchLayoutManager {
  public slots: TouchControlSlot[];
  private selectedId: string | null = null;
  private editing = false;
  private overlayEl: HTMLElement | null = null;
  private propEl: HTMLElement | null = null;
  private scaleInput: HTMLInputElement | null = null;
  private opacityInput: HTMLInputElement | null = null;
  private hideBtn: HTMLButtonElement | null = null;
  private actionSelect: HTMLSelectElement | null = null;
  private selectedLabelEl: HTMLElement | null = null;

  constructor(private onActionTrigger: (action: TouchAction, pressed: boolean) => void) {
    this.slots = this.load();
  }

  private load(): TouchControlSlot[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TouchControlSlot[];
        if (Array.isArray(parsed) && parsed.length >= 4) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return cloneSlots(TOUCH_PRESETS["thumb-arc"]);
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.slots));
    } catch {
      // ignore storage errors
    }
  }

  public applyPreset(name: TouchPresetName): void {
    this.slots = cloneSlots(TOUCH_PRESETS[name]);
    this.save();
    this.applyToDom();
    this.syncPropPanel();
  }

  public getActionForButton(btnId: string): TouchAction | undefined {
    return this.slots.find((s) => s.id === btnId)?.action;
  }

  public isEditing(): boolean {
    return this.editing;
  }

  public applyToDom(): void {
    const touchRoot = document.getElementById("touch-controls");
    if (!touchRoot) return;
    touchRoot.classList.add("custom-layout-active");
    for (const s of this.slots) {
      const el = document.getElementById(s.id);
      if (!el) continue;
      el.style.position = "fixed";
      el.style.left = `${s.xPct}%`;
      el.style.top = `${s.yPct}%`;
      el.style.right = "auto";
      el.style.bottom = "auto";
      el.style.transform = `translate(-50%, -50%) scale(${s.scale})`;
      el.style.opacity = s.hidden ? (this.editing ? "0.28" : "0") : `${s.opacity}`;
      el.style.pointerEvents = s.hidden && !this.editing ? "none" : "auto";
      el.classList.toggle("tc-editing-selected", this.editing && this.selectedId === s.id);
      if (s.action && el.tagName === "BUTTON") {
        el.textContent = ACTION_LABELS[s.action];
      }
    }
  }

  public bindButtons(): void {
    for (const s of this.slots) {
      if (!s.action) continue;
      const el = document.getElementById(s.id);
      if (!el) continue;
      el.addEventListener("pointerdown", () => {
        if (this.editing) return;
        const act = this.getActionForButton(s.id);
        if (act) this.onActionTrigger(act, true);
      });
      const release = () => {
        if (this.editing) return;
        const act = this.getActionForButton(s.id);
        if (act) this.onActionTrigger(act, false);
      };
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", release);
      el.addEventListener("pointerleave", release);
    }
    this.applyToDom();
  }

  public openEditor(): void {
    this.editing = true;
    document.body.classList.add("touch-edit-mode");
    this.mountOverlay();
    this.selectedId = this.slots[1]?.id ?? this.slots[0]?.id ?? null;
    this.applyToDom();
    this.syncPropPanel();
  }

  public closeEditor(saveChanges = true): void {
    this.editing = false;
    document.body.classList.remove("touch-edit-mode");
    if (saveChanges) this.save();
    this.overlayEl?.remove();
    this.overlayEl = null;
    this.applyToDom();
  }

  private syncPropPanel(): void {
    if (!this.propEl) return;
    const slot = this.slots.find((s) => s.id === this.selectedId);
    if (!slot) {
      this.propEl.classList.add("hidden");
      return;
    }
    this.propEl.classList.remove("hidden");
    if (this.selectedLabelEl) this.selectedLabelEl.textContent = slot.action ? ACTION_LABELS[slot.action] : slot.label;
    if (this.scaleInput) this.scaleInput.value = `${Math.round(slot.scale * 100)}`;
    if (this.opacityInput) this.opacityInput.value = `${Math.round(slot.opacity * 100)}`;
    if (this.hideBtn) this.hideBtn.textContent = slot.hidden ? "SHOW" : "HIDE";
    if (this.actionSelect) {
      this.actionSelect.disabled = !slot.action;
      if (slot.action) this.actionSelect.value = slot.action;
    }
  }

  private mountOverlay(): void {
    this.overlayEl?.remove();
    const wrap = document.createElement("div");
    wrap.id = "touch-editor-overlay";
    wrap.innerHTML = `
      <div class="te-toolbar">
        <div class="te-presets">
          <button data-preset="thumb-arc">THUMB-ARC</button>
          <button data-preset="lefty">LEFTY</button>
          <button data-preset="claw">CLAW</button>
        </div>
        <div class="te-actions">
          <button id="te-reset">RESET</button>
          <button id="te-save" class="te-save-btn">SAVE &amp; DONE</button>
        </div>
      </div>
      <div class="te-props" id="te-props">
        <strong id="te-sel-name">ATK</strong>
        <label>SIZE <input id="te-scale" type="range" min="70" max="145" value="100" /></label>
        <label>OPACITY <input id="te-opacity" type="range" min="35" max="100" value="90" /></label>
        <label>BIND
          <select id="te-action">
            <option value="attack">ATK</option>
            <option value="dash">DASH</option>
            <option value="side">SIDE</option>
            <option value="emp">EMP</option>
            <option value="patch">HEAL</option>
            <option value="item">ITEM</option>
            <option value="ult">ULT</option>
          </select>
        </label>
        <button id="te-hide">HIDE</button>
      </div>
      <div class="te-tip">Drag any button or joystick to move • Tap to resize, hide or remap</div>
    `;
    document.body.appendChild(wrap);
    this.overlayEl = wrap;
    this.propEl = wrap.querySelector("#te-props");
    this.scaleInput = wrap.querySelector("#te-scale");
    this.opacityInput = wrap.querySelector("#te-opacity");
    this.hideBtn = wrap.querySelector("#te-hide");
    this.actionSelect = wrap.querySelector("#te-action");
    this.selectedLabelEl = wrap.querySelector("#te-sel-name");

    wrap.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => this.applyPreset(btn.dataset.preset as TouchPresetName));
    });
    wrap.querySelector("#te-reset")?.addEventListener("click", () => this.applyPreset("thumb-arc"));
    wrap.querySelector("#te-save")?.addEventListener("click", () => this.closeEditor(true));

    this.scaleInput?.addEventListener("input", () => {
      const slot = this.slots.find((s) => s.id === this.selectedId);
      if (!slot || !this.scaleInput) return;
      slot.scale = Number(this.scaleInput.value) / 100;
      this.applyToDom();
    });
    this.opacityInput?.addEventListener("input", () => {
      const slot = this.slots.find((s) => s.id === this.selectedId);
      if (!slot || !this.opacityInput) return;
      slot.opacity = Number(this.opacityInput.value) / 100;
      this.applyToDom();
    });
    this.hideBtn?.addEventListener("click", () => {
      const slot = this.slots.find((s) => s.id === this.selectedId);
      if (!slot) return;
      slot.hidden = !slot.hidden;
      this.applyToDom();
      this.syncPropPanel();
    });
    this.actionSelect?.addEventListener("change", () => {
      const slot = this.slots.find((s) => s.id === this.selectedId);
      if (!slot || !slot.action || !this.actionSelect) return;
      slot.action = this.actionSelect.value as TouchAction;
      this.applyToDom();
      this.syncPropPanel();
    });

    // Enable smooth drag-to-reposition on every control slot
    for (const slot of this.slots) {
      const el = document.getElementById(slot.id);
      if (!el) continue;
      let dragging = false;
      const onDown = (e: PointerEvent) => {
        if (!this.editing) return;
        e.stopPropagation();
        dragging = true;
        this.selectedId = slot.id;
        el.setPointerCapture(e.pointerId);
        this.applyToDom();
        this.syncPropPanel();
      };
      const onMove = (e: PointerEvent) => {
        if (!this.editing || !dragging) return;
        e.stopPropagation();
        slot.xPct = Math.max(6, Math.min(94, (e.clientX / window.innerWidth) * 100));
        slot.yPct = Math.max(12, Math.min(92, (e.clientY / window.innerHeight) * 100));
        this.applyToDom();
      };
      const onUp = () => {
        dragging = false;
      };
      el.addEventListener("pointerdown", onDown);
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
    }
  }
}
