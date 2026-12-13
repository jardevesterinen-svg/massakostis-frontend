# Märkätilojen kosteuskartoitus – Rakmentor (v8)

Sama pino ja ulkoasu kuin kylpyhuone- ja parvekekaidetarkastuksessa: Cloudflare Pages (frontend) + FastAPI Railwayssa (backend) + Cloudflare R2.

## Ympäristöt
- `main` → https://massakostis-frontend.pages.dev → tuotantobackend + tuotantobucket
- `dev`  → https://dev.massakostis-frontend.pages.dev (Pages-esikatselu) → dev-backend + dev-bucket
  (kaikki muut kuin tuotanto-osoite käyttävät dev-ympäristöä, ks. `app.js`:n alku)

## Data (yhteensopiva v7:n kanssa)
R2: `kohteet/{kohde}/metadata.json`, `kohteet/{kohde}/huoneistot/{slug}/data.json`, `kuva1.jpg`, `kuva2.jpg`, `kansikuva.jpg`.
Huoneiston avaimet: `kuntoluokka__{osio}`, `{osio}_huomio`, `{osio}_havainnot_textarea`, `{osio}_toimenpiteet_textarea`,
`materiaalit_*`, `pintarakenteiden_ika`, `kayttoika_jaljella`, `kokonaiskunto`, `ei_tarkastettu(_syy)`, `muukommentti`.

Piirtotyökalu (`piirto.js`): `kuvaN.jpg` = raportin kuva merkintöineen, `kuvaN_orig.jpg` = alkuperäinen, data-avain `kuvaN_merkinnat` = muokattavat merkinnät.

Valmiit lauseet: `lauseet.json`. Tarkastuskohteet ja materiaalivaihtoehdot: `app.js`:n `OSIOT` / `MATERIAALIT`.
