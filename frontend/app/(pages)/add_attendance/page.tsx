'use client'

import {useState, useEffect} from 'react';
import { listMembers } from '@/lib/api';

type Member={
    id: string,
    name: string,
    year: string,
    points: number 
}

export default function TakeAttendance(){
    const [members, setMembers] = useState<Member[]>([]);
    const [memberId, setMemberId] = useState("");
    const [eventId, setEventId] = useState("");
    const [message, setMessage] = useState("");
    const [messageType, setMessageType] = useState<"success" | "error" | "">("");

    useEffect(() => {
        let isMounted = true;

        async function loadMembers(){
            const data = await listMembers();
            if (!isMounted) return;

            if (Array.isArray(data)) {
                setMembers(data);
            } else {
                setMessage("Could not load members from the backend.");
                setMessageType("error");
            }
        }

        void loadMembers();

        return () => {
            isMounted = false;
        }
    }, []);

    async function submitAttendance(){
        if(memberId == "" || eventId == ""){
            setMessage("Choose a member and enter an event ID.");
            setMessageType("error");
            return;
        }

        const response = await fetch(`http://127.0.0.1:8000/attendance/${memberId}/${eventId}`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
        });

        if(response.ok){
            setMessage("Attendance tracked successfully.");
            setMessageType("success");
        }
        else{
            const error = await response.json();
            setMessage(typeof error.detail === "string" ? error.detail : "Could not track attendance.");
            setMessageType("error");
        }
    }

    return(
        <main className="content-grid">
            <section className="page-heading">
                <p className="eyebrow">Attendance</p>
                <h1>Record a check-in</h1>
                <p>Select an existing member and enter the event ID from the backend event record.</p>
            </section>
            <section className="panel">
                {message && <p className={`message ${messageType}`}>{message}</p>}
                <div className="form-grid">
                    <div className="field">
                        <label htmlFor="attendance-member">Member</label>
                        <select id="attendance-member" value={memberId} onChange={(event) => setMemberId(event.target.value)}>
                            <option value="">Select a member</option>
                            {members.map((member) => (
                                <option key={member.id} value={member.id}>
                                    {member.name} ({member.id})
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="field">
                        <label htmlFor="attendance-event">Event ID</label>
                        <input id="attendance-event" value={eventId} onChange={(event) => setEventId(event.target.value)} placeholder="Existing event ID" />
                    </div>
                    <button className="button" onClick={() => submitAttendance()}>Track Attendance</button>
                </div>
            </section>
        </main>
    )
}
