"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/AdminShell";
import type { EventData } from "@/components/camp/types";
import { api, Button, cx, Spinner } from "@/components/ui";
import { churchCode, countdown, dateRange } from "@/lib/camp/format";

const tabs = {
  people: dynamic(() => import("@/components/camp/People")),
  insights: dynamic(() => import("@/components/camp/Insights")),
  rooms: dynamic(() => import("@/components/camp/Rooms")),
  buses: dynamic(() => import("@/components/camp/Buses")),
  meals: dynamic(() => import("@/components/camp/Meals")),
  messages: dynamic(() => import("@/components/camp/Messages")),
  setup: dynamic(() => import("@/components/camp/Setup")),
};
type Tab = keyof typeof tabs;
const LABELS: Record<Tab, string> = { people: "People", insights: "Insights", rooms: "Rooms", buses: "Buses", meals: "Meals", messages: "Messages", setup: "Setup" };

function EventPage() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const wanted = (sp.get("tab") as Tab) in tabs ? (sp.get("tab") as Tab) : "people";
  const [d, setD] = useState<EventData | null>(null);
  const [err, setErr] = useState("");
  const reload = useCallback(() => api<EventData>(`/api/admin/events/${id}`).then(setD).catch((e) => setErr(e.message)), [id]);
  useEffect(() => {
    reload();
  }, [reload]);

  if (err) return <p className="py-10 text-center text-sm text-danger">{err}</p>;
  if (!d)
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );

  const live = d.people.filter((p) => p.status === "registered");
  const riders = live.filter((p) => p.needs_bus);
  const beds = d.rooms.reduce((n, r) => n + r.beds, 0);
  const seats = d.buses.reduce((n, b) => n + b.seats, 0);
  const soon = countdown(d.event.starts_on, d.event.ends_on);
  // Rooms / Buses only exist for events that allocate them (Setup → Registration form).
  const shown = (Object.keys(tabs) as Tab[]).filter((t) => (t !== "rooms" || d.event.rooms_enabled) && (t !== "buses" || d.event.buses_enabled));
  const tab = shown.includes(wanted) ? wanted : "people";
  const Body = tabs[tab];

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <Link href="/admin/events" className="text-muted hover:text-ink" aria-label="All events">
              ←
            </Link>
            {d.event.name}
          </span>
        }
        subtitle={[dateRange(d.event.starts_on, d.event.ends_on), d.event.venue, soon].filter(Boolean).join(" · ")}
        actions={<ShareLink url={`${d.origin}/register/${d.event.public_token}`} open={d.event.registration_open} token={d.event.public_token} churches={d.event.churches} unit={d.event.unit_label || "Church"} />}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        <Tile n={live.length} label="People" sub={`${d.households.length} registrations`} />
        <Tile n={live.filter((p) => p.age !== null && p.age <= d.event.child_age).length} label="Children" sub={`${d.event.child_age} and under`} />
        {d.event.rooms_enabled && <Tile n={live.filter((p) => p.room_id).length} of={live.length} label="Have a bed" sub={beds ? `${beds} beds set up` : "No rooms yet"} />}
        {d.event.buses_enabled && <Tile n={riders.filter((p) => p.bus_id).length} of={riders.length} label="Bus seats" sub={seats ? `${seats} seats set up` : "No buses yet"} />}
        <Tile n={live.filter((p) => p.arrived_at).length} of={live.length} label="Arrived" sub="at camp" />
      </div>

      <nav className="mb-5 flex gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1 text-sm">
        {shown.map((t) => (
          <button
            key={t}
            onClick={() => router.replace(`/admin/events/${id}?tab=${t}`, { scroll: false })}
            className={cx("shrink-0 rounded-full px-4 py-1.5", tab === t ? "bg-ink text-white" : "text-muted hover:text-ink")}
          >
            {LABELS[t]}
          </button>
        ))}
      </nav>

      <Body d={d} reload={reload} />
    </>
  );
}

function Tile({ n, of, label, sub }: { n: number; of?: number; label: string; sub: string }) {
  const pct = of ? Math.round((n / of) * 100) : null;
  return (
    <div className="card-shadow rounded-2xl border border-line bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums leading-none">
        {n}
        {of !== undefined && <span className="text-base font-normal text-muted"> / {of}</span>}
      </div>
      {pct !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-good" style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className="mt-1.5 text-[11px] text-muted">{sub}</div>
    </div>
  );
}

const downloadQr = async (url: string, name: string) => {
  const png = await QRCode.toDataURL(url, { width: 1024, margin: 2 });
  const a = document.createElement("a");
  a.href = png;
  a.download = `${name}-qr.png`;
  a.click();
};

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  };
  return { copied, copy };
}

/** The public registration link: copy it, open it, or download a QR for posters and bulletins. */
function ShareLink({ url, token, open, churches, unit }: { url: string; token: string; open: boolean; churches: string[]; unit: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!open && <span className="text-xs text-muted">Registration closed</span>}
      <Button variant="ghost" onClick={() => copy("main", url)}>
        {copied === "main" ? "Copied ✓" : "Copy registration link"}
      </Button>
      <Button variant="ghost" onClick={() => downloadQr(url, "registration")}>
        QR code
      </Button>
      {churches.length > 1 && <ChurchLinks url={url} token={token} churches={churches} unit={unit} />}
      <a href={url} target="_blank" rel="noreferrer" className="rounded-full px-3 py-2 text-sm text-muted hover:text-ink">
        Open ↗
      </a>
    </div>
  );
}

/**
 * One link per church. People who use it skip the church question, so each
 * church's leaders can share their own link (or print its QR) with their members.
 */
function ChurchLinks({ url, token, churches, unit }: { url: string; token: string; churches: string[]; unit: string }) {
  const [show, setShow] = useState(false);
  const { copied, copy } = useCopy();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!show) return;
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setShow(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setShow(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [show]);
  const linkFor = (c: string) => `${url}?c=${churchCode(token, c)}`;
  const all = churches.map((c) => `${c}: ${linkFor(c)}`).join("\n");
  return (
    <div className="relative" ref={ref}>
      <Button variant="ghost" onClick={() => setShow((s) => !s)} aria-expanded={show}>
        {unit} links
      </Button>
      {show && (
        <div className="card-shadow absolute right-0 z-30 mt-1 w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-3 text-sm">
          <div className="mb-2 flex items-center justify-between gap-3 px-1">
            <p className="text-xs text-muted">Each link fills in the {unit.toLowerCase()} for them.</p>
            <button type="button" onClick={() => copy("all", all)} className="shrink-0 text-xs font-medium text-ink hover:underline">
              {copied === "all" ? "Copied ✓" : "Copy all"}
            </button>
          </div>
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {churches.map((c) => (
              <li key={c} className="flex items-center gap-2 px-1 py-2">
                <span className="min-w-0 flex-1 truncate font-medium">{c}</span>
                <button type="button" onClick={() => copy(c, linkFor(c))} className="rounded-full px-2.5 py-1 text-xs hover:bg-surface-2">
                  {copied === c ? "Copied ✓" : "Copy"}
                </button>
                <button type="button" onClick={() => downloadQr(linkFor(c), c.replace(/[^a-z0-9]+/gi, "-").toLowerCase())} className="rounded-full px-2.5 py-1 text-xs hover:bg-surface-2">
                  QR
                </button>
                <a href={linkFor(c)} target="_blank" rel="noreferrer" className="rounded-full px-2.5 py-1 text-xs text-muted hover:bg-surface-2 hover:text-ink" aria-label={`Open ${c} link`}>
                  ↗
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <EventPage />
    </Suspense>
  );
}
