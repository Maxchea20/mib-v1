import { redirect } from "next/navigation";

// This page moved: the hook poster and the director sheet are now one Video studio.
export default function Moved() {
  redirect("/marketing/studio");
}
