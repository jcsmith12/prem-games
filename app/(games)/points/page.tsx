import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { getFixtureById, getFixtures, hasKickedOff, type Fixture } from "@/lib/data/league";
import {
  getPabEntries,
  getPabHistory,
  getPabStandings,
  getPabWeeks,
  getPredictions,
  getSubmitted,
  getWeekPoints,
  type PabPrediction,
} from "@/lib/data/pab";
import { formatKickoff, LEAGUE_ZONES } from "@/lib/time";
import { ComingSoon, SectionTitle } from "@/components/ui";
import { Notice } from "@/components/ui-extra";
import { ChooseFixture } from "@/components/points/choose-fixture";
import { PredictCard } from "@/components/points/predict-card";
import { PastWeeks } from "@/components/points/past-weeks";

export const metadata = { title: "Points are Bad · Prem Games" };

const PT = LEAGUE_ZONES.PT;
const when = (iso: string) =>
  `${new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: PT }).format(new Date(iso)).replace(",", "")} · ${formatKickoff(new Date(iso), PT)} PT`;

export default function PointsPage() {
  return (
    <Suspense fallback={<div className="rounded-card bg-surface h-64 animate-pulse" />}>
      <Points />
    </Suspense>
  );
}

async function Points() {
  // League data loads alongside the sign-in check (see Survivor).
  const data = Promise.all([getPabEntries(), getPabWeeks(), getPabStandings(), getPabHistory()]);
  const session = await getSession();
  if (session.kind !== "member") {
    return (
      <ComingSoon title="Points are Bad">
        Predict the chosen fixture&apos;s exact score; lowest total wins. Sign in to play.
      </ComingSoon>
    );
  }
  const me = session.player;
  const [entries, weeks, standings, history] = await data;
  const mine = entries.find((e) => e.playerId === me.id);
  if (!mine) {
    return (
      <Notice title="Not in Points are Bad">
        You&apos;re not in Points are Bad this season. Ask the league admin if you&apos;d like to
        join.
      </Notice>
    );
  }

  const current =
    weeks.find((w) => ["awaiting_choice", "open", "locked"].includes(w.status)) ?? null;
  const last = [...weeks].reverse().find((w) => w.status === "scored") ?? null;
  const youChoose = current?.chooserEntryId === mine.id;
  const pickLabel = current
    ? `Week ${current.weekNumber} · ${youChoose ? "Your pick" : `${current.chooserName}'s pick`}`
    : "";

  // Everything this week's card and last week's card need, in one go.
  const choosing = current?.status === "awaiting_choice";
  const live = current && !choosing ? current : null;
  const lastId = last?.fixtureId ? last.id : null;
  const [choices, fx, preds, submitted, lastFx, lastPreds, pts] = await Promise.all([
    choosing && youChoose && current.matchweekId
      ? getFixtures(current.matchweekId)
      : ([] as Fixture[]),
    live?.fixtureId ? getFixtureById(live.fixtureId) : null,
    live ? getPredictions(live.id) : ([] as PabPrediction[]),
    live ? getSubmitted(live.id) : ([] as number[]),
    last?.fixtureId ? getFixtureById(last.fixtureId) : null,
    lastId !== null ? getPredictions(lastId) : ([] as PabPrediction[]),
    lastId !== null ? getWeekPoints(lastId, mine.id) : null,
  ]);

  let card: React.ReactNode;
  if (!current) {
    card = (
      <Notice title="No game yet">
        The next week opens about four days before its first kickoff.
      </Notice>
    );
  } else if (current.status === "awaiting_choice") {
    if (youChoose && current.matchweekId) {
      const fixtures = choices.filter((f) => !hasKickedOff(f.kickoff));
      card = (
        <ChooseFixture
          weekId={current.id}
          label={pickLabel}
          options={fixtures.map((f) => ({
            id: f.id,
            label: `${f.home.name} v ${f.away.name}`,
            when: when(f.kickoff),
          }))}
        />
      );
    } else {
      card = (
        <Notice title={`Waiting for ${current.chooserName}`}>
          It&apos;s {current.chooserName}&apos;s turn to choose this week&apos;s game. You&apos;ll
          be able to predict as soon as they do.
        </Notice>
      );
    }
  } else {
    if (!fx) {
      card = (
        <Notice title="Game not found">
          This week&apos;s game is missing. The admin has been told.
        </Notice>
      );
    } else {
      const kicked = hasKickedOff(fx.kickoff);
      const myPred = preds.find((p) => p.entryId === mine.id) ?? null;
      const chips = entries.map((e) => {
        const p = preds.find((x) => x.entryId === e.id);
        return {
          name: e.id === mine.id ? "You" : e.name,
          in: submitted.includes(e.id),
          score: kicked && p ? `${p.home}–${p.away}` : null,
        };
      });
      card = (
        <PredictCard
          weekId={current.id}
          label={pickLabel}
          home={fx.home.shortName}
          away={fx.away.shortName}
          kickoff={`Kicks off ${when(fx.kickoff)}`}
          locked={kicked}
          initial={myPred ? { home: myPred.home, away: myPred.away } : null}
          inCount={submitted.length}
          total={entries.length}
          chips={chips}
        />
      );
    }
  }

  let lastCard: React.ReactNode = null;
  if (last) {
    const p = lastPreds.find((x) => x.entryId === mine.id);
    const fx = lastFx;
    if (fx && fx.homeGoals != null && fx.awayGoals != null) {
      lastCard = (
        <section className="border-line bg-surface mt-6 flex items-center justify-between rounded-2xl border px-[18px] py-4">
          <div>
            <div className="text-muted text-xs font-semibold tracking-[0.08em] uppercase">
              Last week · {last.chooserEntryId === mine.id ? "Your" : `${last.chooserName}'s`} pick
            </div>
            <div className="mt-1.5 text-base font-bold">
              {fx.home.shortName} {fx.homeGoals}–{fx.awayGoals} {fx.away.shortName}
            </div>
            <div className="text-muted text-[13px]">
              {p
                ? `You said ${p.home}–${p.away}${pts === 0 ? " · bang on" : ""}`
                : "No prediction · 5 points"}
            </div>
          </div>
          <div className="text-right">
            <div className="font-display text-accent text-[44px] leading-none font-extrabold">
              {pts ?? "–"}
            </div>
            <div className="text-muted text-xs">points</div>
          </div>
        </section>
      );
    }
  }

  return (
    <>
      {card}
      {lastCard}
      <div className="mt-7 mb-2.5 flex items-baseline justify-between">
        <SectionTitle>Table</SectionTitle>
        <div className="text-muted text-xs">Lowest wins</div>
      </div>
      <div className="border-line bg-surface rounded-2xl border px-4 py-1.5">
        {standings.map((s, i) => {
          const prev = standings
            .slice(0, i)
            .reverse()
            .find((x) => !x.isBot);
          const isMe = s.entryId === mine.id;
          return (
            <div
              key={s.entryId ?? "bot"}
              className={`border-surface-2 grid grid-cols-[22px_minmax(0,1fr)_60px_36px] items-center gap-2.5 border-b py-2.5 last:border-0 ${s.isBot ? "opacity-75" : ""}`}
            >
              <div className="text-muted text-[13px] font-semibold">
                {s.isBot ? "·" : prev && prev.rank === s.rank ? "=" : s.rank}
              </div>
              <div
                className={`truncate text-sm ${isMe ? "text-accent font-bold" : s.isBot ? "text-muted italic" : "font-medium"}`}
              >
                {s.name}
              </div>
              <div className="text-muted text-right text-xs">
                {s.isBot ? "ghost" : s.gap === 0 ? "leader" : `+${s.gap}`}
              </div>
              <div className="font-display text-right text-xl font-bold">{s.total}</div>
            </div>
          );
        })}
      </div>
      <p className="text-muted mt-2.5 text-xs leading-relaxed">
        Points = how far off each team&apos;s goals you were, added up. Exact score scores 0; no
        prediction scores 5.
      </p>
      <PastWeeks weeks={history} myEntryId={mine.id} />
    </>
  );
}
