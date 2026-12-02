export async function listMembers(){
    const response = await fetch(`http://localhost:8000/members`,{
        method: "GET",
        headers: {"Content-Type":"application/json"}
    })
    if (response.ok)
        return response.json();
    else{
        return {error : "Couldn't fetch from backend"}
    }
}