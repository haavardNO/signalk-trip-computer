# Loggbok som hovedkilde for båt og motor

Forslag til Torgrim og Håvard. Dette erstatter retningen i det tidligere profilforslaget. Endepunktet nedenfor er foreslått og finnes ikke i [signalk-loggbok 0.5.1](https://www.npmjs.com/package/signalk-loggbok/v/0.5.1).

## Hva finnes i dag?

I [utgitt kildekode](https://unpkg.com/signalk-loggbok@0.5.1/index.js) leser pluginen ved oppstart feltet `baat` fra `v1/ping` og viser dette som `boat` i `GET /plugins/signalk-loggbok/status`. Lokal status inneholder ikke motorprofil eller skrogtype. Pluginen leser instrumenter fra `propulsion` og sender dem til Loggbok. Målingene fastslår ikke hvilke motorer som er installert. Nettappens database og øvrige API-svar er ikke verifisert. Gjenbruk eksisterende felt der de finnes.

## Minste endring hos Loggbok

1. La serveren returnere en profil for båten som enhetskoden tilhører. Kan følge med i det eksisterende svaret på `v1/ping`. Behold `baat` for eldre klienter. Oppdater også etter oppstart, for eksempel ved ny profilrevisjon i svaret på `v1/status`, og etter gjenopprettet nett.
2. La Signal K-pluginen lagre siste gyldige profil lokalt og tilby den skrivebeskyttet på `GET /plugins/signalk-loggbok/profile`. Alternativt kan samme objekt ligge i `profile` i eksisterende lokal status. Trip Computer skal ikke trenge enhetskoden. Returner kun avtalte profilfelt.
3. Angi hvilken båt profilen gjelder, revisjon og sist vellykkede synkronisering. Behold profilen ved nettutfall og omstart. Ved ny båtkobling eller endret enhetskode må forrige profil frakobles før bruk. Skill ukjent profil fra kjent båt med manglende enkeltfelt.

### Eksempel på lokal respons

Fiktive verdier. Feltnavnene kan tilpasses eksisterende Loggbok-API.

```json
{
  "version": 1,
  "boatId": "example-42",
  "revision": "17",
  "syncedAt": "2026-12-19T10:00:00Z",
  "boatName": "Eksempel",
  "make": "Nord West",
  "model": null,
  "hull": "Planing",
  "engines": [
    {"id": "e1", "position": "port", "make": "Volvo Penta", "model": "D6", "maxRPM": null, "maxLPH": null},
    {"id": "e2", "position": "starboard", "make": "Volvo Penta", "model": "D6", "maxRPM": null, "maxLPH": null}
  ]
}
```

- Bruk en stabil båt-ID. Merke styrer standardlogo, mens modell og navn er visningsdata. Ukjent merke gir standardikon.
- Skrogtype styrer statistikk. Avtal verdiene `Planing`, `Semi-displacement` og `Displacement`. Ukjent type kan være null. Ikke gjett typen fra fart eller merke.
- Ta bare med fremdriftsmotorer. Antall følger av listen. Bruk stabil motor-ID og `single`, `port` eller `starboard`. En motor kan hete `port` lokalt selv om posisjonen er `single`. Ikke bruk rekkefølge som identitet.
- Maks turtall i o/min og forbruk i L/t er valgfrie per motor. Behold lokale skalaer ved ukjent verdi. Unngå å utlede maksverdier fra en generell motorserie.
- Torgrim bes bekrefte hvilke av disse feltene som allerede finnes, eventuelt med anonymiserte svar for en og to motorer. Et eksisterende tilsvarende grensesnitt er tilstrekkelig.

## Endringer hos Trip Computer

- Les profilen fra Loggbok lokalt. Vis kilde og siste synkronisering. Behold manuell konfigurasjon for båter uten Loggbok. Stans skriving av delte båtopplysninger i Loggbok-modus. Ikke tolk kopierte `navigation.tripComputer.profile.*`-målinger i Loggbok som endringer i originalprofilen.
- Behold koblingen fra motor-ID til faktisk `propulsion.<id>` lokalt. Bekreft koblingen ved endret motoroppsett. Gjeldende plugin oppretter abonnement og velger lagringsfil ut fra motorkonfigurasjonen ved oppstart. Ved endring må dette håndteres mellom turer. Behold turens profil til turen er avsluttet.
- Tillat modellnavn utenfor dagens faste liste og vis dem som ren tekst. Gamle lokale modellvalg skal ikke overstyre Loggbok uten et bevisst valg.
- Behold brukerens instrumentvalg, skjermoppsett, sensorstier, fartsgrenser og turdeteksjon lokalt. Behold eksisterende turstyring fra Trip Computer til Loggbok.

## Akseptansetest

Prøv én motor med lokal ID port, to motorer med ulike modeller, ukjent modell og manglende skrogtype. Test nettutfall med omstart, endret profil under tur, bytte av båt og drift uten Loggbok. Kontroller at tap av RPM-signal ikke endrer antall installerte motorer.

## Tillegg for servere med innlogging

Trip Computer 0.5.0-beta.1 er klargjort for et valgfritt direkte kall når begge pluginene kjører i samme Signal K-prosess. Loggbok kan tilby funksjonen `plugin.getBoatProfile()` på pluginobjektet. Returner den samme versjonerte profilen som i JSON-eksempelet, direkte eller via et Promise, fra lokal kopi. Returner null hvis ingen profil er tilgjengelig. Funksjonen må kun eksponere profilfeltene og skal være tilgjengelig bare når Loggbok er aktiv.

Trip Computer bruker funksjonen hvis den finnes via serverens pluginsMap. Ellers prøver den lokal GET /plugins/signalk-loggbok/profile og ved HTTP 404 feltet profile fra GET /plugins/signalk-loggbok/status. Dersom lokal HTTP krever autentisering vil Trip Computer vise tilgangsfeil. Behold tilgangskontrollen. Det direkte kallet er et forslag som må valideres med begge pluginene på samme server.
