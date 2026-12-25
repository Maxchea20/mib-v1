import { redirect } from "next/navigation";

// The old placeholder welcome page drew the desktop sidebar at every screen size and its menu button did nothing on a phone.
// The real Home lives at /dashboard, inside the app shell with the phone menu and bottom bar.
export default function Home() {
  redirect("/dashboard");
}
