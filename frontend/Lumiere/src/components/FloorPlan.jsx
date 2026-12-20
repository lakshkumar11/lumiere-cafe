// src/components/FloorPlan.jsx
// Draws a branch's room (zones + decor from `layout`) and its tables on one canvas.
// All positions are percentages of the canvas, so it scales to any screen size.

const gridBg = {
  backgroundImage:
    "linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px)," +
    "linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px)",
  backgroundSize: "24px 24px",
};

const hatch = {
  backgroundImage:
    "repeating-linear-gradient(45deg,rgba(255,255,255,.25) 0 2px,transparent 2px 6px)",
};

// Whitelists: the DB value picks a key; class names never come from the DB.
const ZONE_STYLES = {
  indoor: "border-white/30 bg-white/5",
  outdoor: "border-dashed border-lime-200/50 bg-lime-200/5",
};

const ELEMENT_STYLES = {
  window: "bg-sky-200/70",
  door: "rounded-full border-2 border-dashed border-white/60",
  plant: "rounded-full border border-white/30 bg-emerald-700/70",
  bar: "flex items-center justify-center rounded-lg border border-white/30 bg-white/10",
  stage:
    "flex items-center justify-center rounded-lg border border-amber-200/40 bg-amber-200/10",
  label: "",
};

const TABLE_STATE_STYLES = {
  available:
    "cursor-pointer border-white/50 bg-emerald-800 text-white hover:brightness-125",
  selected: "cursor-pointer border-lime-100 bg-lime-200 text-emerald-950",
  booked: "cursor-not-allowed border-white/30 bg-gray-500 text-white/70",
};

// Turns { x, y, w, h } (percentages) into CSS position values.
const box = (item) => ({
  left: `${item.x}%`,
  top: `${item.y}%`,
  width: item.w != null ? `${item.w}%` : undefined,
  height: item.h != null ? `${item.h}%` : undefined,
});

const Layout = ({ layout }) => (
  <>
    {layout.zones?.map((zone, index) => (
      <div
        key={`zone-${index}`}
        style={box(zone)}
        className={`pointer-events-none absolute rounded-xl border-2 ${
          ZONE_STYLES[zone.kind] ?? ZONE_STYLES.indoor
        }`}
      >
        <span className="absolute left-2 top-1 text-[10px] tracking-[0.25em] text-white/60">
          {String(zone.name ?? "").toUpperCase()}
        </span>
      </div>
    ))}

    {layout.elements?.map((element, index) => (
      <div
        key={`el-${index}`}
        style={box(element)}
        className={`pointer-events-none absolute text-[10px] tracking-[0.25em] text-white/70 ${
          ELEMENT_STYLES[element.type] ?? ""
        }`}
      >
        {element.text}
      </div>
    ))}
  </>
);

const Chairs = ({ count }) => (
  <div className="flex min-h-2.5 gap-2">
    {Array.from({ length: count }, (_, index) => (
      <span
        key={index}
        className="h-2.5 w-4 rounded border border-white/30 bg-emerald-800"
      />
    ))}
  </div>
);

const FloorPlan = ({ layout, tables, selectedTables, onToggle }) => {
  const safeLayout = layout ?? {};
  const aspect =
    typeof safeLayout.aspect === "number" && safeLayout.aspect > 0
      ? safeLayout.aspect
      : 16 / 9;

  return (
    <div
      className="relative w-full overflow-hidden rounded-3xl bg-emerald-950"
      style={{ ...gridBg, aspectRatio: aspect }}
    >
      {/* Bottom layer: room, zones, decor */}
      <Layout layout={safeLayout} />

      {/* Top layer: tables */}
      {tables.map((table) => {
        const id = Number(table.id);
        const seats = Number(table.seats);
        const selected = selectedTables.includes(id);
        const state = selected ? "selected" : table.available ? "available" : "booked";

        return (
          <div
            key={id}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5"
            style={{ left: `${table.pos_x}%`, top: `${table.pos_y}%` }}
          >
            <Chairs count={Math.ceil(seats / 2)} />
            <button
              type="button"
              disabled={!table.available && !selected}
              aria-pressed={selected}
              aria-label={`${table.label}, ${seats} seats${
                table.available ? "" : ", taken"
              }`}
              onClick={() => onToggle(id)}
              style={state === "booked" ? hatch : undefined}
              className={[
                "border-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-200",
                seats <= 2 ? "size-12 rounded-full" : "h-10 rounded-lg px-5",
                TABLE_STATE_STYLES[state],
              ].join(" ")}
            >
              {table.label}
            </button>
            <Chairs count={Math.floor(seats / 2)} />
          </div>
        );
      })}
    </div>
  );
};

export default FloorPlan;