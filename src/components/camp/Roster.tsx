"use client";

import { PhoneDisplay } from "@/components/PhoneInput";
import { cx, Pill } from "@/components/ui";
import { accessIssue } from "@/lib/camp/allocate";
import { daysLabel, roomLabel } from "@/lib/camp/format";
import { flagLabel, groupOf, isDependant, isPriority, isSenior, NO_AGE, relationLabel, summary, tally, type Column, type Flag, type RosterFilter, type Tally } from "@/lib/camp/roster";
import type { Household, Person, Room, Bus, Ev } from "./types";

export type RP = Person & { church: string };

const FLAGS: Flag[] = ["dependants", "seniors", "disability"];

function Seg<T extends string>({ value, options, onChange }: { value: T | undefined; options: [T | undefined, string][]; onChange: (v: T | undefined) => void }) {
  return (
    <div className="inline-flex rounded-xl border border-line bg-surface p-0.5 text-sm">
      {options.map(([v, l]) => (
        <button key={l} type="button" onClick={() => onChange(v)} className={cx("rounded-lg px-3 py-1", value === v ? "bg-ink text-white" : "text-muted hover:text-ink")}>
          {l}
        </button>
      ))}
    </div>
  );
}

const FEMALE = "#d97ab0";
const MALE = "#5b8fd9";

/** Filters, a church-by-category summary and an age pyramid. Click any number or bar to see exactly those people. */
export function RosterPanel({
  ev,
  people,
  filter,
  setFilter,
  church,
  setChurch,
  days,
}: {
  ev: Ev;
  people: RP[]; // registered people matching every filter except church
  filter: RosterFilter;
  setFilter: (f: RosterFilter) => void;
  church: string;
  setChurch: (c: string) => void;
  days: string[];
}) {
  const { rows, total, columns } = summary(people, ev);
  const flags = filter.flags ?? [];
  const toggle = (k: Flag) => setFilter({ ...filter, flags: flags.includes(k) ? flags.filter((x) => x !== k) : [...flags, k] });
  /** A summary cell → that church plus that column as a filter. */
  const pick = (c: string, col: Column) => {
    setFilter(col.apply(filter));
    setChurch(c);
  };
  const unit = ev.unit_label || "Church";
  const groupCols = columns.filter((c) => c.kind === "group");
  const firstGroup = columns.findIndex((c) => c.kind === "group");
  const here = church ? (rows.find((r) => r.church === church)?.t ?? tally([], ev)) : total;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={filter.gender} onChange={(gender) => setFilter({ ...filter, gender })} options={[[undefined, "Everyone"], ["female", "Female"], ["male", "Male"]]} />
        <select value={filter.group ?? ""} onChange={(e) => setFilter({ ...filter, group: e.target.value || undefined })} className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm" aria-label="Age group">
          <option value="">Any age</option>
          {ev.age_groups.map((g) => (
            <option key={g.name}>{g.name}</option>
          ))}
          <option>{NO_AGE}</option>
        </select>
        {FLAGS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => toggle(k)}
            className={cx("rounded-xl border px-3 py-1.5 text-sm", flags.includes(k) ? "border-ink bg-ink text-white" : "border-line bg-surface text-muted hover:text-ink")}
          >
            {flagLabel(k, ev)}
          </button>
        ))}
        {days.length > 1 && (
          <select value={filter.day ?? ""} onChange={(e) => setFilter({ ...filter, day: e.target.value || undefined })} className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm" aria-label="Day">
            <option value="">Any day</option>
            {days.map((d) => (
              <option key={d} value={d}>
                {daysLabel([d], days)} {Number(d.slice(8))}
              </option>
            ))}
          </select>
        )}
      </div>

      {total.total > 0 && (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                {groupCols.length > 0 && (
                  <tr className="text-xs text-muted">
                    <th colSpan={firstGroup + 1} />
                    <th colSpan={groupCols.length} className="border-x border-line/60 bg-surface-2/50 px-2 pt-2 pb-0.5 text-center font-normal">
                      Age groups
                    </th>
                    <th colSpan={columns.length - firstGroup - groupCols.length} />
                  </tr>
                )}
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-4 py-2.5 font-normal">{unit}</th>
                  {columns.map((c) => (
                    <th key={c.key} title={c.label} className={cx("px-2 py-2.5 text-right font-normal whitespace-nowrap", c.kind === "group" && "bg-surface-2/50", c.key === `g:${groupCols[0]?.label}` && "border-l border-line/60", c.key === `g:${groupCols.at(-1)?.label}` && "border-r border-line/60")}>
                      {c.short ?? c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {rows.map((r) => (
                  <tr key={r.church} className={cx(church === r.church && "bg-surface-2/70")}>
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => setChurch(church === r.church ? "" : r.church)} className="text-left font-medium hover:underline">
                        {r.church}
                      </button>
                    </td>
                    {columns.map((c) => (
                      <Cell key={c.key} n={c.get(r.t)} col={c} onClick={() => pick(r.church, c)} />
                    ))}
                  </tr>
                ))}
              </tbody>
              {rows.length > 1 && (
                <tfoot>
                  <tr className="border-t border-line font-medium">
                    <td className="px-4 py-2.5">All</td>
                    {columns.map((c) => (
                      <Cell key={c.key} n={c.get(total)} col={c} onClick={() => pick("", c)} />
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <AgePyramid ev={ev} t={here} title={church || `Every ${unit.toLowerCase()}`} filter={filter} onPick={(group, gender) => setFilter({ ...filter, group, gender })} />
        </div>
      )}
    </div>
  );
}

function Cell({ n, col, onClick }: { n: number; col: Column; onClick: () => void }) {
  return (
    <td className={cx("px-2 py-2 text-right tabular-nums", col.kind === "group" && "bg-surface-2/50")}>
      {n ? (
        <button type="button" onClick={onClick} className={cx("rounded-md px-1.5 hover:bg-surface-2", col.kind === "total" && "font-medium", col.key === "disability" && "text-[#9a5f0c]")}>
          {n}
        </button>
      ) : (
        <span className="px-1.5 text-muted/50">·</span>
      )}
    </td>
  );
}

/** Women left, men right, one row per age group: the shape of who's coming at a glance. */
function AgePyramid({ ev, t, title, filter, onPick }: { ev: Ev; t: Tally; title: string; filter: RosterFilter; onPick: (group: string | undefined, gender: "female" | "male" | undefined) => void }) {
  const groups = [...ev.age_groups.map((g) => g.name), ...(t.groups[NO_AGE] ? [NO_AGE] : [])];
  const max = Math.max(1, ...groups.flatMap((g) => [t.groups[g]?.female ?? 0, t.groups[g]?.male ?? 0]));
  const bar = (g: string, gender: "female" | "male") => {
    const n = t.groups[g]?.[gender] ?? 0;
    const on = filter.group === g && filter.gender === gender;
    const dim = (filter.group || filter.gender) && !on;
    return (
      <button
        type="button"
        disabled={!n}
        onClick={() => (on ? onPick(undefined, undefined) : onPick(g, gender))}
        aria-label={`${n} ${gender} · ${g}`}
        className={cx("group flex h-6 items-center gap-1.5 disabled:cursor-default", gender === "female" && "flex-row-reverse")}
      >
        <span
          className={cx("h-full rounded-md transition-all", on && "ring-2 ring-ink/60 ring-offset-1", dim && "opacity-35")}
          style={{ width: `${(n / max) * 100}%`, minWidth: n ? 6 : 0, background: gender === "female" ? FEMALE : MALE }}
        />
        <span className={cx("shrink-0 text-xs tabular-nums", n ? "text-ink/80" : "text-muted/40")}>{n || "·"}</span>
      </button>
    );
  };
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="truncate text-sm font-medium">{title}</h3>
        <div className="flex shrink-0 gap-3 text-xs text-muted">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: FEMALE }} />
            {t.female}
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: MALE }} />
            {t.male}
          </span>
        </div>
      </div>
      <div className="space-y-1.5">
        {groups.map((g) => (
          <div key={g} className="grid grid-cols-[1fr_6.5rem_1fr] items-center gap-2">
            {bar(g, "female")}
            <div className="truncate text-center text-xs text-muted" title={g}>
              {g}
            </div>
            {bar(g, "male")}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted">
        {t.dependants} dependant{t.dependants === 1 ? "" : "s"} ({ev.child_age} & under) · {t.seniors} senior{t.seniors === 1 ? "" : "s"}
      </p>
    </div>
  );
}

/** One row per person with everything about them: who registered them, needs, where they sleep and sit. */
export function PeopleTable({ ev, people, households, rooms, buses }: { ev: Ev; people: RP[]; households: Household[]; rooms: Map<string, Room>; buses: Map<string, Bus> }) {
  const hh = new Map(households.map((h) => [h.id, h]));
  const sorted = [...people].sort((a, b) => a.church.localeCompare(b.church) || a.full_name.localeCompare(b.full_name));
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[860px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th className="px-4 py-2.5 font-normal">Person</th>
            <th className="px-2 py-2.5 font-normal">{ev.unit_label || "Church"}</th>
            <th className="px-2 py-2.5 font-normal">Age</th>
            <th className="px-2 py-2.5 font-normal">Registered by</th>
            <th className="px-2 py-2.5 font-normal">Phone</th>
            <th className="px-2 py-2.5 font-normal">Needs</th>
            {ev.rooms_enabled && <th className="px-2 py-2.5 font-normal">Room</th>}
            {ev.buses_enabled && <th className="px-2 py-2.5 font-normal">Bus</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/60">
          {sorted.map((p) => {
            const h = hh.get(p.household_id);
            const room = p.room_id ? rooms.get(p.room_id) : null;
            const bus = p.bus_id ? buses.get(p.bus_id) : null;
            const priority = isPriority(p, ev);
            const issue = priority && room && p.bed ? accessIssue(room, p.bed) : null;
            return (
              <tr key={p.id} className="align-top">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className={cx("size-2 shrink-0 rounded-full", p.gender === "female" ? "bg-[#d97ab0]" : p.gender === "male" ? "bg-[#5b8fd9]" : "bg-line")} title={p.gender ?? undefined} />
                    <span className="font-medium">{p.full_name}</span>
                  </div>
                  <div className="pl-4 font-mono text-[11px] text-muted">{p.code}</div>
                </td>
                <td className="px-2 py-2.5">{p.church}</td>
                <td className="px-2 py-2.5 whitespace-nowrap">
                  {p.age ?? ""}
                  <div className="text-xs text-muted">{groupOf(p, ev)}</div>
                </td>
                <td className="px-2 py-2.5">
                  {p.relation === "self" || !h ? (
                    <span className="text-muted">Self</span>
                  ) : (
                    <>
                      {h.contact_name}
                      {relationLabel(p.relation) && <div className="text-xs text-muted">{relationLabel(p.relation)}</div>}
                    </>
                  )}
                </td>
                <td className="px-2 py-2.5 whitespace-nowrap text-xs">{(p.phone ?? h?.contact_phone) && <PhoneDisplay value={(p.phone ?? h?.contact_phone)!} compact />}</td>
                <td className="px-2 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {p.disability && <Pill tone="warn">Disability</Pill>}
                    {isSenior(p, ev) && <Pill>Senior</Pill>}
                    {isDependant(p, ev) && <Pill>Dependant</Pill>}
                  </div>
                  {p.access_note && <div className="mt-0.5 max-w-48 text-xs text-muted">{p.access_note}</div>}
                </td>
                {ev.rooms_enabled && (
                  <td className="px-2 py-2.5 text-xs">
                    {room ? (
                      <>
                        {roomLabel(room)} · bed {p.bed}
                        {issue ? <div className="text-[#9a5f0c]">{issue}</div> : priority && <div className="text-[#2e7d4f]">Ground floor ✓</div>}
                      </>
                    ) : (
                      <span className="text-muted">{priority ? "Needs a ground-floor bed" : "No bed yet"}</span>
                    )}
                  </td>
                )}
                {ev.buses_enabled && <td className="px-2 py-2.5 text-xs">{bus ? `${bus.name} · ${p.seat}` : <span className="text-muted">{p.needs_bus ? "No seat yet" : "Own transport"}</span>}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
