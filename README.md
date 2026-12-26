# Danny TV

TV liste, videoteka i dodaci za Google TV, iPhone i iPad. Aplikacija dolazi prazna: liste, dodatke i račune dodaješ sam.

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
| Kanal preko cijelog ekrana | gore / dolje | sljedeći / prethodni kanal |
| | lijevo | popis kanala |
| | desno | zvuk, slika, player |
| | OK | info i izbornik, tu je i sleep timer |
| | brojevi | skok na kanal |
| Gledanje unatrag | lijevo / desno | minutu natrag / naprijed (drži za 5) |
| Više kanala | strelice | biraš kanal koji se čuje, OK za izbornik |
| Film | lijevo / desno | 10 sekundi natrag / naprijed (drži za 60) |

## Razvoj

`npm install`, zatim `npm test` i `npm run web` (strelice glume daljinski). Vlastiti build: `npm run build:tv`.
