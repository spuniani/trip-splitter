import { NewTripForm } from "@/components/NewTripForm";
import { RecentTrips } from "@/components/RecentTrips";

export default function Home() {
  return (
    <>
      <header className="band">
        <div className="wrap">
          <h1>Trip Splitter</h1>
          <p>Add what you spent in any currency and see who owes whom. No sign-up, just a link.</p>
        </div>
      </header>
      <main className="wrap">
        <RecentTrips />
        <NewTripForm />
      </main>
    </>
  );
}
