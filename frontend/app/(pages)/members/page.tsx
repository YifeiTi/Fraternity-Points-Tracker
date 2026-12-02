"use client";

import {useState} from "react";

export default function Members(){
    const [name, setName] = useState("");
    const [id, setId] = useState("");
    const [year, setYear] = useState("");
    const [message, setMessage] = useState("");
    const [messageType, setMessageType] = useState<"success" | "error" | "">("");

    async function submit(){
        if(id == "" || year == "" || name == ""){
            setMessage("One or more fields were left blank")
            setMessageType("error")
            return
        }
        const response = await fetch("http://127.0.0.1:8000/new_member", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                "id": id,
                "name": name,
                "year": year
                }
            )
        })
        if(response.ok){
            setMessage("User Created Successfully")
            setMessageType("success")
            setName("")
            setId("")
            setYear("")
        }
        else{
            const error = await response.json()
            if (typeof error.detail === "string" ){
                setMessage(error.detail)
                setMessageType("error")
            }
            else{
                console.log(error.detail)
                setMessage("Something went wrong creating the member")
                setMessageType("error")
            }
        }
    }

    return(
        <main className="content-grid">
            <section className="page-heading">
                <p className="eyebrow">Members</p>
                <h1>Add a member</h1>
                <p>Store the basic member profile that attendance and points will build on.</p>
            </section>
            <section className="panel">
                {message && <p className={`message ${messageType}`}>{message}</p>}
                <div className="form-grid">
                    <div className="field">
                        <label htmlFor="member-name">Full name</label>
                        <input id="member-name" value={name} onChange={(event) =>setName(event.target.value) } placeholder="First and last name" />
                    </div>
                    <div className="field">
                        <label htmlFor="member-id">Member ID</label>
                        <input id="member-id" value={id} onChange={(event) => setId(event.target.value)} placeholder="Unique member ID" />
                    </div>
                    <div className="field">
                        <label htmlFor="member-year">Class year</label>
                        <select id="member-year" value={year} onChange={(event)=> setYear(event.target.value)}>
                            <option value="">Select an option</option>
                            <option value="Freshman">Freshman</option>
                            <option value="Sophomore">Sophomore</option>
                            <option value="Junior">Junior</option>
                            <option value="Senior">Senior</option>
                            <option value="Old Man">Old Man</option>
                        </select>
                    </div>
                    <button className="button" onClick={() => submit()}>Add Member</button>
                </div>
            </section>
        </main>
    )
}
