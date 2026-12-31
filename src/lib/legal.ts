/** Uvjeti korištenja. Kad se bitno promijene, povećaj broj pa ih aplikacija ponovno pokaže. */
export const TERMS = 1;

export const SHORT = [
  'Aplikacija je razvijena za privatnu upotrebu. Nije namijenjena prodaji ni preprodaji.',
  'Dolazi prazna. Ne sadrži i ne nudi TV kanale, liste, filmove, serije ni račune.',
  'Sadržaj dodaješ sam i sam odgovaraš za to da ga imaš pravo gledati.',
  'Autor ne podržava piratstvo i ne odgovara za zlouporabu aplikacije ni za sadržaj koji korisnik doda.',
];

export const FULL: { title: string; text: string }[] = [
  { title: 'Privatna upotreba', text: 'Danny TV je privatni projekt za osobnu, nekomercijalnu upotrebu. Zabranjeno ga je prodavati, preprodavati, iznajmljivati, naplaćivati pristup njemu ili ga ugrađivati na uređaje koji se prodaju. Tko ga ponudi uz naplatu, radi to bez dopuštenja autora.' },
  { title: 'Aplikacija dolazi prazna', text: 'Danny TV je samo player. Ne sadrži, ne nudi, ne prodaje i ne poslužuje TV kanale, liste, filmove, serije, pretplate ni podatke za prijavu. Kao prijedlog ponudi samo javne popise s opisima filmova i titlovima, a i njih dodaje korisnik. Iznimka je Radio: popis stanica dolazi iz javnog, otvorenog kataloga Radio Browser, a zvuk ide izravno od same stanice.' },
  { title: 'Odgovornost korisnika', text: 'Korisnik sam dodaje liste, dodatke, linkove i račune i sam odgovara za njih. Smije koristiti samo sadržaj za koji ima pravo, na primjer pretplatu kod ovlaštenog pružatelja, slobodno dostupne programe ili vlastite snimke. To vrijedi i za snimanje, pauzu i gledanje unatrag.' },
  { title: 'Bez piratskog sadržaja', text: 'Autor ne podržava i ne potiče gledanje sadržaja bez dopuštenja nositelja prava. Ne daje takve liste, dodatke ni linkove i ne pomaže u njihovom pronalaženju.' },
  { title: 'Ograničenje odgovornosti', text: 'Aplikacija se daje takva kakva jest, bez jamstva. U mjeri u kojoj zakon to dopušta, autor ne odgovara za zlouporabu aplikacije, za sadržaj koji korisnik doda ni za štetu nastalu njezinim korištenjem.' },
  { title: 'Tuđe usluge i nazivi', text: 'Aplikacija nije povezana s pružateljima TV usluga ni s uslugama AllDebrid, Stremio, YouTube i drugima koje korisnik može spojiti, niti ih one podupiru. Nazivi i znakovi pripadaju njihovim vlasnicima, a za svaku uslugu vrijede njezini uvjeti.' },
  { title: 'Podaci', text: 'Liste, lozinke, povijest i postavke spremaju se na ovom uređaju. Autor ih ne prikuplja i ne vidi.' },
];
