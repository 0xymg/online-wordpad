"use client";

import { useState, useRef, lazy, Suspense } from "react";

// react-colorful ships only when a color popover is first opened.
const HexColorPicker = lazy(() =>
  import("react-colorful").then((m) => ({ default: m.HexColorPicker }))
);
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const PRESETS = [
  "#000000", "#434343", "#666666", "#999999", "#b7b7b7", "#cccccc", "#d9d9d9", "#ffffff",
  "#ff0000", "#ff4500", "#ff9900", "#ffff00", "#00ff00", "#00ffff", "#4a86e8", "#0000ff",
  "#9900ff", "#ff00ff", "#e06666", "#f6b26b", "#ffd966", "#93c47d", "#76a5af", "#6fa8dc",
  "#8e7cc3", "#c27ba0",
];

interface ColorPickerProps {
  color: string;
  fallback: string;
  onCommit: () => void;
  onChange: (color: string) => void;
  tip: string;
  icon: React.ReactNode;
}

export default function ColorPicker({ color, fallback, onChange, onCommit, tip, icon }: ColorPickerProps) {
  const [open, setOpen] = useState(false);

  const [draft, setDraft] = useState<string | null>(null);
  const committed = useRef(false);
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : "";
  const finish = () => { committed.current = true; setOpen(false); };

  return (
    <Popover open={open} onOpenChange={next => { setDraft(null); setOpen(next); }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={tip}
              onMouseDown={(e) => e.preventDefault()}
              className={cn(
                // Sized from the toolbar's --tb-ctl like every other control —
                // left at a fixed 40px it stayed the tallest thing in the bar
                // and every other group inherited the slack.
                "inline-flex flex-col items-center justify-center size-[var(--tb-ctl,2.5rem)] rounded shrink-0 cursor-pointer",
                "transition-[width,height,color,background-color] duration-300 ease-in-out motion-reduce:transition-none",
                "hover:bg-accent hover:text-accent-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                open && "bg-accent text-accent-foreground"
              )}
            >
              {icon}
              <span
                className="w-4 h-[3px] rounded-sm border border-black/10 mt-0.5"
                style={{ background: color || "repeating-linear-gradient(45deg, transparent 0 2px, currentColor 2px 3px)" }}
              />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="text-xs">{tip}</TooltipContent>
      </Tooltip>

      <PopoverContent
        side="bottom"
        align="start"
        className="w-auto p-3 space-y-3"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={event => {
          if (committed.current) { event.preventDefault(); committed.current = false; onCommit(); }
        }}
      >
        {/* react-colorful picker */}
        <Suspense fallback={<div className="rounded bg-muted" style={{ width: "200px", height: "160px" }} />}>
          <HexColorPicker
            color={hex || fallback}
            onChange={value => { setDraft(null); onChange(value); }}
            style={{ width: "200px", height: "160px" }}
          />
        </Suspense>

        {/* Hex input */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground font-mono">#</span>
          <input
            aria-label={tip + " (HEX)"}
            spellCheck={false}
            value={draft ?? hex.slice(1)}
            placeholder={color && color !== "transparent" ? color : "—"}
            onChange={event => {
              const value = event.target.value.replace(/^#/, "");
              if (!/^[0-9a-f]{0,6}$/i.test(value)) return;
              setDraft(value);
              if (value.length === 6) onChange("#" + value.toLowerCase());
            }}
            onKeyDown={event => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const value = draft ?? hex.slice(1);
              if (value.length === 3) onChange("#" + [...value].map(c => c + c).join("").toLowerCase());
              if (value.length === 3 || value.length === 6) finish();
            }}
            className="flex-1 h-7 text-xs font-mono border border-input rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring uppercase"
          />
          <span
            className="w-7 h-7 rounded border border-input shrink-0"
            style={{ background: color || "repeating-linear-gradient(45deg, transparent 0 2px, currentColor 2px 3px)" }}
          />
        </div>

        {/* Preset renkler */}
        <div className="grid grid-cols-8 gap-1">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              aria-label={`Color ${p}`}
              onMouseDown={(e) => e.preventDefault()}
              aria-pressed={p === hex}
              onClick={() => { onChange(p); finish(); }}
              className="w-5 h-5 rounded-sm border border-black/10 aria-pressed:ring-2 aria-pressed:ring-ring hover:scale-110 transition-transform shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{ background: p }}
              title={p}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
