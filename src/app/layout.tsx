import type { Metadata } from "next";
import { event } from "@/lib/event";
import "./globals.css";
export const metadata: Metadata = {
 title: event.name, description: event.description,
 ...(process.env.APP_ORIGIN ? { metadataBase: new URL(process.env.APP_ORIGIN) } : {}),
 openGraph: { title: event.name, description: `${event.dateLabel} · ${event.time} · ${event.city}`, type: "website", locale: "ru_RU" },
 robots: { index: false, follow: false },
};
export default function Layout({children}:{children:React.ReactNode}) {return <html lang="ru"><body>{children}</body></html>}
