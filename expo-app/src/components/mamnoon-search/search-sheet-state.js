// حالات لوحة البحث: normal (اعتيادي) / compact (خيار الإلغاء) / hidden (مخفية)
export const SEARCH_SHEET_MODES = Object.freeze(["hidden", "normal", "compact"]);

const DISTANCE = 32; // أقل مسافة سحب (نقطة)
const FLICK = 0.5; // سرعة النقر السريع

/** dy و vy بإشارة PanResponder: السالب يعني للأعلى. */
export function nextSearchSheetMode(mode, dy, vy = 0) {
  const up = dy <= -DISTANCE || (vy <= -FLICK && dy < 0);
  const down = dy >= DISTANCE || (vy >= FLICK && dy > 0);
  if (up) return mode === "hidden" ? "normal" : "compact";
  if (down) return mode === "compact" ? "normal" : "hidden";
  return mode;
}
