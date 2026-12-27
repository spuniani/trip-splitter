"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createTrip } from "@/app/actions";
import type { Currency } from "@/lib/currency";
import { CurrencySelect, ErrorText } from "./fields";
import { store } from "./storage";

export function NewTripForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [people, setPeople] = useState(["", "", "", ""]);
  const [home, setHome] = useState<Currency>("INR");
  const [spending, setSpending] = useState<Currency>("THB");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const result = await createTrip({
          name,
          homeCurrency: home,
          defaultCurrency: spending,
          members: people.filter((p) => p.trim() !== ""),
        });
        if (!result.ok) return setError(result.error);
        store("just-created", result.data.token);
        router.push(`/t/${result.data.token}`);
      } catch {
        setError("Couldn’t reach the server. Check your connection and try again.");
      }
    });
  }

  return (
    <section>
      <h2>Start a new trip</h2>
      <form className="stack" onSubmit={submit}>
        <div>
          <label htmlFor="trip-name">Trip name</label>
          <input
            id="trip-name"
            value={name}
            maxLength={80}
            required
            placeholder="Thailand 2027"
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <fieldset>
          <legend>Who’s going?</legend>
          <div className="pair">
            {people.map((person, i) => (
              <input
                key={i}
                aria-label={`Person ${i + 1}`}
                placeholder={i === 0 ? "Your name" : `Person ${i + 1}`}
                value={person}
                maxLength={40}
                autoComplete="off"
                onChange={(e) => setPeople(people.map((p, j) => (j === i ? e.target.value : p)))}
              />
            ))}
          </div>
          {people.length < 30 && (
            <button type="button" className="quiet" onClick={() => setPeople([...people, ""])}>
              Add another person
            </button>
          )}
        </fieldset>
        <div className="pair">
          <div>
            <label htmlFor="spending">Spending in</label>
            <CurrencySelect id="spending" value={spending} onChange={setSpending} />
          </div>
          <div>
            <label htmlFor="home">Settling up in</label>
            <CurrencySelect id="home" value={home} onChange={setHome} />
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
        <button className="primary" disabled={pending}>
          {pending ? "Creating…" : "Create trip"}
        </button>
      </form>
    </section>
  );
}
