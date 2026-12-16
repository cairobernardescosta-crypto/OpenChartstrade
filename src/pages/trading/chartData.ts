import { useMemo } from "react";
import type { CandlestickData, HistogramData, Time } from "lightweight-charts";
import type { Candle } from "../../services/schemas.ts";
import { candleTimeSeconds, isValidOhlcv } from "../../lib/market-data/candle-integrity.ts";

type CandleRow = CandlestickData<Time> & { volume: number };

export function applyMinimalVisualCandleCorrection(
  candles: readonly CandlestickData<Time>[],
  enabled: boolean,
  windowSeconds = 18 * 60 * 60,
): { candles: CandlestickData<Time>[]; adjusted: number } {
  if (!enabled || candles.length < 3) return { candles: candles as CandlestickData<Time>[], adjusted: 0 };

  const latestTime = Number(candles[candles.length - 1]?.time);
  const windowStart = latestTime - windowSeconds;
  const recent = candles.filter((candle) => Number(candle.time) >= windowStart);
  const ranges = recent.slice(-120).map((candle) => Math.max(0, candle.high - candle.low)).filter((range) => range > 0).sort((a, b) => a - b);
  const typicalRange = ranges.length ? ranges[Math.floor(ranges.length / 2)]! : Math.abs(Number(candles[candles.length - 1]!.close)) * 0.0001;
  const referencePrice = Math.abs(Number(candles[candles.length - 1]!.close));
  const jumpThreshold = Math.max(typicalRange * 1.1, referencePrice * 0.000025);
  const maxAdjustment = Math.max(typicalRange * 0.25, referencePrice * 0.00002);
  const corrected = [...candles];
  const candidates: Array<{ index: number; jump: number }> = [];

  // A small, display-only nudge toward the previous close makes abrupt opening
  // discontinuities easier to read. The original OHLC data and indicators stay
  // untouched; amber marks every estimated candle.
  for (let index = 1; index < candles.length - 1; index += 1) {
    const current = candles[index]!;
    if (Number(current.time) < windowStart) continue;
    const previous = candles[index - 1]!;
    const jump = Number(current.open) - Number(previous.close);
    if (!Number.isFinite(jump) || Math.abs(jump) <= jumpThreshold) continue;
    candidates.push({ index, jump });
  }
  // Keep the experiment subtle: mark at most the 12 strongest opening jumps.
  candidates.sort((a, b) => Math.abs(b.jump) - Math.abs(a.jump));
  const selected = candidates.slice(0, 12);
  for (const { index, jump } of selected) {
    const current = candles[index]!;
    const amount = Math.sign(jump) * Math.min(Math.abs(jump) * 0.12, maxAdjustment);
    const open = Number(current.open) - amount;
    corrected[index] = {
      ...current,
      open,
      high: Math.max(Number(current.high), open),
      low: Math.min(Number(current.low), open),
      color: "#d6a84f",
      borderColor: "#f1c46b",
      wickColor: "#f1c46b",
    };
  }
  return { candles: selected.length > 0 ? corrected : candles as CandlestickData<Time>[], adjusted: selected.length };
}

function toCandleRow(candle: Candle): CandleRow {
  return {
    time: candleTimeSeconds(candle) as Time,
    open: Number(candle.open),
    high: Number(candle.high),
    low: Number(candle.low),
    close: Number(candle.close),
    volume: Number(candle.volume) || 0,
  };
}

// Keep the last row for each timestamp after sorting in ascending order.
function dedupeByTime(sorted: CandleRow[]): CandleRow[] {
  const output: CandleRow[] = [];
  for (let index = 0; index < sorted.length; index++) {
    const current = sorted[index]!;
    const next = sorted[index + 1];
    if (!next || (current.time as number) !== (next.time as number)) output.push(current);
  }
  return output;
}

export function buildChartData(
  candles: Candle[],
  colors: { volumeUp: string; volumeDown: string },
): { chartData: CandlestickData<Time>[]; volumeData: HistogramData<Time>[] } {
  const sorted = candles
    .filter(isValidOhlcv)
    .map(toCandleRow)
    .filter((candle) => !Number.isNaN(candle.time as number) && (candle.time as number) > 0)
    .sort((a, b) => (a.time as number) - (b.time as number));
  const deduped = dedupeByTime(sorted);

  const chartData: CandlestickData<Time>[] = deduped.map(({ volume: _volume, ...rest }) => rest);
  const volumeData: HistogramData<Time>[] = deduped.map((candle) => ({
    time: candle.time,
    value: candle.volume,
    color: candle.close >= candle.open ? colors.volumeUp : colors.volumeDown,
  }));

  return { chartData, volumeData };
}

export function useChartData(candles: Candle[], colors: { volumeUp: string; volumeDown: string }) {
  return useMemo(
    () => buildChartData(candles, colors),
    [candles, colors],
  );
}
