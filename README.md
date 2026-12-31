# Danny TV

![Danny TV](assets/banner.png)

Player za TV liste, videoteku i dodatke na Google TV-u, iPhoneu i iPadu.

> **Razvijeno za privatnu upotrebu. Nije za prodaju ni preprodaju.**
>
> Aplikacija dolazi prazna. Ne sadrži i ne nudi TV kanale, liste, filmove, serije ni račune. Sadržaj dodaje korisnik i sam odgovara za to da ga ima pravo gledati. Autor ne podržava piratstvo i ne odgovara za zlouporabu aplikacije ni za sadržaj koji korisnik doda. Popis radio stanica dolazi iz javnog kataloga Radio Browser. Cijeli tekst: [LICENSE](LICENSE).
>
> *For private use only, not for resale. The app ships empty and contains no channels, playlists or media. Users are responsible for the content they add.*

## Do APK-a za Google TV

1. Na github.com napravi novi **javni** repozitorij imena `danny-tv` i u njega stavi sadržaj ove mape, zajedno s mapom `.github`.
2. Otvori karticu **Actions**. Build **Google TV (APK)** krene sam.
3. Gotov APK uvijek je na istom linku (upiši svoje korisničko ime):
   `https://github.com/KORISNIK/danny-tv/releases/latest/download/DannyTV.apk`
4. Taj link upiši na https://go.aftvnews.com i dobiješ brojčani kod za aplikaciju Downloader. Isti kod vrijedi i za sve buduće verzije.

U repozitoriju nema tvojih podataka za prijavu, oni ostaju samo na uređaju. Nikad ih ne upisuj u kod.
Nova verzija iz istog repozitorija instalira se preko stare i postavke ostaju.

## Unos s mobitela ili laptopa

Postavke, Unos s mobitela. Na istoj mreži skeniraj QR kod ili u preglednik upiši adresu i kod s TV-a. Tamo dodaješ liste, dodatke i linkove te spremaš ili vraćaš sigurnosnu kopiju (u njoj su i lozinke).

## Radio

Stanice dolaze iz otvorenog kataloga [Radio Browser](https://www.radio-browser.info), a zvuk ide izravno od stanice. Vlastite linkove dodaješ u Radio, Moje stanice ili s mobitela. OK pušta stanicu, još jednom otvara veliki prikaz, a držanje OK stavlja je u favorite. Radio svira i kad tipkom Home odeš u drugu aplikaciju, a „Ugasi sliku” zatamni ekran.

## Ažuriranje

Svaka promjena u repozitoriju složi novu verziju, a aplikacija je ponudi u Postavke, Ažuriranje. Instalira se preko stare i podaci ostaju.

## Samopokretanje i gašenje

Sve je u Postavke, Paljenje i gašenje. Na TCL-u još treba: Safety Guard, Permission shield, Auto launch permission, dopusti Danny TV.
Ako si dao dozvolu za gašenje TV-a, prije brisanja aplikacije ukloni je na istom mjestu.

## Snimanje

Radi samo na Google TV-u, za obične TS i nezaštićene HLS prijenose. Snimke su u Postavke, Snimke i brišu se zajedno s aplikacijom. TV mora ostati uključen dok snima.

## Zaboravljen PIN

PIN se ne može vratiti. Pomaže samo brisanje podataka aplikacije u postavkama TV-a, a time nestaju i liste.

## iPhone i iPad

U **Actions** ručno pokreni **iPhone i iPad**. Dobiješ nepotpisan `DannyTV.ipa` koji treba potpisati svojim Apple ID-om (besplatni vrijedi 7 dana, Developer račun godinu dana).

## Daljinski

| Gdje | Tipka | Što radi |
|---|---|---|
| Popis kanala | OK | pregled u kutu, još jednom za cijeli ekran |
| Popis kanala | drži OK | favorit, sakrij kanal, zaključaj, dodijeli EPG |
| Kanal preko cijelog ekrana | gore / dolje | manji / veći broj kanala (smjer se mijenja u Postavkama) |
| | lijevo | popis kanala |
| | desno | zadnje gledani kanal |
| | OK | info i izbornik: pauza, zvuk i slika, sleep timer |
| | drži Natrag | popis kanala, prijenos se gasi |
| | brojevi | skok na kanal |
| Gledanje unatrag | lijevo / desno | minutu natrag / naprijed (drži za 5) |
| Više kanala | strelice | biraš kanal koji se čuje, OK za izbornik |
| Film | lijevo / desno | 10 sekundi natrag / naprijed (drži za 60) |

## Razvoj

`npm install`, zatim `npm test` i `npm run web` (strelice glume daljinski). Vlastiti build: `npm run build:tv`.
