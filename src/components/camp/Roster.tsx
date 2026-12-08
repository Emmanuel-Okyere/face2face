"use client";

import { PhoneDisplay } from "@/components/PhoneInput";
import { cx, Pill } from "@/components/ui";
import { accessIssue } from "@/lib/camp/allocate";
import { daysLabel, roomLabel } from "@/lib/camp/format";
import { COLUMNS, groupOf, isChild, isPriority, isSenior, roleOf, summary, type Flag, type RosterFilter, type Tally } from "@/lib/camp/roster";
import type { Household, Person, Room, Bus, Ev } from "./types";

export type RP = Person & { church: string };

const FLAGS: { key: Flag; label: string }[] = [
  { key: "children", label: "Children" },
  { key: "seniors", label: "Seniors" },
  { key: "disability", label: "Disability" },
];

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

/** Filters plus a church-by-category summary. Click any number to see exactly those people. */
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
  people: RP[]; // registered people matching every filter except church and the summary's own columns
  filter: RosterFilter;
  setFilter: (f: RosterFilter) => void;
  church: string;
  setChurch: (c: string) => void;
  days: string[];
}) {
  const { rows, total } = summary(people, ev);
  const flags = filter.flags ?? [];
  const toggle = (k: Flag) => setFilter({ ...filter, flags: flags.includes(k) ? flags.filter((x) => x !== k) : [...flags, k] });
  /** A summary cell → that church plus that column as a filter. */
  const pick = (c: string, key: keyof Tally) => {
    const f: RosterFilter = { ...filter };
    if (key === "female" || key === "male") f.gender = key;
    if (key === "main" || key === "dependant") f.role = key;
    if (key === "children" || key === "seniors" || key === "disability") f.flags = [...new Set([...flags, key])];
    setFilter(f);
    setChurch(c);
  };
  const unit = ev.unit_label || "Church";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={filter.gender} onChange={(gender) => setFilter({ ...filter, gender })} options={[[undefined, "Everyone"], ["female", "Female"], ["male", "Male"]]} />
        <Seg value={filter.role} onChange={(role) => setFilter({ ...filter, role })} options={[[undefined, "All"], ["main", "Main registrants"], ["dependant", "Dependants"]]} />
        {FLAGS.map((x) => (
          <button
            key={x.key}
            type="button"
            onClick={() => toggle(x.key)}
            className={cx("rounded-xl border px-3 py-1.5 text-sm", flags.includes(x.key) ? "border-ink bg-ink text-white" : "border-line bg-surface text-muted hover:text-ink")}
          >
            {x.label}
          </button>
        ))}
        <select value={filter.group ?? ""} onChange={(e) => setFilter({ ...filter, group: e.target.value || undefined })} className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm" aria-label="Age group">
          <option value="">Any age</option>
          {ev.age_groups.map((g) => (
            <option key={g.name}>{g.name}</option>
          ))}
        </select>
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
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th className="px-4 py-2.5 font-normal">{unit}</th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className="px-2 py-2.5 text-right font-normal">
                    {c.label}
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
                  {COLUMNS.map((c) => (
                    <td key={c.key} className="px-2 py-2 text-right tabular-nums">
                      {r[c.key] ? (
                        <button type="button" onClick={() => pick(r.church, c.key)} className={cx("rounded-md px-1.5 hover:bg-surface-2", c.key === "total" && "font-medium", c.key === "disability" && "text-[#9a5f0c]")}>
                          {r[c.key]}
                        </button>
                      ) : (
                        <span className="px-1.5 text-muted/50">·</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {rows.length > 1 && (
              <tfoot>
                <tr className="border-t border-line font-medium">
                  <td className="px-4 py-2.5">All</td>
                  {COLUMNS.map((c) => (
                    <td key={c.key} className="px-2 py-2.5 text-right tabular-nums">
                      <button type="button" onClick={() => pick("", c.key)} className="rounded-md px-1.5 hover:bg-surface-2">
                        {total[c.key]}
                      </button>
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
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
            <th className="px-2 py-2.5 font-normal">Role</th>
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
                  {roleOf(p) === "main" ? "Main" : "Dependant"}
                  {roleOf(p) === "dependant" && h && <div className="text-xs text-muted">of {h.contact_name}</div>}
                </td>
                <td className="px-2 py-2.5 whitespace-nowrap text-xs">{(p.phone ?? h?.contact_phone) && <PhoneDisplay value={(p.phone ?? h?.contact_phone)!} compact />}</td>
                <td className="px-2 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {p.disability && <Pill tone="warn">Disability</Pill>}
                    {isSenior(p, ev) && <Pill>Senior</Pill>}
                    {isChild(p, ev) && <Pill>Child</Pill>}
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
