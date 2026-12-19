# Båtprofil fra Trip Computer til Loggbok

Trip Computer 0.4.0 · Profilversjon 1

Loggbok kan bruke profilen på egen Signal K-server som forslag til båt- og motordata. Trip Computer sender ingen data direkte til en skytjeneste.

## Les profilen

Bruk GET `/plugins/signalk-trip-computer/profile` på samme server for å hente hele profilen. Endepunktet returnerer JSON med gjeldende innstillinger. Ved HTTP 503 er Trip Computer stoppet. Ved 404 kan versjonen mangle støtte. Behold lagrede båtdata hvis profilen er utilgjengelig.

Alternativt kan Loggbok abonnere på de enkelte feltene under `navigation.tripComputer.profile` på egen båt. Ved parallelltest brukes `navigation.tripComputerTest.profile`. Stiene er utvidelser fra Trip Computer. Feltene følger samme oppdatering som turstatus, normalt hvert tiende sekund og ved lagring. Bruk siste ferske, komplette profil. Etter 30 sekunder uten oppdatering bør Loggbok beholde tidligere data. Hold testdata adskilt fra produksjon. HTTP-endepunktet viser aktiv konfigurasjon i begge moduser.

## Eksempel med to motorer

Eksempeldataene er fiktive.

```json
{
  "version": 1,
  "boatName": "Eksempel",
  "boatModel": "Nord West",
  "hull": "Planing",
  "logo": "Nord West",
  "engineCount": 2,
  "engine1": { "id": "port", "model": "Volvo Penta D6" },
  "engine2": { "id": "starboard", "model": "Volvo Penta D6" }
}
```

## Bruk i Loggbok

- Bruk Loggboks eksisterende båtkobling eller fartøyets Signal K-identitet som nøkkel. Navn, logo og motorvalg kan endres og er ikke unike.
- `boatName` og `boatModel` er valgfrie tekstfelt. Vis dem som ren tekst. `logo` er et visningsvalg. Ikke utled merke eller modell fra logoen.
- `hull` er Planing, Semi-displacement eller Displacement. De tilsvarer planende båt, halvplaner og deplasementsbåt.
- Les `engineCount` først. Ved én motor har begge feltene på `engine2` verdien null. Ignorer eventuelle eldre verdier på serveren. Antallet viser konfigurasjon også når en motor er avslått.
- `engine1.id` og `engine2.id` tilsvarer ID under `propulsion`. Bruk ID til å finne turdata under `navigation.tripComputer.engines.<id>`. En enkelt motor kan hete port. Modellen er ferdig utfylt også når brukeren velger samme type på begge motorer.
- Null betyr ukjent eller ubrukt. Ikke tøm manuelt registrerte båtdata. Ved konflikt bør eieren få velge før endring.
- Ta vare på en kopi av profilen ved turstart hvis eldre turer skal beholde opprinnelig motoroppsett. Profilen beskriver nåværende konfigurasjon.
- Ignorer ukjente profilversjoner. Turstyring via `active` fortsetter uavhengig av profil.

Testet mot lokal testserver med simulert Signal K-grensesnitt. Mottak i Loggbok og test om bord gjenstår.
