import { redirect } from "next/navigation";

// The dashboard arrives in slice 11; until then the tender list is the start page.
export default function Home() {
  redirect("/tenders");
}
