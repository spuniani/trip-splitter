"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { replaceLink, saveMember, setTripRate } from "@/app/actions";
import type { TripView } from "@/server/trips";
import { MemberSelect } from "./fields";
import { store } from "./storage";
import type { TripProps } from "./TripApp";

export function ShareButton({ trip }: { trip: TripView }) {
  const [message, setMessage] = useState("");
  async function share() {
    const url = `${location.origin}/t/${trip.token}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: trip.name, url });
      } else {
        await navigator.clipboard.writeText(url);
        setMessage("Link copied");
      }
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage(url);
    }
  }
  return (
    <>
      <button className="primary" onClick={share}>
        Share trip link
      </button>
      <p className="hint" role="status">
        {message}
      </p>
    </>
  );
}

export function TripTab(props: TripProps & { canReplaceLink: boolean }) {
  const { trip, context, act, pending, offline } = props;
  const router = useRouter();
  const [newName, setNewName] = useState("");
  const [rate, setRate] = useState(trip.tripRate ?? "");
  const [confirming, setConfirming] = useState(false);

  async function replace() {
    let next = "";
    const worked = await act(async () => {
      const result = await replaceLink(context);
      if (!result.ok) return result;
      next = result.data.token;
      return { ok: true, data: null };
    });
    if (!worked) return;
    store("just-created", next);
    router.replace(`/t/${next}`);
  }

  return (
    <>
      <section>
        <h2>Share</h2>
        <p>Anyone with the link can see and edit this trip, so only send it to your group.</p>
        <ShareButton trip={trip} />
      </section>

      <section>
        <h2>People</h2>
        <div className="stack">
          <div>
            <label htmlFor="me">On this phone, you are</label>
            <MemberSelect
              id="me"
              value={context.actorId ?? ""}
              members={trip.members}
              onChange={(id) => store(`me:${trip.id}`, id)}
            />
          </div>
          {trip.members.map((m) => (
            <NameForm key={`${m.id} ${m.name}`} {...props} member={m} />
          ))}
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act(() => saveMember(context, null, newName))) setNewName("");
            }}
          >
            <input
              aria-label="New person’s name"
              placeholder="Someone new"
              required
              maxLength={40}
              autoComplete="off"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button disabled={pending || offline}>Add</button>
          </form>
          <p className="hint">Someone new is only included in expenses added from now on.</p>
        </div>
      </section>

      {trip.defaultCurrency !== trip.homeCurrency && (
        <section>
          <h2>Trip exchange rate</h2>
          <p>
            Changed cash together? Set the rate you got and new {trip.defaultCurrency} expenses will
            use it. Saved expenses keep their rate.
          </p>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => setTripRate(context, rate));
            }}
          >
            <input
              aria-label={`${trip.homeCurrency} per 1 ${trip.defaultCurrency}`}
              placeholder={`${trip.homeCurrency} per 1 ${trip.defaultCurrency}`}
              inputMode="decimal"
              autoComplete="off"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            <button disabled={pending || offline}>Save</button>
          </form>
          <p className="hint">
            {trip.tripRate
              ? `Now 1 ${trip.defaultCurrency} = ${trip.tripRate} ${trip.homeCurrency}. Clear the box and save to go back to market rates.`
              : "Not set, so expenses use the market rate for their date."}
          </p>
        </section>
      )}

      <section>
        <h2>Backup</h2>
        <p>Download every expense and payment as a spreadsheet file.</p>
        {offline ? (
          <button disabled>Download CSV</button>
        ) : (
          <a className="button" href={`/t/${trip.token}/export`} download>
            Download CSV
          </a>
        )}
      </section>

      {props.canReplaceLink && (
        <section>
          <h2>Replace the link</h2>
          <p>
            If the link reached the wrong person, make a new one. The old link stops working for
            everyone, so you’ll need to share the new one.
          </p>
          {confirming ? (
            <div className="choices">
              <button className="danger" disabled={pending || offline} onClick={replace}>
                Yes, replace it
              </button>
              <button className="quiet" onClick={() => setConfirming(false)}>
                Keep the current link
              </button>
            </div>
          ) : (
            <button disabled={offline} onClick={() => setConfirming(true)}>
              Replace link
            </button>
          )}
        </section>
      )}
    </>
  );
}

function NameForm({
  member,
  context,
  act,
  pending,
  offline,
}: TripProps & { member: { id: string; name: string } }) {
  const [name, setName] = useState(member.name);
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        void act(() => saveMember(context, member.id, name));
      }}
    >
      <input
        aria-label={`Name of ${member.name}`}
        required
        maxLength={40}
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {name !== member.name && <button disabled={pending || offline}>Rename</button>}
    </form>
  );
}
