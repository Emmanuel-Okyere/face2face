import { z } from "zod";
import { accessIssue, ageGroupIndex } from "@/lib/camp/allocate";
import { loadEvent } from "@/lib/camp/events";
import { describeFilter, filterFromQuery, groupOf, isDependant, isPriority, isSenior, matches, NO_AGE, relationLabel, summary } from "@/lib/camp/roster";
import { buildXlsx } from "@/lib/xlsx";
import { handle, requireOrg } from "@/lib/http";
import { tenant } from "@/lib/tenant";

type Ctx = { params: Promise<{ id: string }> };

function cell(v: unknown) {
  const s = v == null ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // no spreadsheet formulas
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Everyone registered, one row per person: family, church, age group, room/bed, bus/seat, answers. */
export const GET = handle<Ctx>(async (req, { params }) => {
  const { org } = await requireOrg(req);
  const id = z.uuid().parse((await params).id);
  const { e, rows } = await tenant(org.id, async (sql) => {
    const e = await loadEvent(sql, id);
    const rows = await sql`
      select h.code as registration_code, h.church, h.contact_name, h.contact_phone, h.contact_email,
        r.code, r.full_name, r.gender, r.age, r.age_group, to_json(r.days) as days, r.relation, r.phone, r.needs_bus, r.status, r.answers, r.arrived_at, r.created_at,
        r.disability, r.access_note, rm.building, rm.name as room, rm.ground_floor, rm.bunks, r.bed, b.name as bus, r.seat
      from event_registrants r join event_households h on h.id = r.household_id
      left join event_rooms rm on rm.id = r.room_id left join event_buses b on b.id = r.bus_id
      where r.event_id = ${id} order by h.church, h.created_at, r.created_at`;
    return { e, rows };
  });
  const qs = (e.questions ?? []).filter((q) => q.enabled !== false);
  if (req.nextUrl.searchParams.get("format") === "xlsx") return excel(e, rows as never, qs, req.nextUrl.searchParams);
  const header = ["registration_code", "church", "contact", "contact_phone", "contact_email", "code", "name", "gender", "age", "age_group", "days", "relation", "phone",
    "status", "building", "room", "bed", "needs_bus", "bus", "seat", "arrived_at", "registered_at", ...qs.map((q) => q.label)];
  const lines = rows.map((r) =>
    [r.registration_code, r.church, r.contact_name, r.contact_phone, r.contact_email, r.code, r.full_name, r.gender, r.age,
      r.age_group ?? (r.age === null ? "" : e.age_groups[ageGroupIndex(r.age, e.age_groups)]?.name ?? ""), r.days ? (r.days as string[]).join(" ") : "all", r.relation, r.phone, r.status, r.building, r.room, r.bed,
      r.needs_bus ? "yes" : "no", r.bus, r.seat, r.arrived_at?.toISOString?.() ?? "", r.created_at?.toISOString?.() ?? "",
      ...qs.map((q) => { const v = (r.answers ?? {})[q.key]; return typeof v === "boolean" ? (v ? "yes" : "no") : v; })]
      .map(cell).join(","),
  );
  const name = `${e.name.replace(/[^\w-]+/g, "_").slice(0, 40)}_registrations.csv`;
  return new Response("﻿" + [header.map(cell).join(","), ...lines].join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
});

type Row = {
  registration_code: string; church: string; contact_name: string; contact_phone: string | null; code: string; full_name: string;
  gender: "male" | "female" | null; age: number | null; age_group: string | null; days: string[] | null; relation: string | null; phone: string | null;
  status: string; answers: Record<string, unknown>; arrived_at: Date | null; disability: boolean; access_note: string | null;
  building: string | null; room: string | null; ground_floor: boolean | null; bunks: boolean | null; bed: number | null; bus: string | null; seat: number | null;
};
type Ev = Awaited<ReturnType<typeof loadEvent>>;

/** The People tab's current view as a workbook: Summary (by church), People, and Access needs. */
function excel(e: Ev, all: Row[], qs: Ev["questions"], query: URLSearchParams) {
  const f = filterFromQuery(query);
  const people = all.filter((p) => matches(p, f, e));
  const unit = e.unit_label || "Church";
  const { rows, total, columns } = summary(people, e);
  const groups = columns.filter((c) => c.kind === "group").map((c) => c.label);
  const roomOf = (p: Row) => (p.room ? `${p.building ? `${p.building} · ` : ""}${p.room}` : "");
  const check = (p: Row) => (!isPriority(p, e) ? "" : !p.room ? "Needs a ground-floor room" : (accessIssue({ ground_floor: !!p.ground_floor, bunks: !!p.bunks }, p.bed!) ?? "OK"));
  const why = (p: Row) => [p.disability ? "Disability" : null, isSenior(p, e) ? "Senior" : null].filter(Boolean).join(" + ");

  const summarySheet = {
    name: "Summary",
    rows: [
      [`${e.name} — registrations`],
      [describeFilter(f, e, unit)],
      [`Exported ${new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`],
      [],
      [unit, ...columns.map((c) => c.label)],
      ...rows.map((r) => [r.church, ...columns.map((c) => c.get(r.t))]),
      ["All", ...columns.map((c) => c.get(total))],
      [],
      ["Age group", "Female", "Male", "Total"],
      ...groups.map((g) => [g, total.groups[g]?.female ?? 0, total.groups[g]?.male ?? 0, total.groups[g]?.total ?? 0]),
      ["All", total.female, total.male, total.total],
      [],
      ["Need a ground floor / lower bed", people.filter((p) => isPriority(p, e)).length],
      ["…not yet placed right", people.filter((p) => isPriority(p, e) && check(p) !== "OK").length],
    ],
    bold: [0, 4, 5 + rows.length, 7 + rows.length, 8 + rows.length + groups.length],
    widths: [26, ...columns.map((c) => (c.kind === "flag" ? 20 : 13))],
  };
  const header = ["Code", "Name", unit, "Gender", "Age", "Age group", "Dependant", "Registered by", "Relation", "Phone", "Days", "Disability", "Access needs",
    "Room", "Bed", "Room check", "Bus", "Seat", "Arrived", ...qs.map((q) => q.label)];
  const peopleSheet = {
    name: "People",
    rows: [
      header,
      ...people.map((p) => [
        p.code, p.full_name, p.church, p.gender === "female" ? "Female" : p.gender === "male" ? "Male" : "", p.age, groupOf(p, e) ?? NO_AGE,
        isDependant(p, e) ? "Yes" : "", p.relation === "self" ? "Self" : p.contact_name, relationLabel(p.relation), p.phone ?? p.contact_phone,
        p.days ? p.days.join(" ") : "All days", p.disability ? "Yes" : "", p.access_note, roomOf(p), p.bed, check(p), p.bus, p.seat,
        p.arrived_at ? "Yes" : "",
        ...qs.map((q) => { const v = (p.answers ?? {})[q.key]; return typeof v === "boolean" ? (v ? "Yes" : "No") : (v as string | number | null); }),
      ]),
    ],
    bold: [0],
    freeze: 1,
    widths: [11, 26, 18, 9, 6, 13, 10, 22, 10, 16, 14, 10, 28, 18, 6, 24, 12, 6, 8, ...qs.map(() => 18)],
  };
  const needs = people.filter((p) => isPriority(p, e));
  const accessSheet = {
    name: "Access needs",
    rows: [
      ["Name", unit, "Gender", "Age", "Why", "Access needs", "Phone", "Room", "Bed", "Room check"],
      ...needs.map((p) => [p.full_name, p.church, p.gender === "female" ? "Female" : p.gender === "male" ? "Male" : "", p.age ?? groupOf(p, e), why(p), p.access_note, p.phone ?? p.contact_phone, roomOf(p), p.bed, check(p)]),
    ],
    bold: [0],
    freeze: 1,
    widths: [26, 18, 9, 10, 18, 30, 16, 18, 6, 24],
  };
  const file = buildXlsx(needs.length ? [summarySheet, peopleSheet, accessSheet] : [summarySheet, peopleSheet]);
  const name = `${e.name.replace(/[^\w-]+/g, "_").slice(0, 40)}_${f.church ? `${f.church.replace(/[^\w-]+/g, "_").slice(0, 30)}_` : ""}people.xlsx`;
  return new Response(file as BodyInit, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
