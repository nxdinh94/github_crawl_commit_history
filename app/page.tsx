import { redirect } from "next/navigation";

// The repository list is the home page.
export default function Home() {
  redirect("/repositories");
}
