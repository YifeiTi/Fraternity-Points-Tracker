"use client";

import {useState, useEffect} from 'react';

type Props= {
    memberId: string
}
export default function MemberDetails({memberId}: Props){

    const [name, setName] = useState("");
    const [points, setPoints] = useState(0);
    const [year, setYear] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        let isMounted = true;

        async function loadMember(){
            try {
                const response = await fetch(`http://127.0.0.1:8000/member/${memberId}`, {
                    method: "GET",
                    headers: {"Content-Type": "application/json"},
                })

                if (!isMounted) return;

                if (!response.ok) {
                    setError("Could not load this member.");
                    return;
                }
            
                const data = await response.json()

                setName(data.name)
                setPoints(data.points)
                setYear(data.year)
            } catch {
                if (isMounted) {
                    setError("Could not reach the backend. Make sure FastAPI is running.")
                }
            }
        }

        void loadMember()

        return () => {
            isMounted = false;
        }
    }, [memberId])
    return(
        <section className="panel detail-card">
            {error && <p className="message error">{error}</p>}
            <div>
                <p className="eyebrow">Member profile</p>
                <h1>{name || "Loading member..."}</h1>
                <p className="muted">{memberId}</p>
            </div>
            <div className="detail-stats">
                <div className="stat-card">
                    <span className="stat-number">{points}</span>
                    <span className="muted">Attendance points</span>
                </div>
                <div className="stat-card">
                    <span className="stat-number">{year || "-"}</span>
                    <span className="muted">Class year</span>
                </div>
            </div>
        </section>
    )
}
