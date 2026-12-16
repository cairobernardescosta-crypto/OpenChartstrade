import {
  CandlestickChart,
  Crosshair,
  GripVertical,
  HardDrive,
  Newspaper,
  Palette,
  RotateCcw,
  Volume2,
  Target,
  X,
} from "lucide-react";
import { isHyperliquidMode } from "../../hyperliquid/ui/mode.ts";
import { createContext,useContext,useState, type ReactNode } from "react";
import { type ChartPreferences, type VisualChartScope, updateChartPreferences } from "../../hooks/useChartPreferences.ts";
import { useDragOffset } from "../../hooks/useDragOffset.ts";
import { cn } from "../../lib/utils.ts";
import { CHART_COLORS, type ChartColors } from "./constants.ts";
import { playSound } from "../../services/audio.ts";
import { SoundSettingsTab } from "./SoundSettingsTab.tsx";
import { WorkspaceMemoryTab } from "./WorkspaceMemoryTab.tsx";

// ── Chart Settings dialog ─────────────────────────────────────────────────────
// Opened from the chart context menu. Every control writes straight through
// updateChartPreferences, which broadcasts to all useChartPreferences
// subscribers — the chart applies changes live, no Save button needed.
// The dialog is draggable by its header so it can be moved off the chart area.

const ScopeContext=createContext<VisualChartScope>("primary");
function useScopedSetter(){const scope=useContext(ScopeContext);return (patch:Partial<ChartPreferences>)=>updateChartPreferences(patch,scope);}
export interface ChartSettingsDialogProps {
  indicatorScope?:VisualChartScope;
  open: boolean;
  onClose: () => void;
  prefs: ChartPreferences;
  isDark: boolean;
  activePlugins: string[];
  onTogglePlugin?: (id: string) => void;
  onOpenNewsConfig: () => void;
  /** Whether the account has challenge metrics (controls the Challenge tab note). */
  hasAccount: boolean;
  candleCorrectionStatus?: CandleCorrectionStatus;
}

export type CandleCorrectionStatus = {
  phase: "disabled" | "loading" | "active" | "estimated" | "partial" | "error";
  message: string;
};

type TabId = "appearance" | "colors" | "trading" | "events" | "sounds" | "memory" | "challenge";

const CHART_COLOR_PRESETS = [
  { name: "OpenCharts Dark", background: "#0b0e14", text: "#a7b0c0", grid: "#202634", crosshair: "#707b8e", up: "#16c784", down: "#ea3943", accent: "#f0b90b" },
  { name: "OpenCharts White", background: "#ffffff", text: "#535b66", grid: "#e8ebf0", crosshair: "#7f8997", up: "#16a673", down: "#e64b55", accent: "#d99b00" },
  { name: "411", background: "#ffffff", text: "#3f3f3f", grid: "#e5e5e5", crosshair: "#707070", up: "#404040", down: "#000000", accent: "#6b7280" },
  { name: "GitHub Dark", background: "#0d1117", text: "#c9d1d9", grid: "#21262d", crosshair: "#8b949e", up: "#3fb950", down: "#f85149", accent: "#58a6ff" },
  { name: "GitHub Light", background: "#ffffff", text: "#24292f", grid: "#d8dee4", crosshair: "#6e7781", up: "#1a7f37", down: "#cf222e", accent: "#0969da" },
  { name: "Vercel", background: "#000000", text: "#ededed", grid: "#222222", crosshair: "#777777", up: "#00d084", down: "#ff4d4f", accent: "#ffffff" },
  { name: "Claude", background: "#1e1b18", text: "#e8dfd5", grid: "#37312b", crosshair: "#9b8d7e", up: "#8fbf9f", down: "#d97757", accent: "#e5a36f" },
  { name: "Muse", background: "#151124", text: "#ded8f2", grid: "#302943", crosshair: "#9486b8", up: "#42d6a4", down: "#ff668f", accent: "#a78bfa" },
  { name: "Ocean", background: "#071923", text: "#c4dce8", grid: "#173646", crosshair: "#719bad", up: "#25d0ab", down: "#ff6b70", accent: "#42b8ff" },
  { name: "Forest", background: "#101a16", text: "#d2e3d8", grid: "#263a30", crosshair: "#829b8d", up: "#76d69a", down: "#f07868", accent: "#c5d86d" },
  { name: "Sunset", background: "#20151b", text: "#f0dfe3", grid: "#3b2730", crosshair: "#a7848e", up: "#54d6ac", down: "#ff657a", accent: "#ffb454" },
] as const;

const TABS: Array<{ id: TabId; label: string; icon: ReactNode }> = [
  { id: "appearance", label: "Appearance", icon: <CandlestickChart className="h-3.5 w-3.5" /> },
  { id: "colors", label: "Colors", icon: <Palette className="h-3.5 w-3.5" /> },
  { id: "trading", label: "Trading", icon: <Crosshair className="h-3.5 w-3.5" /> },
  { id: "events", label: "Events", icon: <Newspaper className="h-3.5 w-3.5" /> },
  { id: "sounds", label: "Efeitos sonoros", icon: <Volume2 className="h-3.5 w-3.5" /> },
  { id: "memory", label: "Memória do ambiente", icon: <HardDrive className="h-3.5 w-3.5" /> },
  { id: "challenge", label: "Challenge", icon: <Target className="h-3.5 w-3.5" /> },
];

/** Per-tab "Reset to defaults" payloads. Events tab has none (plugin-driven). */
const RESET_BY_TAB: Partial<Record<TabId, Partial<ChartPreferences>>> = {
  appearance: {
    showWicks: true,
    showCandleBorders: true,
    showVolume: true,
    showGrid: true,
    showWatermark: true,
    showCountdown: true,
    showOhlcLegend: true,
  },
  colors: {
    candleUpColor: "",
    candleDownColor: "",
    colorBackground: "",
    colorGrid: "",
    colorScaleText: "",
    colorCrosshair: "",
    colorBidLine: "",
    colorAskLine: "",
    colorPositionLong: "",
    colorPositionShort: "",
    colorOrderLine: "",
    colorTpLine: "",
    colorSlLine: "",
  },
  trading: { showBidLine: true, showAskLine: true, overlayPositionsOnChart: true },
  challenge: {
    challengeOverlay: true,
    challengeDailyLossLine: true,
    challengeMaxDrawdownLine: true,
    challengeProfitTargetLine: true,
  },
};

function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  // In-flow flex knob with explicit p-0/border-0 — relying on absolute
  // positioning let the browser's default button padding push the knob off
  // the track, which is what made these render misaligned.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        "inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-0 p-0 transition-colors",
        checked ? "bg-primary" : "bg-secondary",
      )}
    >
      <span
        className={cn(
          "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-[2px]",
        )}
      />
    </button>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-4 py-2", disabled && "opacity-40")}>
      <div className="min-w-0">
        <div className="text-xs text-foreground">{label}</div>
        {hint && <div className="text-[10px] text-muted-foreground">{hint}</div>}
      </div>
      <Switch checked={checked} onChange={disabled ? () => undefined : onChange} />
    </div>
  );
}

function ColorSwatch({
  value,
  fallback,
  onChange,
}: {
  value: string;
  fallback: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="color"
      value={value || fallback}
      onChange={(e) => onChange(e.target.value)}
      className="h-6 w-8 cursor-pointer rounded-full border border-border bg-transparent p-0"
    />
  );
}

function ColorRow({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  /** Stored override; empty string means "theme default". */
  value: string;
  fallback: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="text-xs text-foreground">{label}</div>
      <div className="flex items-center gap-2">
        <ColorSwatch value={value} fallback={fallback} onChange={onChange} />
        {value && (
          <button
            onClick={() => onChange("")}
            className="text-[10px] text-muted-foreground hover:text-foreground"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}

/** Two swatches on one row (e.g. long/short, up/down). */
function ColorPairRow({
  label,
  a,
  b,
}: {
  label: string;
  a: { value: string; fallback: string; onChange: (v: string) => void };
  b: { value: string; fallback: string; onChange: (v: string) => void };
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="text-xs text-foreground">{label}</div>
      <div className="flex items-center gap-1.5">
        <ColorSwatch {...a} />
        <ColorSwatch {...b} />
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground first:mt-0">
      {children}
    </div>
  );
}

function AppearanceTab({ prefs, candleCorrectionStatus }: { prefs: ChartPreferences; candleCorrectionStatus?: CandleCorrectionStatus }) {
  const set = useScopedSetter();
  return (
    <div>
      <SectionTitle>Candles</SectionTitle>
      <ToggleRow label="Wicks" checked={prefs.showWicks} onChange={(v) => set({ showWicks: v })} />
      <ToggleRow
        label="Candle borders"
        checked={prefs.showCandleBorders}
        onChange={(v) => set({ showCandleBorders: v })}
      />
      <ToggleRow
        label="Candle corrector"
        hint="Marks up to 48 detached opens in amber; each gap gets a labeled chart marker. The display aligns open to the prior close; indicators use original OHLC."
        checked={prefs.candleCorrectionEnabled}
        onChange={(v) => set({ candleCorrectionEnabled: v })}
      />
      {candleCorrectionStatus && (
        <div role={candleCorrectionStatus.phase === "error" ? "alert" : "status"} className="-mt-1 mb-2 flex items-center gap-2 text-[10px] text-muted-foreground">
          <span className={cn("shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold tracking-wide", candleCorrectionStatus.phase === "active" && "border-emerald-500/40 bg-emerald-500/10 text-emerald-400", candleCorrectionStatus.phase === "estimated" && "border-amber-500/40 bg-amber-500/10 text-amber-400", candleCorrectionStatus.phase === "loading" && "animate-pulse border-sky-500/40 bg-sky-500/10 text-sky-400", candleCorrectionStatus.phase === "disabled" && "border-border bg-secondary text-muted-foreground", (candleCorrectionStatus.phase === "partial" || candleCorrectionStatus.phase === "error") && "border-amber-500/40 bg-amber-500/10 text-amber-400")}>
            {candleCorrectionStatus.phase === "active" ? "ATIVO" : candleCorrectionStatus.phase === "estimated" ? "ESTIMADO" : candleCorrectionStatus.phase === "loading" ? "CARREGANDO" : candleCorrectionStatus.phase === "disabled" ? "DESATIVADO" : candleCorrectionStatus.phase === "partial" ? "LACUNAS" : "FALHA"}
          </span>
          <span>{candleCorrectionStatus.message}</span>
        </div>
      )}
      <SectionTitle>Chart elements</SectionTitle>
      <ToggleRow
        label="Volume"
        hint="Histogram at the bottom of the chart"
        checked={prefs.showVolume}
        onChange={(v) => set({ showVolume: v })}
      />
      <ToggleRow
        label="Grid lines"
        checked={prefs.showGrid}
        onChange={(v) => set({ showGrid: v })}
      />
      <ToggleRow
        label="Symbol watermark"
        checked={prefs.showWatermark}
        onChange={(v) => set({ showWatermark: v })}
      />
      <ToggleRow
        label="Candle countdown"
        hint="Time remaining until the bar closes"
        checked={prefs.showCountdown}
        onChange={(v) => set({ showCountdown: v })}
      />
      <ToggleRow
        label="OHLC legend"
        checked={prefs.showOhlcLegend}
        onChange={(v) => set({ showOhlcLegend: v })}
      />
    </div>
  );
}

function ElementColorRows({ prefs, theme }: { prefs: ChartPreferences; theme: ChartColors }) {
  const set = useScopedSetter();
  return (
    <>
      <SectionTitle>Chart elements</SectionTitle>
      <ColorRow
        label="Background"
        value={prefs.colorBackground}
        fallback={theme.background}
        onChange={(v) => set({ colorBackground: v })}
      />
      <ColorRow
        label="Grid"
        value={prefs.colorGrid}
        fallback={theme.grid}
        onChange={(v) => set({ colorGrid: v })}
      />
      <ColorRow
        label="Scales text"
        value={prefs.colorScaleText}
        fallback={theme.text}
        onChange={(v) => set({ colorScaleText: v })}
      />
      <ColorRow
        label="Crosshair"
        value={prefs.colorCrosshair}
        fallback={theme.crosshair}
        onChange={(v) => set({ colorCrosshair: v })}
      />
    </>
  );
}

function LineColorRows({ prefs, theme }: { prefs: ChartPreferences; theme: ChartColors }) {
  const set = useScopedSetter();
  return (
    <>
      <SectionTitle>Price &amp; order lines</SectionTitle>
      <ColorRow
        label="Bid line"
        value={prefs.colorBidLine}
        fallback={theme.bidLine}
        onChange={(v) => set({ colorBidLine: v })}
      />
      <ColorRow
        label="Ask line"
        value={prefs.colorAskLine}
        fallback={theme.askLine}
        onChange={(v) => set({ colorAskLine: v })}
      />
      <ColorPairRow
        label="Open positions"
        a={{
          value: prefs.colorPositionLong,
          fallback: theme.positionLong,
          onChange: (v) => set({ colorPositionLong: v }),
        }}
        b={{
          value: prefs.colorPositionShort,
          fallback: theme.positionShort,
          onChange: (v) => set({ colorPositionShort: v }),
        }}
      />
      <ColorRow
        label="Pending orders"
        value={prefs.colorOrderLine}
        fallback={theme.orderLine}
        onChange={(v) => set({ colorOrderLine: v })}
      />
      <ColorRow
        label="Take profit"
        value={prefs.colorTpLine}
        fallback={theme.tpLine}
        onChange={(v) => set({ colorTpLine: v })}
      />
      <ColorRow
        label="Stop loss"
        value={prefs.colorSlLine}
        fallback={theme.slLine}
        onChange={(v) => set({ colorSlLine: v })}
      />
    </>
  );
}

function ColorsTab({ prefs, isDark }: { prefs: ChartPreferences; isDark: boolean }) {
  const theme = isDark ? CHART_COLORS.dark : CHART_COLORS.light;
  const set = useScopedSetter();
  return (
    <div>
      <SectionTitle>Setups prontos</SectionTitle>
      <p className="mb-2 text-[10px] text-muted-foreground">
        Paletas inspiradas em temas conhecidos. Aplicar uma delas oculta as linhas de grade e mantém o símbolo visível.
      </p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {CHART_COLOR_PRESETS.map((preset) => (
          <button
            key={preset.name}
            type="button"
            title={`Aplicar tema ${preset.name}`}
            onClick={() => set({
              colorBackground: preset.background,
              colorGrid: preset.grid,
              colorScaleText: preset.text,
              colorCrosshair: preset.crosshair,
              colorBidLine: preset.up,
              colorAskLine: preset.down,
              colorPositionLong: preset.up,
              colorPositionShort: preset.down,
              colorOrderLine: preset.accent,
              colorTpLine: preset.up,
              colorSlLine: preset.down,
              candleUpColor: preset.up,
              candleDownColor: preset.down,
              showGrid: false,
              showWatermark: true,
            })}
            className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-2 text-left text-[11px] text-foreground hover:border-primary/60 hover:bg-secondary/60"
          >
            <span>{preset.name}</span>
            <span className="flex shrink-0 gap-1" aria-hidden="true">
              {[preset.background, preset.up, preset.down, preset.accent].map((color) => (
                <span key={color} className="h-3.5 w-3.5 rounded-full border border-white/15" style={{ backgroundColor: color }} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <ElementColorRows prefs={prefs} theme={theme} />
      <LineColorRows prefs={prefs} theme={theme} />
      <SectionTitle>Candles</SectionTitle>
      <ColorPairRow
        label="Candle body, border &amp; wick"
        a={{
          value: prefs.candleUpColor,
          fallback: theme.up,
          onChange: (v) => set({ candleUpColor: v }),
        }}
        b={{
          value: prefs.candleDownColor,
          fallback: theme.down,
          onChange: (v) => set({ candleDownColor: v }),
        }}
      />
    </div>
  );
}

function TradingTab({ prefs }: { prefs: ChartPreferences }) {
  const set = useScopedSetter();
  return (
    <div>
      <SectionTitle>Price lines</SectionTitle>
      <ToggleRow
        label="Bid line"
        checked={prefs.showBidLine}
        onChange={(v) => set({ showBidLine: v })}
      />
      <ToggleRow
        label="Ask line"
        checked={prefs.showAskLine}
        onChange={(v) => set({ showAskLine: v })}
      />
      <SectionTitle>Positions &amp; orders</SectionTitle>
      <ToggleRow
        label="Show positions and orders on chart"
        hint="Entry, TP and SL lines with drag-to-edit"
        checked={prefs.overlayPositionsOnChart}
        onChange={(v) => set({ overlayPositionsOnChart: v })}
      />
    </div>
  );
}

function EventsTab({
  activePlugins,
  onTogglePlugin,
  onOpenNewsConfig,
  onClose,
}: {
  activePlugins: string[];
  onTogglePlugin?: (id: string) => void;
  onOpenNewsConfig: () => void;
  onClose: () => void;
}) {
  return (
    <div>
      <SectionTitle>Sessions</SectionTitle>
      <ToggleRow
        label="Session breaks"
        hint="Vertical line at each trading-day boundary (intraday only)"
        checked={activePlugins.includes("session-breaks")}
        disabled={!onTogglePlugin}
        onChange={() => onTogglePlugin?.("session-breaks")}
      />
      <ToggleRow
        label="Session highlighting"
        hint="Shade Asia / London / New York forex sessions"
        checked={activePlugins.includes("session")}
        disabled={!onTogglePlugin}
        onChange={() => onTogglePlugin?.("session")}
      />
      <SectionTitle>News</SectionTitle>
      <button
        onClick={() => {
          onClose();
          onOpenNewsConfig();
        }}
        className="mt-1 rounded border border-border px-3 py-1.5 text-xs text-foreground hover:bg-secondary"
      >
        Configure news overlay…
      </button>
      <p className="mt-2 text-[10px] text-muted-foreground">
        Impact filter, event markers and no-trade window shading are configured in the news overlay
        dialog.
      </p>
    </div>
  );
}

function ChallengeTab({ prefs, hasAccount }: { prefs: ChartPreferences; hasAccount: boolean }) {
  const set = useScopedSetter();
  const master = prefs.challengeOverlay;
  return (
    <div>
      <SectionTitle>Challenge levels on chart</SectionTitle>
      <ToggleRow
        label="Show challenge levels"
        hint="Projects your account's rule thresholds onto the chart as price lines"
        checked={master}
        onChange={(v) => set({ challengeOverlay: v })}
      />
      <ToggleRow
        label="Daily loss limit"
        checked={prefs.challengeDailyLossLine}
        disabled={!master}
        onChange={(v) => set({ challengeDailyLossLine: v })}
      />
      <ToggleRow
        label="Max drawdown"
        checked={prefs.challengeMaxDrawdownLine}
        disabled={!master}
        onChange={(v) => set({ challengeMaxDrawdownLine: v })}
      />
      <ToggleRow
        label="Profit target"
        checked={prefs.challengeProfitTargetLine}
        disabled={!master}
        onChange={(v) => set({ challengeProfitTargetLine: v })}
      />
      <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
        Lines appear while you have an open position in the charted symbol — the price at which your
        equity would hit each limit is computed from your net exposure and moves with every tick.
        {!hasAccount && " Select an account to enable."}
      </p>
    </div>
  );
}

function TabBody({
  tab,
  props,
}: {
  tab: TabId;
  props: Pick<
    ChartSettingsDialogProps,
    "prefs" | "isDark" | "activePlugins" | "onTogglePlugin" | "onOpenNewsConfig" | "hasAccount" | "candleCorrectionStatus"
  > & { onClose: () => void };
}) {
  if (tab === "appearance") return <AppearanceTab prefs={props.prefs} candleCorrectionStatus={props.candleCorrectionStatus} />;
  if (tab === "colors") return <ColorsTab prefs={props.prefs} isDark={props.isDark} />;
  if (tab === "trading") return <TradingTab prefs={props.prefs} />;
  if (tab === "events") {
    return (
      <EventsTab
        activePlugins={props.activePlugins}
        onTogglePlugin={props.onTogglePlugin}
        onOpenNewsConfig={props.onOpenNewsConfig}
        onClose={props.onClose}
      />
    );
  }
  if (tab === "sounds") return <SoundSettingsTab />;
  if (tab === "memory") return <WorkspaceMemoryTab />;
  return <ChallengeTab prefs={props.prefs} hasAccount={props.hasAccount} />;
}

export function ChartSettingsDialog(props: ChartSettingsDialogProps) {
  const { open, onClose } = props;
  const [tab, setTab] = useState<TabId>("appearance");
  const drag = useDragOffset();
  if (!open) return null;

  const close = () => {
    drag.reset();
    void playSound("ui", "interface");
    onClose();
  };
  const resetPayload = RESET_BY_TAB[tab];
  // Challenge-rule levels belong to prop-firm accounts; a brokerage account has none.
  const tabs = isHyperliquidMode() ? TABS.filter((t) => t.id !== "challenge") : TABS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={close}
    >
      <div
        className="flex h-[440px] w-[560px] max-w-[94vw] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl"
        style={drag.style}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle header */}
        <div
          onPointerDown={drag.onPointerDown}
          className="flex cursor-grab select-none items-center justify-between border-b border-border px-3 py-2.5 active:cursor-grabbing"
        >
          <div className="flex items-center gap-1.5">
            <GripVertical className="h-3.5 w-3.5 text-muted-foreground/60" />
            <h2 className="text-sm font-semibold text-foreground">Chart Settings</h2>
          </div>
          <button onClick={close} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="w-36 shrink-0 border-r border-border p-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => { setTab(t.id); void playSound("ui", "interface"); }}
                className={cn(
                  "flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs transition-colors",
                  tab === t.id
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            <ScopeContext.Provider value={props.indicatorScope??"primary"}><TabBody tab={tab} props={{ ...props, onClose: close }} /></ScopeContext.Provider>
          </div>
        </div>
        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-3 py-2">
          {resetPayload ? (
            <button
              onClick={() => updateChartPreferences(resetPayload,props.indicatorScope??"primary")}
              className="flex items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" />
              Reset to defaults
            </button>
          ) : (
            <span />
          )}
          <button
            onClick={close}
            className="rounded bg-secondary px-3 py-1 text-xs text-foreground hover:bg-secondary/70"
          >
            Ok
          </button>
        </div>
      </div>
    </div>
  );
}
