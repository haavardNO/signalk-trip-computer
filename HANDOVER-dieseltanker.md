# Dieseltanker i Loggbok

Hei Torgrim! Trip Computer 0.6.7 kan lese et valgfritt felt `fuelTanks` i dagens båtprofil (version 1). Kan du legge inn antall dieseltanker, visningsnavn og valgfri kapasitet i liter under Båten, og ta med feltet gjennom API, profilvask, lokal lagring og `getBoatProfile()`? Øk `revision` ved endring.

Eksempel for én tank (illustrasjonsverdi):

```json
"fuelTanks": [
  {"id":"t1","position":"single","name":"Diesel","capacityLitres":400}
]
```

Ved to tanker brukes én `port` og én `starboard`, med stabile, unike ID-er som `t1` og `t2`. Navn er valgfritt (maks 24 tegn). Bruk positivt tall i liter eller `null` for ukjent kapasitet. Utelat feltet eller send tom liste når oppsettet er ukjent.

Trip Computer kobler sensorene lokalt etter plassering, uavhengig av rekkefølge. Signal K-stier og målt nivå trenger ikke ligge i Loggbok.
