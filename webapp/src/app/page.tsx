import { redirect } from "next/navigation";

// De watchlist is de standaardweergave; het applicatieboard staat tijdelijk op /board (verborgen).
export default function Home() {
  redirect("/watchlist");
}
