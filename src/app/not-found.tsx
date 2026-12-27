import Link from "next/link";
import { ForgetTrip } from "@/components/ForgetTrip";

export default function NotFound() {
  return (
    <main className="wrap message">
      <ForgetTrip />
      <h1>This link doesn’t work</h1>
      <p>It may be incomplete, or someone replaced it. Ask your group for the latest link.</p>
      <Link className="button" href="/">
        Go to the start page
      </Link>
    </main>
  );
}
