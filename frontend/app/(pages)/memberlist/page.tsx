'use client'

import {useState, useEffect} from 'react';
import Link from "next/link";

type Member = {
    id: string,
    name: string,
    year: string,
    points: number
};

export default function GetMembers(){
    const [members, setMembers] = useState<Member[]>([]);
    const [error, setError] = useState("");

    useEffect(()=>{
        let isMounted = true;

        async function loadMembers(){
            try {
                const response = await fetch(`http://127.0.0.1:8000/members`,{
                    method: "GET",
                    headers: {"Content-Type": "application/JSON"}
                })

                if (!isMounted) return;

                if (!response.ok) {
                    setError("Could not load members from the backend.")
                    return
                }

                const data = await response.json();
                setMembers(data)
            } catch {
                if (isMounted) {
                    setError("Could not reach the backend. Make sure FastAPI is running.")
                }
            }
        }

        void loadMembers();

        return () => {
            isMounted = false;
        }
    },[])
    return(
        <main className="content-grid">
            <section className="page-heading">
                <p className="eyebrow">Directory</p>
                <h1>Member list</h1>
                <p>Review members and open an individual profile to inspect points.</p>
            </section>
            <section className="panel">
                {error && <p className="message error">{error}</p>}
                <div className="member-list">
                    {members.length === 0 && !error && <p className="muted">No members loaded yet.</p>}
                    {members.map((member) =>(
                        <div className="member-row" key={member.id}>
                            <div>
                                <strong>{member.name}</strong>
                                <div className="member-meta">{member.id} · {member.year}</div>
                            </div>
                            <div className="nav-links">
                                <span className="pill">{member.points} points</span>
                                <Link className="secondary-button" href={`/members/${member.id}`}>View</Link>
                            </div>
                        </div>
                    ))}
                </div>
            </section>
        </main>
    )
}
