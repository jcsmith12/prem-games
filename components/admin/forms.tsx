"use client";

import { useState, useTransition } from "react";
import {
  addPlayer,
  clearOverride,
  enterPrediction,
  enterSurvivorPick,
  rescoreNow,
  sendTestMessage,
  setNotifyEnabled,
  setChooser,
  setMembership,
  setPabFixture,
  setResult,
  setWeekVoid,
  type AdminResult,
} from "@/app/(games)/admin/actions";
import type { NotifyKind } from "@/lib/notify/cards";

const btn =
  "rounded-btn min-h-11 px-4 text-sm font-bold disabled:opacity-50 disabled:cursor-default";
const primary = `${btn} bg-accent text-bg`;
const ghost = `${btn} border-line bg-surface-2 text-text border`;
const warn = `${btn} border border-[#FF7A6B] text-[#FF7A6B]`;
const field =
  "rounded-btn border-line bg-surface-2 min-h-11 w-full border px-3 text-base text-text";

/** Runs a server action and shows its message under the control. */
function useAction() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<AdminResult | null>(null);
  const run = (fn: () => Promise<AdminResult>, after?: (r: AdminResult) => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r);
      after?.(r);
    });
  const note = msg?.message ? (
    <p role="status" className={`mt-2 text-xs ${msg.ok ? "text-accent" : "text-[#FF7A6B]"}`}>
      {msg.message}
    </p>
  ) : null;
  return { pending, run, note };
}

function Stepper({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const b =
    "rounded-btn border-line bg-surface-2 flex size-10 items-center justify-center border font-bold";
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        className={b}
        aria-label={`${label} down`}
        onClick={() => onChange(Math.max(0, value - 1))}
      >
        −
      </button>
      <b className="font-display w-6 text-center text-[28px]" aria-label={label}>
        {value}
      </b>
      <button
        type="button"
        className={b}
        aria-label={`${label} up`}
        onClick={() => onChange(Math.min(20, value + 1))}
      >
        +
      </button>
    </span>
  );
}

// ── Results ──────────────────────────────────────────────────────────────

export function ResultRow(props: {
  id: number;
  home: string;
  away: string;
  homeGoals: number | null;
  awayGoals: number | null;
  status: string;
  overridden: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [h, setH] = useState(props.homeGoals ?? 0);
  const [a, setA] = useState(props.awayGoals ?? 0);
  const { pending, run, note } = useAction();
  const score =
    props.homeGoals != null && props.awayGoals != null
      ? `${props.homeGoals}–${props.awayGoals}`
      : "–";
  const tag = props.overridden
    ? "Override"
    : props.status === "FINISHED"
      ? "FT"
      : props.status === "POSTPONED"
        ? "P–P"
        : "Not played";

  if (editing)
    return (
      <li className="border-surface-2 border-b py-3 last:border-0">
        <div className="text-sm font-semibold">
          {props.home} v {props.away}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Stepper value={h} onChange={setH} label={`${props.home} goals`} />
          <span className="text-muted">–</span>
          <Stepper value={a} onChange={setA} label={`${props.away} goals`} />
          <span className="flex-1" />
          <button className={ghost} onClick={() => setEditing(false)} disabled={pending}>
            Cancel
          </button>
          <button
            className={primary}
            disabled={pending}
            onClick={() =>
              run(
                () => setResult(props.id, h, a),
                (r) => r.ok && setEditing(false),
              )
            }
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
        {note}
      </li>
    );

  return (
    <li className="border-surface-2 border-b py-3 last:border-0">
      <div className="flex items-center gap-3">
        <div className="flex-1 text-sm font-semibold">
          <div>{props.home}</div>
          <div>{props.away}</div>
        </div>
        <span
          className={`rounded-full px-2 py-1 text-[11px] font-bold ${props.overridden ? "bg-info text-bg" : "bg-surface-2 text-muted"}`}
        >
          {tag}
        </span>
        <span className="font-display w-12 text-right text-[22px] font-bold">{score}</span>
        <button className={`${ghost} min-h-9 px-3`} onClick={() => setEditing(true)}>
          Edit
        </button>
      </div>
      {props.overridden && (
        <button
          className="text-accent mt-1 min-h-9 text-xs font-semibold"
          disabled={pending}
          onClick={() => run(() => clearOverride(props.id))}
        >
          Use the data feed again
        </button>
      )}
      {note}
    </li>
  );
}

export function RescoreButton() {
  const { pending, run, note } = useAction();
  return (
    <div>
      <button className={primary} disabled={pending} onClick={() => run(rescoreNow)}>
        {pending ? "Re-scoring…" : "Re-score"}
      </button>
      {note}
    </div>
  );
}

// ── Points are Bad week ──────────────────────────────────────────────────

export function PabWeekForm(props: {
  weekId: number;
  weekNumber: number;
  status: string;
  chooserEntryId: number;
  fixtureId: number | null;
  /** Every game in the matchweek has finished. */
  over: boolean;
  predictions: number;
  nextChooser: string;
  entries: { id: number; name: string }[];
  fixtures: { id: number; label: string }[];
}) {
  const [askVoid, setAskVoid] = useState(false);
  const [pendingFixture, setPendingFixture] = useState<number | null | undefined>(undefined);
  const { pending, run, note } = useAction();
  const voided = props.status === "void";
  // A void week with no game comes back by choosing one.
  const revivable = voided && props.fixtureId == null;

  return (
    <div>
      <label className="text-muted mb-1.5 block text-xs font-semibold" htmlFor="chooser">
        Chooser this week
      </label>
      <select
        id="chooser"
        className={field}
        defaultValue={props.chooserEntryId}
        disabled={voided || pending}
        onChange={(e) => run(() => setChooser(props.weekId, Number(e.target.value)))}
      >
        {props.entries.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>

      <label className="text-muted mt-4 mb-1.5 block text-xs font-semibold" htmlFor="game">
        Game
      </label>
      <select
        id="game"
        className={field}
        value={pendingFixture === undefined ? (props.fixtureId ?? "") : (pendingFixture ?? "")}
        disabled={(voided && !revivable) || pending}
        onChange={(e) => {
          const v = e.target.value === "" ? null : Number(e.target.value);
          if (v === props.fixtureId) setPendingFixture(undefined);
          else if (props.over || props.predictions > 0) setPendingFixture(v);
          else run(() => setPabFixture(props.weekId, v));
        }}
      >
        <option value="">Not chosen yet</option>
        {props.fixtures.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label}
          </option>
        ))}
      </select>
      {pendingFixture !== undefined && (
        <div className="rounded-btn mt-3 border border-[#FF7A6B] p-3">
          <b>
            {pendingFixture === null
              ? "Clear the game?"
              : props.fixtureId == null
                ? "Use this game?"
                : "Change the game?"}
          </b>
          <p className="text-muted text-xs">
            {props.predictions > 0 &&
              `${props.predictions} prediction${props.predictions === 1 ? " has" : "s have"} been made for the current game. Changing it clears them. `}
            {props.over
              ? pendingFixture === null
                ? "All the games have finished, so the week will be void."
                : "This game has finished, so everyone gets 5 points until you enter their prediction under Picks."
              : "People will need to predict again."}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              className={warn}
              disabled={pending}
              onClick={() =>
                run(
                  () => setPabFixture(props.weekId, pendingFixture),
                  () => setPendingFixture(undefined),
                )
              }
            >
              {props.predictions > 0
                ? "Change and clear"
                : pendingFixture === null
                  ? "Clear the game"
                  : "Use this game"}
            </button>
            <button className={ghost} onClick={() => setPendingFixture(undefined)}>
              {props.fixtureId == null ? "Cancel" : "Keep it"}
            </button>
          </div>
        </div>
      )}

      {revivable && props.over ? (
        <p className="text-muted mt-4 text-xs">
          No game was chosen, so nobody scored this week. To bring it back, choose a game above.
        </p>
      ) : voided ? (
        <button
          className={`${ghost} mt-4 w-full`}
          disabled={pending}
          onClick={() => run(() => setWeekVoid(props.weekId, false))}
        >
          Undo void
        </button>
      ) : askVoid ? (
        <div className="rounded-btn mt-4 border border-[#FF7A6B] p-3">
          <b>Void week {props.weekNumber}?</b>
          <p className="text-muted text-xs">
            Nobody scores this week, and the rotation moves on to {props.nextChooser}.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              className={warn}
              disabled={pending}
              onClick={() =>
                run(
                  () => setWeekVoid(props.weekId, true),
                  () => setAskVoid(false),
                )
              }
            >
              Void the week
            </button>
            <button className={ghost} onClick={() => setAskVoid(false)}>
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <button className={`${warn} mt-4 w-full`} onClick={() => setAskVoid(true)}>
          Void this week…
        </button>
      )}
      {note}
    </div>
  );
}

// ── Picks on someone's behalf ───────────────────────────────────────────

export function PickForm(props: {
  players: {
    id: string;
    name: string;
    inSurvivor: boolean;
    inPab: boolean;
    survivorPick: string | null;
    prediction: string | null;
  }[];
  matchweekId: number | null;
  matchweekNumber: number | null;
  clubs: { id: number; name: string }[];
  week: { id: number; number: number; game: string | null } | null;
}) {
  const [who, setWho] = useState(props.players[0]?.id ?? "");
  const [game, setGame] = useState<"s" | "p">("s");
  const [club, setClub] = useState("");
  const [h, setH] = useState(1);
  const [a, setA] = useState(1);
  const { pending, run, note } = useAction();
  const p = props.players.find((x) => x.id === who);
  const current = game === "s" ? p?.survivorPick : p?.prediction;
  const inGame = game === "s" ? p?.inSurvivor : p?.inPab;

  return (
    <div>
      <label className="text-muted mb-1.5 block text-xs font-semibold" htmlFor="who">
        Player
      </label>
      <select id="who" className={field} value={who} onChange={(e) => setWho(e.target.value)}>
        {props.players.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <div className="mt-3 flex gap-2" role="group" aria-label="Game">
        <button
          className={game === "s" ? primary : ghost}
          aria-pressed={game === "s"}
          onClick={() => setGame("s")}
        >
          Survivor MW{props.matchweekNumber}
        </button>
        <button
          className={game === "p" ? primary : ghost}
          aria-pressed={game === "p"}
          onClick={() => setGame("p")}
        >
          {props.week ? `Points are Bad wk ${props.week.number}` : "No PaB week"}
        </button>
      </div>
      <p className="text-muted mt-3 text-xs">
        {!inGame ? (
          `${p?.name} isn't in this game.`
        ) : current ? (
          <>
            Current: <b className="text-text">{current}</b>
          </>
        ) : (
          "No entry yet."
        )}
      </p>

      {game === "s" ? (
        <>
          <label className="text-muted mt-3 mb-1.5 block text-xs font-semibold" htmlFor="club">
            Club to win
          </label>
          <select
            id="club"
            className={field}
            value={club}
            onChange={(e) => setClub(e.target.value)}
          >
            <option value="">Choose a club</option>
            {props.clubs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            className={`${primary} mt-4 w-full`}
            disabled={pending || !club || !inGame || props.matchweekId == null}
            onClick={() => run(() => enterSurvivorPick(who, props.matchweekId!, Number(club)))}
          >
            Save for {p?.name}
          </button>
        </>
      ) : (
        <>
          <p className="text-muted mt-3 mb-1.5 text-xs font-semibold">
            {props.week?.game ?? "No game chosen yet"}
          </p>
          <div className="flex items-center gap-2">
            <Stepper value={h} onChange={setH} label="Home goals" />
            <span className="text-muted">–</span>
            <Stepper value={a} onChange={setA} label="Away goals" />
          </div>
          <button
            className={`${primary} mt-4 w-full`}
            disabled={pending || !inGame || !props.week?.game}
            onClick={() => run(() => enterPrediction(who, props.week!.id, h, a))}
          >
            Save for {p?.name}
          </button>
        </>
      )}
      {note}
    </div>
  );
}

// ── Players ──────────────────────────────────────────────────────────────

export function MembershipButtons(props: {
  playerId: string;
  inSurvivor: boolean;
  inPab: boolean;
}) {
  const { pending, run, note } = useAction();
  return (
    <div className="flex flex-col items-end">
      <div className="flex gap-1.5">
        <button
          className={`${props.inSurvivor ? primary : ghost} min-h-9 px-3`}
          aria-pressed={props.inSurvivor}
          disabled={pending}
          onClick={() => run(() => setMembership(props.playerId, "survivor", !props.inSurvivor))}
        >
          Survivor
        </button>
        <button
          className={`${props.inPab ? primary : ghost} min-h-9 px-3`}
          aria-pressed={props.inPab}
          disabled={pending}
          onClick={() => run(() => setMembership(props.playerId, "pab", !props.inPab))}
        >
          PaB
        </button>
      </div>
      {note}
    </div>
  );
}

export function AddPlayerForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const { pending, run, note } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => addPlayer(name, email),
          (r) => {
            if (r.ok) {
              setName("");
              setEmail("");
            }
          },
        );
      }}
    >
      <label className="text-muted mb-1.5 block text-xs font-semibold" htmlFor="pname">
        Name
      </label>
      <input
        id="pname"
        className={field}
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
      />
      <label className="text-muted mt-3 mb-1.5 block text-xs font-semibold" htmlFor="pemail">
        Work email
      </label>
      <input
        id="pemail"
        type="email"
        className={field}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="off"
      />
      <p className="text-muted mt-2 text-xs">
        They sign in with this email; nobody else can join. Add them to a game from the list above
        once they&apos;re in.
      </p>
      <button className={`${primary} mt-3 w-full`} disabled={pending}>
        {pending ? "Adding…" : "Add player"}
      </button>
      {note}
    </form>
  );
}

// ── Teams ────────────────────────────────────────────────────────────────

export function NotifyToggle(props: { kind: NotifyKind; label: string; enabled: boolean }) {
  const { pending, run, note } = useAction();
  return (
    <li className="border-surface-2 border-b py-3 last:border-0">
      <div className="flex items-center gap-3">
        <span className="flex-1 text-sm font-semibold">{props.label}</span>
        <button
          role="switch"
          aria-checked={props.enabled}
          aria-label={props.label}
          disabled={pending}
          onClick={() => run(() => setNotifyEnabled(props.kind, !props.enabled))}
          className={`relative h-7 w-12 flex-none rounded-full ${props.enabled ? "bg-accent" : "bg-line"}`}
        >
          <span
            className={`absolute top-[3px] size-[22px] rounded-full ${props.enabled ? "bg-bg left-[23px]" : "bg-muted left-[3px]"}`}
          />
        </button>
      </div>
      {note}
    </li>
  );
}

export function TestMessageButton({ disabled }: { disabled: boolean }) {
  const { pending, run, note } = useAction();
  return (
    <div className="mt-3">
      <button
        className={`${ghost} w-full`}
        disabled={disabled || pending}
        onClick={() => run(sendTestMessage)}
      >
        {pending ? "Sending…" : "Send test message"}
      </button>
      {note}
    </div>
  );
}
