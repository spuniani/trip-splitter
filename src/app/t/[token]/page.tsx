import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { TripApp } from "@/components/TripApp";
import { findTrip, isCreator, loadTrip } from "@/server/trips";

type Props = PageProps<"/t/[token]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const trip = await findTrip((await params).token);
  if (!trip) return { title: "Trip not found" };
  return {
    title: trip.name,
    manifest: `/t/${trip.token}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: trip.name },
  };
}

export default async function TripPage({ params }: Props) {
  const { token } = await params;
  const [record, trip, jar] = await Promise.all([findTrip(token), loadTrip(token), cookies()]);
  if (!record || !trip) notFound();
  const canReplaceLink = isCreator(record, jar.get(`creator_${trip.id}`)?.value);
  return <TripApp trip={trip} canReplaceLink={canReplaceLink} />;
}
