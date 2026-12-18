# Signal K Trip Computer 0.1.0

Testversjon for én motor. Kjører lokalt på Signal K Server uten Node-RED, Auto-state, Triplogger eller nettforbindelse. Viser verdier gjennom Signal K Data Browser og KIP. Ingen egen webapp i denne versjonen.

## Installasjon og prøvekjøring

1. Kopier signalk-trip-computer-0.1.0.tgz til maskinen som kjører Signal K. I serverens konfigurasjonsmappe (vanligvis ~/.signalk), kjør `npm install /full/sti/signalk-trip-computer-0.1.0.tgz` som serverens bruker. Start Signal K Server på nytt.
2. Aktiver Signal K Trip Computer i plugininnstillingene. Behold **Parallelltest** på. Kontroller motornavnet (standard port) og åpne `navigation.tripComputerTest` i Data Browser.
3. Sammenlign med dagens oppsett på en prøvetur. Test sakte avgang, stopp, gjenopptak, internettbortfall og omstart. Sammenlign distanse med GPS-sporet. Test på land før bruk om bord.
4. Mellom turer kan du deaktivere gammel Node-RED-flyt og deretter slå av Parallelltest. Da brukes `navigation.tripComputer`. Test og drift har separate lagringsfiler. Ikke bytt modus midt i en tur.

## Innganger og standardgrenser

Bruk hyppige oppdateringer av navigation.position og navigation.speedOverGround (m/s), samt propulsion.port.revolutions (omdr./s), .fuel.rate (m³/s) og .load (0–1). Velg riktig kilde i Signal K. Målinger regnes som gamle etter 10 s. Manglende turtall gir ingen motortid. Bruk 0 RPM ved stopp dersom motoren leverer dette.

- Start ved minst 1,5 kn i 30 s eller 100 m forflytning med motor på minst 300 RPM. Inntil tre minutter med oppvarming tas med. Sammenhengende sakte utkjøring kan gå lenger tilbake.
- Ved høyst 0,5 kn innenfor 50 m er turen fortsatt aktiv. Den avsluttes etter 15 min med bekreftet motorstopp eller etter 30 min ved ukjent eller aktiv motor. Ventetiden inngår i turen. Uten fersk fart og posisjon avsluttes den ikke automatisk.
- GPS-avstand beregnes i meter mellom punkter minst 5 m fra hverandre. Lav fart filtreres når fart er kjent. Ved posisjonstap over 10 s brukes tilgjengelig fart fra siste posisjon. Uten begge signaler kan distanse mangle. GPS-støy og korte svinger kan påvirke resultatet.
- Aktiv og sist avsluttet tur lagres i pluginens datamappe ved tilstandsendring og omtrent hvert 10. sekund. Etter omstart inngår nedetid i turtid, men det estimeres ingen diesel eller motortid for nedetiden. Stopptelleren starter på nytt. Forhistorikk før bekreftet start ligger kun i minnet.

## Loggbok

Abonner på **navigation.tripComputer.active** på egen båt. Boolsk true åpner eller viderefører én tur. False lukker en åpen tur. Gjentatte verdier er livstegn. Ved oppstart uten kjent status utelates feltet. En lagret aktiv tur gjenopptas direkte. Oppdateringer sendes ved endring og omtrent hvert tiende sekund. Bruk 30 s som grense for fersk status. Ved bortfall anbefales Loggboks fartslogikk med samme tur-ID.

StartTime (feltet `startTime`, Unix-ms) kan ligge før første true. For samsvarende start må mottakeren beholde tidligere spor og bruke dette tidspunktet. `endTime` er Unix-ms eller null. Loggbok må selv implementere lesingen og står alene for opplasting og historikk. Ingen nøkkel eller direkte opplasting fra kjørecomputeren.

## Data og styring

- state er idle, ready, active, paused, held eller finished. Også paused og held har active=true.
- tripTime og runningTime i sekunder. distance og fallbackDistance i meter. currentSpeed, averageSpeed og maximumSpeed i m/s. Snittet inkluderer stopp.
- fuelUsed i m³, fuelCoverage er andelen av turtiden med gyldig forbruksdata. Ved hull blir forbruk og snitt per distanse ufullstendige. currentFuelRate og averageFuelRate i m³/s. Snittet gjelder tiden med målinger.
- currentFuelPerDistance og averageFuelPerDistance i m³/m. Gang med 1 852 000 for liter/nm. currentRevolutions og averageRevolutions i omdr./s. averageLoad er en andel. Snitt for turtall og belastning er tidsvektet under motorgang.
- GET /plugins/signalk-trip-computer/status gir gjeldende verdier. POST /plugins/signalk-trip-computer/control/start med JSON-kropp {} starter manuelt. Erstatt start med stop, hold eller resume. Hold hindrer automatisk avslutning. Etter manuell stopp må farten ned før ny automatisk start. Bruk på en tilgangsbeskyttet server.

## Utvikling

Kjør `node --test` med Node 18 eller nyere. Ingen eksterne pakker. Før offentlig utgivelse må lisens avklares, reell Signal K og Loggbok testes, pakkenavnet sjekkes på nytt og private fjernes fra package.json. Kontroller pakkeinnholdet med `npm pack --dry-run`. Ingen automatisk publisering.
