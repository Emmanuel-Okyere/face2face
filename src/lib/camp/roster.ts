// Who's coming, sliced any way: church, gender, role (main registrant or dependant),
// age group, children, seniors, disability, day. Pure, so the People tab and the
// Excel export count exactly the same people.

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

export type Role = "main" | "dependant";
export type Flag = "children" | "seniors" | "disability";
export type RosterFilter = {
  church?: string;
  gender?: "male" | "female";
  role?: Role;
  group?: string;
  flags?: Flag[]; // all must hold
  day?: string;
};

/** Exact age, else the top of their age range (so "Seniors 60+" counts as senior). */
export const ageOf = (p: AgeBits, e: RosterEvent) => p.age ?? e.age_groups.find((g) => g.name === p.age_group)?.upTo ?? null;
export const groupOf = (p: AgeBits, e: RosterEvent) => p.age_group ?? (p.age === null ? null : (e.age_groups.find((g) => p.age! <= g.upTo)?.name ?? null));
/** The person who filled the form is the main registrant; everyone they registered is a dependant. */
export const roleOf = (p: Pick<RosterPerson, "relation">): Role => (p.relation === "self" ? "main" : "dependant");
export const isChild = (p: AgeBits, e: RosterEvent) => {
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

const has: Record<Flag, (p: RosterPerson, e: RosterEvent) => boolean> = {
  children: isChild,
  seniors: isSenior,
  disability: (p) => p.disability,
};

export function matches(p: RosterPerson, f: RosterFilter, e: RosterEvent) {
  if (p.status !== "registered") return false;
  if (f.church && p.church !== f.church) return false;
  if (f.gender && p.gender !== f.gender) return false;
  if (f.role && roleOf(p) !== f.role) return false;
  if (f.group && groupOf(p, e) !== f.group) return false;
  if (f.day && p.days && !p.days.includes(f.day)) return false;
  return (f.flags ?? []).every((k) => has[k](p, e));
}

export type Tally = { total: number; female: number; male: number; main: number; dependant: number; children: number; seniors: number; disability: number };
export const COLUMNS: { key: keyof Tally; label: string }[] = [
  { key: "total", label: "Total" },
  { key: "female", label: "Female" },
  { key: "male", label: "Male" },
  { key: "main", label: "Main registrants" },
  { key: "dependant", label: "Dependants" },
  { key: "children", label: "Children" },
  { key: "seniors", label: "Seniors" },
  { key: "disability", label: "Disability" },
];

export function tally<P extends RosterPerson>(people: P[], e: RosterEvent): Tally {
  const t: Tally = { total: 0, female: 0, male: 0, main: 0, dependant: 0, children: 0, seniors: 0, disability: 0 };
  for (const p of people) {
    t.total++;
    if (p.gender === "female") t.female++;
    if (p.gender === "male") t.male++;
    t[roleOf(p)]++;
    if (isChild(p, e)) t.children++;
    if (isSenior(p, e)) t.seniors++;
    if (p.disability) t.disability++;
  }
  return t;
}

/** One row per church, plus the total. */
export function summary<P extends RosterPerson>(people: P[], e: RosterEvent) {
  const churches = [...new Set(people.map((p) => p.church))].sort();
  return {
    rows: churches.map((c) => ({ church: c, ...tally(people.filter((p) => p.church === c), e) })),
    total: tally(people, e),
  };
}

/** "Female · Dependants · Awoshie" — what the filter is, in words. */
export function describeFilter(f: RosterFilter, unit = "Church") {
  const bits = [
    f.gender === "female" ? "Female" : f.gender === "male" ? "Male" : null,
    f.role === "main" ? "Main registrants" : f.role === "dependant" ? "Dependants" : null,
    f.group ?? null,
    ...(f.flags ?? []).map((k) => ({ children: "Children", seniors: "Seniors", disability: "With a disability" })[k]),
    f.day ? `On ${f.day}` : null,
    f.church ? `${unit}: ${f.church}` : null,
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : "Everyone registered";
}

export const filterToQuery = (f: RosterFilter) => {
  const q = new URLSearchParams();
  if (f.church) q.set("church", f.church);
  if (f.gender) q.set("gender", f.gender);
  if (f.role) q.set("role", f.role);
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
    role: pick(q.get("role"), ["main", "dependant"] as const),
    group: q.get("group")?.slice(0, 40) || undefined,
    day: /^\d{4}-\d{2}-\d{2}$/.test(q.get("day") ?? "") ? q.get("day")! : undefined,
    flags: (q.get("flags") ?? "").split(",").filter((x): x is Flag => ["children", "seniors", "disability"].includes(x)),
  };
}
