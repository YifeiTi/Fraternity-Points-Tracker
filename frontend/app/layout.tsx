import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Brotherhood Points",
  description: "Fraternity attendance and points management",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <nav className="top-nav">
            <Link href="/" className="brand">
              <span className="brand-title">Brotherhood Points</span>
              <span className="brand-subtitle">Attendance and member tracking</span>
            </Link>
            <div className="nav-links">
              <Link className="nav-link" href="/memberlist">Members</Link>
              <Link className="nav-link" href="/members">Add Member</Link>
              <Link className="nav-link" href="/add-events">Add Event</Link>
              <Link className="nav-link" href="/add_attendance">Attendance</Link>
            </div>
          </nav>
          {children}
        </div>
      </body>
    </html>
  );
}
