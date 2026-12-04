(() => {
  function point(prompt, say, activity, close, splits = [], seconds = [45, 120, 75]) {
    const labels = ['Innledning', 'Oppgave', 'Avslutning'];
    return {
      splits,
      facilitator: {
        prompt,
        say: say + " Bruk gjerne et kundecase fra en partnerpresentasjon teamet nettopp har hørt, når det passer oppgaven.",
        activity,
        close,
        timingNote: 'Fordel tiden mellom innledning, aktivitet og avslutning. Vis bare den aktuelle oppgaven. Klargjør par eller grupper før du starter.',
        minutes: seconds.reduce((total, duration) => total + duration, 0) / 60,
        stages: seconds.map((duration, index) => ({ seconds: duration, label: labels[index] })),
      },
    };
  }

  window.bniLessons = {
    'bli-refererbar': {
      points: {
        tillit: point(
          'Hva skjer når en partner setter av tid og du ikke kommer?',
          'Vis avtalen om 1-til-1 torsdag. Partneren satte av tid, men den andre møtte ikke og sa ikke fra. Spør hva det kan gjøre med neste avtale.',
          'Gi parene tre situasjoner: Du må flytte et 1-til-1-møte, du har lovet å sende noe som ikke er klart, eller du må si fra at saken passer bedre hos en annen. Hvert par velger én og sier høyt hva de ville skrevet eller sagt. Lytteren sjekker: Vet jeg hva som skjer videre, og når? Bytt roller.',
          'Be alle velge én avtale de skal holde eller én oppfølging de skal gjøre før neste møte. Spør neste uke hva de gjorde.',
          ['Fra søndagsmiddagen til ukesmøtet', 'Når partneren velger å la det ligge', 'Prøv det i et 1-til-1-møte', 'Møt opp og bli kjent', 'Gjør det du har sagt', 'Vis hvordan du tar vare på folk'],
        ),
        del1: point(
          'Hva sa kunden før hen ba om hjelp?',
          'Les to beskrivelser av samme sak: «Butikken trenger skilting» og «Folk går fortsatt til den gamle inngangen». Spør hvilken setning de faktisk kunne hørt fra en butikksjef.',
          'La hver partner velge ett ekte kundecase og fortelle sidemannen hva kunden sa. Lytteren gjentar setningen uten hjelp og sier hvor de kunne hørt noe lignende. Hvis setningen blir vanskelig å gjenta, prøver partneren igjen med færre ord. Bytt etter ett minutt.',
          'Be ett par lese setningen før og etter øvingen. Be alle ta med én gjenkjennelig formulering inn i ukens partnerpresentasjon.',
          ['Fem spor: beskriv problemet slik kunden sier det'],
        ),
        del2: point(
          'Hvilket behov skal teamet kjenne igjen?',
          'Les: «Folk går fortsatt til den gamle inngangen.» Spør hva teamet kan slutte seg til, og hva de ville spurt om for å forstå behovet.',
          'La partnerne velge ett kundecase hver og si behovet høyt til en sidemann. Den som lytter, gjentar behovet i én setning. Bytt etter ett minutt. Ta gjerne utgangspunkt i et ekspertområde teamet har bedt om å forstå bedre.',
          'Be alle skrive den setningen lytteren husket og prøve den i neste ukens partnerpresentasjon.',
        ),
        del3: point(
          'Hvilket spørsmål får deg til å huske en samtale?',
          'Les «Kjenner dere noen som trenger skilt?» og «Har du gått feil eller lett etter inngangen på vei til en kunde de siste dagene?» etter hverandre. Gi teamet ti sekunder til å tenke etter hvert spørsmål.',
          'Be parene velge hvilket spørsmål som gjorde det enklest å huske en samtale. La dem forklare hvilken detalj som hjalp. Deretter lager de ett tilsvarende spørsmål fra sitt eget kundecase.',
          'Be én partner lese spørsmålet sitt. La alle velge hvilken formulering de vil bruke i neste møte.',
        ),
        del4: point(
          'Hvilket problem hørte du, og hva ble du bedt om å gjøre?',
          'Les opp en bred tjenesteliste fra eksemplene, deretter versjonen med ett problem. Inviter teamet til å lytte etter hva de faktisk husker.',
          'La hver partner si til sidemannen hvilket behov de husker og hva de ble bedt om å gjøre. Be parene foreslå én endring i listen som ville gjort den til et kundecase teamet kan bruke.',
          'Ta imot ett forslag. Be teamet se over ukens partnerpresentasjon og fjerne én opplysning som tar oppmerksomheten fra behovet.',
          ['Fire forhold som gjør kundecaset vanskelig å kjenne igjen', 'Hva måtte kunden gjøre hver gang?'],
        ),
        del5: point(
          'Fang oppmerksomheten → Problemet → Løsning og effekt → Be om referansen',
          'Les eksempelet høyt. Si: «Lytt etter hva kunden trengte, hva som endret seg og hva vi blir bedt om å gjøre.» Del teamet i par på forhånd om dere har kort tid.',
          'Én partner leser sin 30-sekunders presentasjon. Lytteren gjentar behovet og forespørselen. Bytt roller. La begge bruke siste minutt på å justere én setning. Har de ikke et utkast, kan de øve på ett av eksemplene i treningen.',
          'Be én partner vise endringen. Be teamet lytte etter den justerte setningen i ukens partnerpresentasjon.',
          ['Steg 1: Fang oppmerksomheten', 'Steg 2: Problemet', 'Steg 3: Løsning og effekt', 'Steg 4: Be om referansen, nå', 'Slik høres det ut', 'Kvalitetssjekken'],
          [45, 180, 75],
        ),
        del6: point(
          'Øvingscase: En butikk flyttet. Kundene går fortsatt til den gamle inngangen. Hvilket behov husket du? Hva ble du bedt om å gjøre?',
          'Si: «Finn frem utkastet til ukens partnerpresentasjon. Nå skal vi se hva to partnere husker etter 30 sekunder.» Del teamet i grupper på tre.',
          'Bruk ett minutt til å velge eget kundecase eller caset på skjermen. I grupper på tre får hver partner 30 sekunder til å presentere og 30 sekunder til tilbakemelding. Spør først «Hva husker du?» uten å vise sjekklisten. Lytterne gjengir deretter behovet og handlingen med ordene de faktisk husket.',
          'Gi alle et halvt minutt til å endre én setning. Be dem bruke den i neste møte og spørre én partner hva de husket.',
          ['Hør hvordan den høres ut'],
          [30, 240, 30],
        ),
        del7: point(
          'Hvilken setning fikk deg til å tenke på noen?',
          'Si: «Etter partnerpresentasjonen kan vi finne ut hva som faktisk ble igjen hos lytteren.» Velg på forhånd en partner som vil dele et kundecase fra forrige møte.',
          'Be partneren fortelle kundecaset. I par gir teamet ett konkret svar på hva de husket, og hva partneren ba dem gjøre. Inviter to par til å lese tilbakemeldingene.',
          'Be hver partner velge hvem de vil be om tilbakemelding etter neste møte. Start neste utdanningspunkt med å spørre hva én partner fant ut.',
        ),
        del8: point(
          'Hvilket kundecase bruker du i neste møte?',
          'Vis eksemplene på fire typer kundecase. Velg ett som gir mening for teamets mål denne måneden.',
          'La partnerne bruke ett minutt på å velge et kundecase og skrive kundens behov. I par forteller de hverandre hva teamet skal kunne kjenne igjen, og når de øver før neste møte.',
          'Be dem sette av tid til å øve. I neste møte følger du opp med «hvilken setning valgte du?»',
          ['Fire kundecase gir en hel måned', 'Din forpliktelse'],
        ),
      },
    },
    'referanser-uten-a-tenke': {
      points: {
        del1: point(
          'Hva trenger personen hjelp med?',
          'Vis samtalen om hytta. Si: «På jobb og i hverdagen hører vi folk fortelle om ting de trenger hjelp med. Hvilken setning forteller oss hva denne personen faktisk trenger?»',
          'La par velge en setning og forklare hvorfor. Ta to svar høyt. Vis deretter setningen om behandling av treverket og spør hva de ville sagt hvis en partner kunne hjelpe.',
          'Be alle velge én fast samtale denne uka der de vil lytte etter behov. På neste møte spør du én partner hva de la merke til.',
          ['Kjenn igjen behovet', '20 behov du kan høre i en samtale', 'Hva er en referanse?', 'Reactor, Promoter og Creator', 'Test deg selv: referanse eller tips?', 'Tilby en introduksjon'],
        ),
        del2: point(
          'Når møter du folk som kan trenge hjelp?',
          'Vis de fem strategiene. Si: «Velg en anledning som allerede finnes i uka deres, for eksempel teammøtet, et 1-til-1-møte eller en kundesamtale.»',
          'La parene velge én situasjon hver og si hva de vil lytte etter. Be dem hjelpe hverandre med å gjøre vanen konkret nok til at de vet når den skal skje.',
          'Be alle notere «Når jeg …, skal jeg …». Spør på neste møte om de fikk prøvd vanen.',
        ),
        del3: point(
          'Hvem har du snakket med siden forrige møte som har et lignende behov?',
          'Les ett kundecase fra teamet. Be alle skrive ned behovet kunden hadde.',
          'Gi teamet 20 sekunder til å tenke gjennom samtalene fra de siste dagene. I par forteller de hvilket behov de skrev ned og hvor de kunne ha hørt det. Be dem holde eventuelle navn for seg selv.',
          'Be dem prøve den samme vanen ved ukens partnerpresentasjon, og ta med en mulighet til 2+3 hvis noen kom på et reelt behov.',
          ['Slik gjør du det i møtet'],
        ),
        del4: point(
          'Hvilket behov vil du notere under ukens taler?',
          'Avtal på forhånd med den som skal holde ukens taler at dere kan bruke ett av kundecasene. Si: «Når vi hører et kundecase, kan vi lete etter noe vi har hørt før.»',
          'Les kundecaset og gi teamet 20 sekunder til å notere behovet. I par deler de hvilken setning de ville kjent igjen fra en samtale og hva de ville spurt om.',
          'Be teamet gjenta øvelsen under ukens taler. Etter møtet kan de snakke med taleren hvis de gjenkjente et behov.',
        ),
        del5: point(
          'Hvilket behov kan dere utforske i et 1-til-1-møte?',
          'Si: «Et 1-til-1-møte kan starte med et behov dere har hørt om eller ofte møter. Da har dere noe konkret å jobbe med.»',
          'La partnerne dele ett vanlig kundebehov med sidemannen. Sammen velger de ett spørsmål til et 1-til-1-møte og hvem som kunne hjulpet dem å forstå behovet bedre.',
          'Be partnerne avtale ett 1-til-1-møte der de tar med spørsmålet. La de siste ordene i møtet være «hva gjør vi nå, og hvem gjør det først?»',
          ['Strategi 2: 1-til-1 med den du valgte i møtet', 'Strategi 3: Velg 1-til-1 strategisk'],
        ),
        del6: point(
          'Hvilket spørsmål gjør det lettere å høre hva personen trenger?',
          'Velg ett spørsmål fra treningen. Les det høyt og si hvilken samtale du ville brukt det i.',
          'La parene bytte på å stille spørsmålet i en kort øvelse. Svar som en kunde eller en venn. Den som lytter gjentar behovet med personens ord og stiller ett oppfølgingsspørsmål.',
          'Be alle velge én samtale der de vil prøve spørsmålet. Spør neste uke hva de fikk høre.',
        ),
        del7: point(
          'Hvilken tjeneste bruker du allerede?',
          'Vis en kort, fiktiv liste med regnskap, renhold og forsikring. Be deltakerne velge én tjeneste der de forstår behovet sitt godt.',
          'La partnerne i par fortelle hvilken tjeneste de bruker og hva de trenger hjelp med. Sidemannen foreslår ett spørsmål til en BNI-partner som kan løse tilsvarende oppgaver.',
          'Be alle velge om de vil ta en samtale med en partner. Minn teamet om at det er behovet som avgjør hvilken løsning som passer.',
        ),
        del8: point(
          'Hva kan minne deg på å lytte etter behov?',
          'Velg på forhånd én bonus som passer teamet, og vis bare det eksempelet. Bruk for eksempel de ti minuttene i fredagskalenderen.',
          'Be partnerne tenke gjennom de siste dagene. I par forteller de hva som kunne minnet dem på å følge opp et behov, og finner et tidspunkt eller en anledning som går igjen.',
          'La partnerne legge påminnelsen i kalenderen eller velge hvor de skal ha notatarket. Følg opp på neste møte.',
          ['Bonus 2: Besøk andre team', 'Bonus 3: Fredagskalenderen', 'BONUS BONUS: Lista og toalettet'],
        ),
        del9: point(
          'Når jeg …, skal jeg …',
          'Si: «En strategi er noe vi gjør med vilje. Velg én situasjon i uka der du vil lytte etter behov, og én handling du kan gjenta.»',
          'La alle skrive en vane. I par leser de den høyt og hjelper hverandre å plassere den i en situasjon som går igjen. Be to par dele hva de valgte.',
          'Be teamet prøve vanen én gang før neste møte. Spør hva som gjorde det lett eller vanskelig å huske den.',
          ['Din forpliktelse'],
        ),
        del10: point(
          'Hvilken vane prøver du før neste møte?',
          'Vis ett utfylt eksempel fra arbeidsarket. Si: «Vi trenger bare å velge én vane som passer inn i en vanlig uke.»',
          'La partnerne skrive vanen sin og når de vil prøve den. I par blir de enige om ett spørsmål de kan stille hverandre på neste møte, for eksempel «hva hørte du etter?»',
          'Be alle ta planen med seg. Sett av ett minutt i neste møte. Spør først hva som hjalp dem å prøve vanen. Spør deretter hva de hørte, og la hver partner velge om de vil gjenta eller justere vanen.',
        ),
      },
    },
  };
})();
