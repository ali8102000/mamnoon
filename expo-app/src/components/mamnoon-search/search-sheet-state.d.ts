export type SearchSheetMode = "hidden" | "normal" | "compact";
export declare const SEARCH_SHEET_MODES: readonly SearchSheetMode[];
export declare function nextSearchSheetMode(mode: SearchSheetMode, dy: number, vy?: number): SearchSheetMode;
