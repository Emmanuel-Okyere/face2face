// Who's coming, sliced any way: church, gender, age group, dependants (children
// at or under the event's child age), seniors, disability, day. Pure, so the
// People tab and the Excel export count exactly the same people.

export type RosterAgeGroup = { name: string; upTo: number };
export type RosterEvent = { child_age: number; senior_age: number; age_groups: RosterAgeGroup[] };
export type RosterPerson = {
  status: string;
  church: string;
  gender: "male" | "female" | null;
  age: number | null;
  age_group: string | null;
  relation: string | null;
  disability: boolean;
  days: string[] | null;
};

type AgeBits = Pick<RosterPerson, "age" | "age_group">;

export type Flag = "dependants" | "seniors" | "disability";
export type RosterFilter = {
  church?: string;
  gender?: "male" | "female";
  group?: string; // an age group's name, or NO_AGE
  flags?: Flag[]; // all must hold
  day?: string;
};
/** Filter value for people with no age or age range on file. */
export const NO_AGE = "No age given";

/** Exact age, else the top of their age range (so "Seniors 60+" counts as senior). */
export const ageOf = (p: AgeBits, e: RosterEvent) => p.age ?? e.age_groups.find((g) => g.name === p.age_group)?.upTo ?? null;
export const groupOf = (p: AgeBits, e: RosterEvent) => p.age_group ?? (p.age === null ? null : (e.age_groups.find((g) => p.age! <= g.upTo)?.name ?? null));
/** Dependants are children: at or under the event's child age (Setup). */
export const isDependant = (p: AgeBits, e: RosterEvent) => {
  const a = ageOf(p, e);
  return a !== null && a <= e.child_age;
};
export const isSenior = (p: AgeBits, e: RosterEvent) => {
  if (p.age !== null) return p.age >= e.senior_age;
  // An age range counts only if it starts at or above the senior age (e.g. "Seniors 60+").
  const i = e.age_groups.findIndex((g) => g.name === p.age_group);
  if (i === -1) return false;
  return (i === 0 ? 0 : e.age_groups[i - 1].upTo + 1) >= e.senior_age;
};
/** Needs a ground floor and a lower bed. */
export const isPriority = (p: AgeBits & { disability: boolean }, e: RosterEvent) => p.disability || isSenior(p, e);
/** "Spouse", "Child"… of the person who registered them ("self" is that person). */
export const relationLabel = (r: string | null) => (!r || r === "self" ? "" : r[0].toUpperCase() + r.slice(1));

const has: Record<Flag, (p: RosterPerson, e: RosterEvent) => boolean> = {
  dependants: isDependant,
  seniors: isSenior,
  disability: (p) => p.disability,
};
export const flagLabel = (k: Flag, e: RosterEvent) => ({ dependants: `Dependants (${e.child_age} & under)`, seniors: `Seniors (${e.senior_age}+)`, disability: "Disability" })[k];

export function matches(p: RosterPerson, f: RosterFilter, e: RosterEvent) {
  if (p.status !== "registered") return false;
  if (f.church && p.church !== f.church) return false;
  if (f.gender && p.gender !== f.gender) return false;
  if (f.group && (groupOf(p, e) ?? NO_AGE) !== f.group) return false;
  if (f.day && p.days && !p.days.includes(f.day)) return false;
  return (f.flags ?? []).every((k) => has[k](p, e));
}

export type Tally = {
  total: number;
  female: number;
  male: number;
  groups: Record<string, { female: number; male: number; total: number }>; // by age group name (or NO_AGE)
  dependants: number;
  seniors: number;
  disability: number;
};

/** A summary column: how to read it from a tally, and the filter that shows those people. */
export type Column = { key: string; label: string; short?: string; kind: "total" | "gender" | "group" | "flag"; get: (t: Tally) => number; apply: (f: RosterFilter) => RosterFilter };

/** Total, Female, Male, one column per age group, then Dependants, Seniors, Disability. */
export function columns(e: RosterEvent, t?: Tally): Column[] {
  const addFlag = (f: RosterFilter, k: Flag) => ({ ...f, flags: [...new Set([...(f.flags ?? []), k])] });
  const groups = [...e.age_groups.map((g) => g.name), ...(t?.groups[NO_AGE] ? [NO_AGE] : [])];
  return [
    { key: "total", label: "Total", kind: "total", get: (x) => x.total, apply: (f) => f },
    { key: "female", label: "Female", kind: "gender", get: (x) => x.female, apply: (f) => ({ ...f, gender: "female" }) },
    { key: "male", label: "Male", kind: "gender", get: (x) => x.male, apply: (f) => ({ ...f, gender: "male" }) },
    ...groups.map(
      (g): Column => ({ key: `g:${g}`, label: g, kind: "group", get: (x) => x.groups[g]?.total ?? 0, apply: (f) => ({ ...f, group: g }) }),
    ),
    ...(["dependants", "seniors", "disability"] as const).map(
      (k): Column => ({ key: k, label: flagLabel(k, e), short: k[0].toUpperCase() + k.slice(1), kind: "flag", get: (x) => x[k], apply: (f) => addFlag(f, k) }),
    ),
  ];
}

export function tally<P extends RosterPerson>(people: P[], e: RosterEvent): Tally {
  const t: Tally = { total: 0, female: 0, male: 0, groups: {}, dependants: 0, seniors: 0, disability: 0 };
  for (const p of people) {
    t.total++;
    if (p.gender === "female") t.female++;
    if (p.gender === "male") t.male++;
    const g = (t.groups[groupOf(p, e) ?? NO_AGE] ??= { female: 0, male: 0, total: 0 });
    g.total++;
    if (p.gender) g[p.gender]++;
    if (isDependant(p, e)) t.dependants++;
    if (isSenior(p, e)) t.seniors++;
    if (p.disability) t.disability++;
  }
  return t;
}

/** One row per church, plus the total. */
export function summary<P extends RosterPerson>(people: P[], e: RosterEvent) {
  const churches = [...new Set(people.map((p) => p.church))].sort();
  const total = tally(people, e);
  return {
    rows: churches.map((c) => ({ church: c, t: tally(people.filter((p) => p.church === c), e) })),
    total,
    columns: columns(e, total),
  };
}

/** "Female · Youth 16–30 · Awoshie" — what the filter is, in words. */
export function describeFilter(f: RosterFilter, e: RosterEvent, unit = "Church") {
  const bits = [
    f.gender === "female" ? "Female" : f.gender === "male" ? "Male" : null,
    f.group ?? null,
    ...(f.flags ?? []).map((k) => (k === "disability" ? "With a disability" : flagLabel(k, e))),
    f.day ? `On ${f.day}` : null,
    f.church ? `${unit}: ${f.church}` : null,
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : "Everyone registered";
}

export const filterToQuery = (f: RosterFilter) => {
  const q = new URLSearchParams();
  if (f.church) q.set("church", f.church);
  if (f.gender) q.set("gender", f.gender);
  if (f.group) q.set("group", f.group);
  if (f.day) q.set("day", f.day);
  if (f.flags?.length) q.set("flags", f.flags.join(","));
  return q.toString();
};

export function filterFromQuery(q: URLSearchParams): RosterFilter {
  const pick = <T extends string>(v: string | null, ok: readonly T[]) => (v && (ok as readonly string[]).includes(v) ? (v as T) : undefined);
  return {
    church: q.get("church")?.slice(0, 120) || undefined,
    gender: pick(q.get("gender"), ["male", "female"] as const),
    group: q.get("group")?.slice(0, 40) || undefined,
    day: /^\d{4}-\d{2}-\d{2}$/.test(q.get("day") ?? "") ? q.get("day")! : undefined,
    flags: (q.get("flags") ?? "").split(",").filter((x): x is Flag => ["dependants", "seniors", "disability"].includes(x)),
  };
}
