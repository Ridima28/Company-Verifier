"""Company-registry providers. Add a country by implementing RegistryProvider and registering it in providers_for()."""
import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from typing import Protocol

import httpx

COUNTRY_CODES = {
    "india": "in", "in": "in", "united kingdom": "gb", "uk": "gb", "gb": "gb", "england": "gb",
    "united states": "us", "usa": "us", "us": "us", "australia": "au", "au": "au", "canada": "ca", "ca": "ca",
    "singapore": "sg", "sg": "sg", "germany": "de", "de": "de", "ireland": "ie", "ie": "ie",
}
TLD_COUNTRY = {"in": "in", "uk": "gb", "au": "au", "ca": "ca", "sg": "sg", "de": "de", "ie": "ie"}
_NOISE = re.compile(r"\b(pvt|private|ltd|limited|llc|inc|incorporated|corp|corporation|plc|gmbh|co|company|llp|pte|technologies|technology)\b\.?", re.I)


def norm_name(s: str) -> str:
    return re.sub(r"\s+", " ", _NOISE.sub("", re.sub(r"[^\w\s]", " ", s.lower()))).strip()


def name_score(a: str, b: str) -> float:
    return SequenceMatcher(None, norm_name(a), norm_name(b)).ratio()


@dataclass
class RegistryRecord:
    provider: str
    jurisdiction: str
    name: str
    number: str
    status: str | None = None
    incorporated: str | None = None
    address: str | None = None
    company_type: str | None = None
    nature_of_business: list[str] = field(default_factory=list)
    officers: list[str] = field(default_factory=list)
    url: str = ""
    match_score: float = 0.0


class NotConfigured(Exception):
    pass


class RegistryProvider(Protocol):
    name: str
    coverage: str

    async def lookup(self, company: str) -> list[RegistryRecord]: ...


class CompaniesHouse:
    name, coverage = "Companies House (UK)", "gb"
    api = "https://api.company-information.service.gov.uk"

    def __init__(self, key: str, http: httpx.AsyncClient):
        self.key, self.http = key, http

    async def lookup(self, company: str) -> list[RegistryRecord]:
        auth = (self.key, "")
        r = await self.http.get(f"{self.api}/search/companies", params={"q": company, "items_per_page": 5}, auth=auth)
        r.raise_for_status()
        out: list[RegistryRecord] = []
        for it in r.json().get("items", [])[:3]:
            n = it["company_number"]
            d = (await self.http.get(f"{self.api}/company/{n}", auth=auth)).json()
            off = await self.http.get(f"{self.api}/company/{n}/officers", params={"items_per_page": 10}, auth=auth)
            officers = [f"{o.get('name')} ({o.get('officer_role')})" for o in off.json().get("items", []) if not o.get("resigned_on")] if off.status_code == 200 else []
            addr = d.get("registered_office_address", {})
            out.append(RegistryRecord(
                provider=self.name, jurisdiction="gb", name=d.get("company_name", it["title"]), number=n,
                status=d.get("company_status"), incorporated=d.get("date_of_creation"),
                address=", ".join(str(v) for v in addr.values() if v), company_type=d.get("type"),
                nature_of_business=d.get("sic_codes", []), officers=officers[:8],
                url=f"https://find-and-update.company-information.service.gov.uk/company/{n}",
                match_score=name_score(company, d.get("company_name", it["title"])),
            ))
        return out


class OpenCorporates:
    name, coverage = "OpenCorporates", "*"

    def __init__(self, token: str, http: httpx.AsyncClient, jurisdiction: str | None = None):
        self.token, self.http, self.j = token, http, jurisdiction

    async def lookup(self, company: str) -> list[RegistryRecord]:
        params = {"q": company, "api_token": self.token, "per_page": 5}
        if self.j:
            params["jurisdiction_code"] = self.j
        r = await self.http.get("https://api.opencorporates.com/v0.4/companies/search", params=params)
        r.raise_for_status()
        out = []
        for c in r.json()["results"]["companies"][:5]:
            c = c["company"]
            out.append(RegistryRecord(
                provider=self.name, jurisdiction=c.get("jurisdiction_code", ""), name=c["name"], number=c["company_number"],
                status=c.get("current_status"), incorporated=c.get("incorporation_date"),
                address=c.get("registered_address_in_full"), company_type=c.get("company_type"),
                url=c.get("opencorporates_url", ""), match_score=name_score(company, c["name"]),
            ))
        return out


class SecEdgar:
    """Public US companies only (SEC ticker list). Private US companies need state registries."""
    name, coverage = "SEC EDGAR", "us"

    def __init__(self, user_agent: str, http: httpx.AsyncClient):
        self.ua, self.http = user_agent, http

    async def lookup(self, company: str) -> list[RegistryRecord]:
        r = await self.http.get("https://www.sec.gov/files/company_tickers.json", headers={"User-Agent": self.ua})
        r.raise_for_status()
        scored = sorted(((name_score(company, v["title"]), v) for v in r.json().values()), key=lambda t: -t[0])[:3]
        return [
            RegistryRecord(provider=self.name, jurisdiction="us", name=v["title"], number=str(v["cik_str"]).zfill(10),
                           status="SEC registrant (listed)", company_type=f"ticker {v['ticker']}",
                           url=f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={v['cik_str']}", match_score=s)
            for s, v in scored if s > 0.6
        ]


class Gleif:
    """GLEIF LEI database: free, keyless, official (https://www.gleif.org/en/lei-data/gleif-api).
    Only covers legal entities that obtained an LEI (mostly larger firms, financial and listed companies)."""
    name, coverage = "GLEIF (LEI registry)", "*"

    def __init__(self, http: httpx.AsyncClient):
        self.http = http

    async def lookup(self, company: str) -> list[RegistryRecord]:
        r = await self.http.get("https://api.gleif.org/api/v1/lei-records", params={"filter[fulltext]": company, "page[size]": 5},
                                headers={"Accept": "application/vnd.api+json"})
        r.raise_for_status()
        out = []
        for d in r.json().get("data", []):
            a, e = d["attributes"], d["attributes"]["entity"]
            addr = e.get("legalAddress", {})
            out.append(RegistryRecord(
                provider=self.name, jurisdiction=(e.get("jurisdiction") or addr.get("country") or "").lower(),
                name=e["legalName"]["name"], number=a["lei"], status=e.get("status"),
                incorporated=e.get("creationDate") or a.get("registration", {}).get("initialRegistrationDate"),
                address=", ".join(x for x in [*(addr.get("addressLines") or []), addr.get("city"), addr.get("country")] if x),
                company_type=e.get("legalForm", {}).get("other") or e.get("category"),
                url=f"https://search.gleif.org/#/record/{a['lei']}", match_score=name_score(company, e["legalName"]["name"])))
        return out


class IndiaMCA:
    """MCA21 has no public API (captcha-gated). Implement `lookup` with a licensed data provider
    (e.g. Surepass, Signzy, Tofler) and return RegistryRecord objects. Left unconfigured on purpose."""
    name, coverage = "India MCA (Ministry of Corporate Affairs)", "in"

    async def lookup(self, company: str) -> list[RegistryRecord]:
        raise NotConfigured("MCA21 has no public API. Plug in a licensed provider in providers/registry.py:IndiaMCA.")


def providers_for(country: str | None, tld: str | None, settings, http) -> tuple[list[RegistryProvider], list[str]]:
    """Returns (usable providers, human-readable notes about unavailable ones)."""
    cc = COUNTRY_CODES.get((country or "").strip().lower()) or TLD_COUNTRY.get((tld or "").lower())
    provs: list[RegistryProvider] = []
    notes: list[str] = []
    if cc == "gb":
        if settings.companies_house_api_key:
            provs.append(CompaniesHouse(settings.companies_house_api_key, http))
        else:
            notes.append("Companies House: COMPANIES_HOUSE_API_KEY not set")
    if cc == "us":
        provs.append(SecEdgar(settings.sec_user_agent, http))
        notes.append("US state Secretary-of-State registries are not integrated (SEC covers public companies only)")
    if cc == "in":
        notes.append(IndiaMCA.name + ": no public API; provider stub not configured")
    if cc in ("au", "ca", "sg", "de", "ie"):
        notes.append(f"Official registry for '{cc}' (ASIC/Corporations Canada/ACRA/Handelsregister/CRO) not integrated yet; add a RegistryProvider")
    provs.append(Gleif(http))  # free, keyless; limited to entities with an LEI
    if settings.opencorporates_api_token:
        provs.append(OpenCorporates(settings.opencorporates_api_token, http, cc))
    else:
        notes.append("OpenCorporates: optional, token not set")
    if cc is None:
        notes.append("Company jurisdiction unknown - could not pick a national registry")
    return provs, notes
