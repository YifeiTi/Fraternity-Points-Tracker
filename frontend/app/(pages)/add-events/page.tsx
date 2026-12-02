"use client";

import {useState} from 'react';


export default function Events(){
    const [name, setName] = useState("");
    const [date, setDate] = useState("");
    const [message, setMessage] = useState("");
    const [messageType, setMessageType] = useState<"success" | "error" | "">("");

    async function createEvent(){
        if(name == "" || date == ""){
            setMessage("One or more fields are missing")
            setMessageType("error")
            return
        }
        const response = await fetch("http://127.0.0.1:8000/new_event",{
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                "name": name,
                "date": date
            })
        })
        if(response.ok){
            setMessage("Event Created Successfully!")
            setMessageType("success")
            setName("")
            setDate("")
        }
        else{
            const error = await response.json()
            setMessage(typeof error.detail === "string" ? error.detail : "Error creating event")
            setMessageType("error")
        }
    }
    
    return(
        <main className="content-grid">
            <section className="page-heading">
                <p className="eyebrow">Events</p>
                <h1>Add an event</h1>
                <p>Create the event record that attendance check-ins will point to.</p>
            </section>
            <section className="panel">
                {message && <p className={`message ${messageType}`}>{message}</p>}
                <div className="form-grid">
                    <div className="field">
                        <label htmlFor="event-name">Event name</label>
                        <input id="event-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Chapter meeting, philanthropy night, etc." />
                    </div>
                    <div className="field">
                        <label htmlFor="event-date">Event date</label>
                        <input id="event-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                    </div>
                    <button className="button" onClick={() => createEvent()}>Submit Event</button>
                </div>
            </section>
        </main>
    )
    
}
