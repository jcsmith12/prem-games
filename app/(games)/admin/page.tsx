import { Suspense } from "react";
import Link from "next/link";
import { getAdmin } from "@/lib/admin/guard";
import { getAdminData, type AdminData } from "@/lib/data/admin";
import { chooserForWeek } from "@/lib/scoring";
import { formatKickoff, formatDay, LEAGUE_ZONES } from "@/lib/time";
import { Card } from "@/components/ui";
import { Notice } from "@/components/ui-extra";
import {
  AddPlayerForm,
  MembershipButtons,
  PabWeekForm,
  PickForm,
  NotifyToggle,
  RescoreButton,
  ResultRow,
  TestMessageButton,
} from "@/components/admin/forms";
import { NOTIFY_KINDS } from "@/lib/notify/cards";

export const metadata = { title: "Admin · Prem Games" };

const SECTIONS = [
  ["results", "Results"],
  ["pab", "Points are Bad"],
  ["picks", "Picks"],
  ["players", "Players"],
  ["teams", "Teams"],
  ["log", "Log"],
] as const;
type Section = (typeof SECTIONS)[number][0];
const PT = LEAGUE_ZONES.PT;

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<div className="rounded-card bg-surface h-64 animate-pulse" />}>
      <Admin searchParams={searchParams} />
    </Suspense>
  );
}

async function Admin({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  const admin = await getAdmin();
  if (!admin) return <Notice title="Admins only">This page is for the league admin.</Notice>;

  const { s, mw } = await searchParams;
  const section: Section = SECTIONS.some(([k]) => k === s) ? (s as Section) : "results";
  const data = await getAdminData(mw ? Number(mw) : undefined);
  if (!data) return <Notice title="No season">There&apos;s no current season yet.</Notice>;

  return (
    <>
      <h1 className="font-display text-[34px] leading-none font-extrabold uppercase">Admin</h1>
      <p className="text-muted mt-1 text-sm">
        Only you can see this. Every change is written to the log.
      </p>
      <nav
        aria-label="Admin sections"
        className="-mx-5 mt-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-5 pb-1"
      >
        {SECTIONS.map(([k, label]) => (
          <Link
            key={k}
            href={`/admin?s=${k}`}
            aria-current={k === section ? "page" : undefined}
            className={
              "flex min-h-10 flex-none items-center rounded-full border px-3.5 text-[13px] " +
              (k === section
                ? "bg-accent border-accent text-bg font-bold"
                : "border-line bg-surface text-muted font-semibold")
            }
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="mt-5">
        {section === "results" && <Results data={data} />}
        {section === "pab" && <Pab data={data} />}
        {section === "picks" && <Picks data={data} />}
        {section === "players" && <Players data={data} />}
        {section === "teams" && <Teams data={data} />}
        {section === "log" && <Log data={data} />}
      </div>
    </>
  );
}

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="font-display mb-2.5 text-2xl font-bold uppercase">{children}</h2>
);

function Results({ data }: { data: AdminData }) {
  const n = data.shown?.number ?? 0;
  return (
    <>
      <div className="flex items-center justify-between">
        <H2>Matchweek {n} results</H2>
        <WeekSteps data={data} section="results" n={n} />
      </div>
      <p className="text-muted mb-3 text-xs">
        Scores come from the data feed every 5 minutes on match days. Override one only if the feed
        is wrong; it sticks until you hand it back to the feed.
      </p>
      <Card className="py-1">
        <ul>
          {data.fixtures.map((f) => (
            <ResultRow
              key={f.id}
              id={f.id}
              home={f.home.name}
              away={f.away.name}
              homeGoals={f.homeGoals}
              awayGoals={f.awayGoals}
              status={f.status}
              overridden={f.overridden}
            />
          ))}
        </ul>
      </Card>
      <Card className="mt-2.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <b>Re-score everything</b>
            <p className="text-muted text-xs">
              Recalculates Survivor ticks and Points are Bad weeks from the stored results.
            </p>
          </div>
          <RescoreButton />
        </div>
      </Card>
    </>
  );
}

/** ‹ › links to the matchweek before and after. */
function WeekSteps({ data, section, n }: { data: AdminData; section: Section; n: number }) {
  const has = (k: number) => data.matchweeks.some((m) => m.number === k);
  const step =
    "rounded-btn border-line bg-surface flex min-h-10 min-w-10 items-center justify-center border font-bold";
  return (
    <div className="flex gap-1.5">
      {has(n - 1) ? (
        <Link
          className={step}
          aria-label="Previous matchweek"
          href={`/admin?s=${section}&mw=${n - 1}`}
        >
          ‹
        </Link>
      ) : null}
      {has(n + 1) ? (
        <Link className={step} aria-label="Next matchweek" href={`/admin?s=${section}&mw=${n + 1}`}>
          ›
        </Link>
      ) : null}
    </div>
  );
}

function Pab({ data }: { data: AdminData }) {
  const t = data.picks;
  if (!t) return <Notice title="No matchweek">There are no matchweeks yet.</Notice>;
  const n = t.matchweek.number;
  const w = t.pabWeek;
  const isCurrent = t.matchweek.id === data.current?.id;
  const over = t.matchweek.status === "complete";
  const header = (
    <>
      <div className="flex items-center justify-between">
        <H2>Points are Bad · week {w?.weekNumber ?? n}</H2>
        <WeekSteps data={data} section="pab" n={n} />
      </div>
      {!isCurrent && data.current ? (
        <p className="text-muted mb-3 text-xs">
          <b className="text-text">{over ? "Past week." : "Later week."}</b>{" "}
          {over ? "Changes here update the table straight away. " : ""}
          <Link className="text-accent underline" href="/admin?s=pab">
            Back to week {data.current.number}
          </Link>
        </p>
      ) : null}
    </>
  );
  if (!w)
    return (
      <>
        {header}
        <Notice title="No week yet">
          The Points are Bad week is created when matchweek {n} opens.
        </Notice>
      </>
    );
  const entries = data.players
    .filter((p) => p.pabEntryId != null)
    .sort((a, b) => a.rotationOrder! - b.rotationOrder!)
    .map((p) => ({ id: p.pabEntryId!, name: p.name }));
  // Later weeks follow the fixed rotation, even if this week's chooser was changed.
  const order = entries.map((e) => e.name);
  const rota = order.map((_, k) => ({
    week: w.weekNumber + k,
    name:
      k === 0
        ? (entries.find((e) => e.id === w.chooserEntryId)?.name ?? "?")
        : chooserForWeek(order, w.weekNumber + k),
  }));
  return (
    <>
      {header}
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <span className="text-muted text-sm">Status</span>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${w.status === "void" ? "text-bg bg-[#FF7A6B]" : "bg-accent text-bg"}`}
          >
            {w.status.replace("_", " ")}
          </span>
        </div>
        <PabWeekForm
          key={w.id}
          weekId={w.id}
          weekNumber={w.weekNumber}
          status={w.status}
          chooserEntryId={w.chooserEntryId}
          fixtureId={w.fixtureId}
          over={over}
          predictions={t.predictions.length}
          nextChooser={rota[1]?.name ?? "the next person"}
          entries={entries}
          fixtures={t.fixtures
            .filter((f) => !over || f.status === "FINISHED" || f.id === w.fixtureId)
            .map((f) => ({
              id: f.id,
              label: `${f.home.name} v ${f.away.name} · ${formatDay(new Date(f.kickoff), PT)} ${formatKickoff(new Date(f.kickoff), PT)} PT`,
            }))}
        />
      </Card>
      {isCurrent && (
        <>
          <H2>
            <span className="mt-6 block">Rotation</span>
          </H2>
          <Card className="py-1">
            <ul>
              {rota.map((e, k) => (
                <li
                  key={e.week}
                  className="border-surface-2 flex items-center gap-3 border-b py-3 last:border-0"
                >
                  <span className="text-muted w-14 text-sm">Wk {e.week}</span>
                  <span className="flex-1 font-semibold">{e.name}</span>
                  {k === 0 && (
                    <span className="bg-accent text-bg rounded-full px-2 py-1 text-[11px] font-bold">
                      This week
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}

function Picks({ data }: { data: AdminData }) {
  const t = data.picks;
  if (!t) return <Notice title="No matchweek">There are no matchweeks yet.</Notice>;
  const n = t.matchweek.number;
  const isCurrent = t.matchweek.id === data.current?.id;
  const fx = t.pabWeek?.fixtureId
    ? t.fixtures.find((f) => f.id === t.pabWeek!.fixtureId)
    : undefined;
  const clubsThisWeek = t.fixtures.flatMap((f) => [f.home, f.away]);
  const players = data.players
    .filter((p) => p.survivorEntryId != null || p.pabEntryId != null)
    .map((p) => {
      const sp = t.survivorPicks.find((x) => x.entryId === p.survivorEntryId);
      const pr = t.predictions.find((x) => x.entryId === p.pabEntryId);
      return {
        id: p.id,
        name: p.name,
        inSurvivor: p.survivorEntryId != null,
        inPab: p.pabEntryId != null,
        survivorPick: sp
          ? (clubsThisWeek.find((c) => c.code === sp.clubCode)?.name ?? sp.clubCode)
          : null,
        prediction: pr ? `${pr.home}–${pr.away}` : null,
      };
    });
  const missS = players.filter((p) => p.inSurvivor && !p.survivorPick).map((p) => p.name);
  const missP = players.filter((p) => p.inPab && !p.prediction).map((p) => p.name);
  const clubs = [...clubsThisWeek]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name }));
  const result =
    fx && fx.homeGoals != null && fx.awayGoals != null ? ` (${fx.homeGoals}–${fx.awayGoals})` : "";
  return (
    <>
      <div className="flex items-center justify-between">
        <H2>Enter a pick · MW{n}</H2>
        <WeekSteps data={data} section="picks" n={n} />
      </div>
      <p className="text-muted mb-3 text-xs">
        {isCurrent ? (
          "For when someone sends their pick in the chat, or is still on the spreadsheet. This works after the deadline too. "
        ) : (
          <>
            <b className="text-text">Past matchweek.</b> Saving here changes that week&apos;s result
            for the player, and the tables update straight away.{" "}
            {!isCurrent && data.current ? (
              <Link className="text-accent underline" href="/admin?s=picks">
                Back to MW{data.current.number}
              </Link>
            ) : null}{" "}
          </>
        )}
        No Survivor pick: {missS.join(", ") || "nobody"}. No Points are Bad prediction:{" "}
        {missP.join(", ") || "nobody"}.
      </p>
      <Card>
        <PickForm
          key={t.matchweek.id}
          players={players}
          matchweekId={t.matchweek.id}
          matchweekNumber={n}
          clubs={clubs}
          week={
            t.pabWeek
              ? {
                  id: t.pabWeek.id,
                  number: t.pabWeek.weekNumber,
                  game: fx ? `${fx.home.name} v ${fx.away.name}${result}` : null,
                }
              : null
          }
        />
      </Card>
    </>
  );
}

function Players({ data }: { data: AdminData }) {
  return (
    <>
      <H2>Players</H2>
      <Card className="py-1">
        <ul>
          {data.players.map((p) => (
            <li
              key={p.id}
              className="border-surface-2 flex items-center gap-3 border-b py-3 last:border-0"
            >
              <div className="flex-1">
                <div className="font-semibold">
                  {p.name}
                  {p.isAdmin && (
                    <span className="bg-accent text-bg ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold">
                      Admin
                    </span>
                  )}
                </div>
                <div className="text-muted text-xs break-all">
                  {p.email}
                  {p.signedIn ? "" : " · not signed in yet"}
                </div>
              </div>
              <MembershipButtons
                playerId={p.id}
                inSurvivor={p.survivorEntryId != null}
                inPab={p.pabEntryId != null}
              />
            </li>
          ))}
        </ul>
      </Card>
      <H2>
        <span className="mt-6 block">Add a player</span>
      </H2>
      <Card>
        <AddPlayerForm />
      </Card>
    </>
  );
}

function Log({ data }: { data: AdminData }) {
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: PT,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  return (
    <>
      <H2>Change log</H2>
      {data.log.length === 0 ? (
        <Notice title="Nothing yet">Admin changes will show up here.</Notice>
      ) : (
        <Card className="py-1">
          <ul>
            {data.log.map((l, i) => (
              <li
                key={i}
                className="border-surface-2 flex gap-3 border-b py-3 text-sm last:border-0"
              >
                <span className="text-muted w-24 flex-none text-xs">{fmt(l.at)}</span>
                <span className="flex-1">
                  <b>{l.action}</b> · {l.target}
                  {l.actor ? <span className="text-muted"> · {l.actor}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function Teams({ data }: { data: AdminData }) {
  const t = data.teams;
  const fmt = (iso: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: PT,
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  return (
    <>
      <H2>Teams · Football chat</H2>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <b>{t.connected ? "Workflow connected" : "Not connected yet"}</b>
            <p className="text-muted text-xs">
              {t.connected
                ? "Posts as the Workflows bot. The link is stored as a secret in Vercel."
                : "Add the workflow link to Vercel as TEAMS_WEBHOOK_URL, then redeploy."}
            </p>
          </div>
          <span
            className={`flex-none rounded-full px-2.5 py-1 text-xs font-bold ${t.connected ? "bg-accent text-bg" : "bg-surface-2 text-muted"}`}
          >
            {t.connected ? "Connected" : "Not set"}
          </span>
        </div>
        <TestMessageButton disabled={!t.connected} />
      </Card>
      <H2>
        <span className="mt-6 block">Messages</span>
      </H2>
      <Card className="py-1">
        <ul>
          {NOTIFY_KINDS.map((k) => (
            <NotifyToggle
              key={k.kind}
              kind={k.kind}
              label={k.label}
              enabled={t.enabled[k.kind] ?? true}
            />
          ))}
        </ul>
      </Card>
      <H2>
        <span className="mt-6 block">Last sends</span>
      </H2>
      {t.sends.length === 0 ? (
        <Notice title="Nothing sent yet">
          Messages will show here with whether Teams accepted them.
        </Notice>
      ) : (
        <Card className="py-1">
          <ul>
            {t.sends.map((r, i) => (
              <li
                key={i}
                className="border-surface-2 flex items-center gap-3 border-b py-3 text-sm last:border-0"
              >
                <span className="text-muted w-24 flex-none text-xs">{fmt(r.at)}</span>
                <span className="flex-1">{r.title}</span>
                <span
                  className={`flex-none rounded-full px-2 py-1 text-[11px] font-bold ${r.status === "sent" ? "bg-accent text-bg" : r.status === "failed" ? "text-bg bg-[#FF7A6B]" : "bg-surface-2 text-muted"}`}
                  title={r.error ?? undefined}
                >
                  {r.status === "sent"
                    ? r.attempts > 1
                      ? "Sent after retry"
                      : "Sent"
                    : r.status === "failed"
                      ? "Failed"
                      : "Sending"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
