import { getTenderCountries } from "@/db/queries/tenders";
import { getCurrentUser } from "@/lib/current-user";
import { resolveCountryView, type CountryView } from "@/lib/country-view";

/** A tender page's country view (D40): the URL's choice, else the acting user's home country, else all. */
export async function getCountryView(tenderId: string, raw: string | string[] | undefined): Promise<CountryView> {
  const [user, countries] = await Promise.all([getCurrentUser(), getTenderCountries(tenderId)]);
  return resolveCountryView(raw, user.homeCountry, countries);
}
