import MemberDetails from "./MemberDetails";
import Link from "next/link";


type memberPageProps = {
    params: Promise<{
        member_id: string;
    }>;
};

export default async function viewMember({params}: memberPageProps){
    const {member_id} = await params;

    return(
        <main className="content-grid">
            <Link className="secondary-button" href="/memberlist">Back to members</Link>
            <MemberDetails memberId={member_id}/>
        </main>
    );
}
