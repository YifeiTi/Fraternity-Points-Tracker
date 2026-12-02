import Link from "next/link";

export default async function Home(){
    return(
        <main className="content-grid">
            <section className="hero">
                <div>
                    <p className="eyebrow">Fraternity operations</p>
                    <h1>Track events, members, and attendance points.</h1>
                    <p className="hero-copy">
                        A focused admin workspace for managing brotherhood participation.
                        Add members, create events, and record check-ins without hunting
                        through disconnected pages.
                    </p>
                    <div className="action-grid">
                        <Link className="action-card" href="/members">
                            <strong>Add Member</strong>
                            <span>Create a member record with pledge class year and ID.</span>
                        </Link>
                        <Link className="action-card" href="/memberlist">
                            <strong>Member Directory</strong>
                            <span>Review current members and their attendance point totals.</span>
                        </Link>
                        <Link className="action-card" href="/add_attendance">
                            <strong>Take Attendance</strong>
                            <span>Record a member check-in for an existing event.</span>
                        </Link>
                    </div>
                </div>
                <aside className="stats-grid">
                    <div className="stat-card">
                        <span className="stat-number">01</span>
                        <span className="muted">Create events before attendance night.</span>
                    </div>
                    <div className="stat-card">
                        <span className="stat-number">02</span>
                        <span className="muted">Add members once, then reuse them for check-ins.</span>
                    </div>
                    <div className="stat-card">
                        <span className="stat-number">03</span>
                        <span className="muted">Use points to see participation at a glance.</span>
                    </div>
                </aside>
            </section>
        </main>
    )
}
