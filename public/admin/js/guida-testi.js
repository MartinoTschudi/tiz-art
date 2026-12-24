/**
 * The content of «Guida» (screens/guida.js): what Tiziana can do in the admin, one topic at a time,
 * one step at a time. Plain data, no DOM, so scripts/test/admin-guida.test.mjs can check it.
 *
 * Rules for whoever edits it (the test enforces most of them):
 *  - Italian for a non-technical person: «tu», short sentences, everyday words, no jargon.
 *    Typography: ’ (never '), « » (never "…"), … (never ...). Numbers as digits («3 quadri»).
 *  - One name for one thing: the prose always says «quadro»; «opera / opere» appears only inside a
 *    quoted admin label («Nuova opera», «Le mie opere»). «La home» is the site's «pagina iniziale».
 *  - The real admin is the source of truth. Every label of the admin a step quotes in « » goes into
 *    its `tasti`, with exactly the text of the admin (the test looks for it in public/admin/js).
 *    Quoted words that are not admin labels (the site's «Accedi», the phone's menus, an example
 *    name, another topic of the Guida) go into `altri`.
 *  - `vedi` draws what she will see on the screen, with the admin's own button and badge styles
 *    (screens/guida.js `drawn`): { tipo, testo, icona?, acceso?, stile? }; its `testo` is quoted too.
 *    tipo: primario · secondario · piccolo · pericolo (the red outline of «Elimina…») · conferma (the
 *    red button of a confirmation) · foto · strumento · copertina · fai-copertina ·
 *    interruttore (acceso: true/false) · etichetta (stile: star | hidden | home) · stato (stile: online |
 *    running | error) · sito · chiudi · frecce · icona (only `icona`, a button of the top bar)
 *  - Topic `id`s are part of the address (#/guida/<id>): lowercase letters, digits and dashes; do not
 *    rename one that a screen links to (AIUTO below).
 */

/** @typedef {{tipo: string, testo?: string, icona?: string, acceso?: boolean, stile?: string}} Vedi */
/** @typedef {{titolo: string, testo: string[], vedi?: Vedi[], tasti?: string[], altri?: string[]}} Passo */
/** @typedef {{id: string, titolo: string, descrizione: string, icona: string, passi: Passo[]}} Argomento */

/** @type {Argomento[]} in the order she needs them */
export const GUIDA = [
  {
    id: 'entrare',
    titolo: 'Entrare nell’admin',
    descrizione: 'Dal sito o dall’icona sul telefono, con e-mail e password.',
    icona: 'key',
    passi: [
      {
        titolo: 'Trova «Accedi»',
        testo: [
          'In fondo a ogni pagina del sito, nell’ultima riga, c’è una piccola scritta chiara: «Accedi».',
          'Toccala: si apre l’admin.',
        ],
        vedi: [{ tipo: 'sito', testo: 'Accedi' }],
        altri: ['Accedi'],
      },
      {
        titolo: 'Mettilo sul telefono',
        testo: [
          'Da fare una volta sola: così apri l’admin con un tocco, come un’app.',
          'iPhone, in Safari: tocca «Condividi», il quadrato con la freccia in su (se non lo vedi, prima ··· in basso). Poi «Aggiungi alla schermata Home» e «Aggiungi».',
          'Android, in Chrome: tocca ⋮ in alto a destra, poi «Aggiungi a schermata Home» (o «Installa app»).',
        ],
        altri: ['Condividi', 'Aggiungi alla schermata Home', 'Aggiungi', 'Aggiungi a schermata Home', 'Installa app'],
      },
      {
        titolo: 'L’icona «TIZ Admin»',
        testo: [
          'Ora sulla schermata del telefono hai l’icona rossa «TIZ Admin», con la tua firma.',
          'Da adesso apri l’admin da lì.',
        ],
        tasti: ['TIZ Admin'],
      },
      {
        titolo: 'E-mail e password',
        testo: [
          'Vedi «Ciao Tiziana!». Scrivi la tua e-mail e la password.',
          'Tocca l’occhio accanto alla password per vedere cosa stai scrivendo.',
        ],
        tasti: ['Ciao Tiziana!'],
      },
      {
        titolo: 'Tocca «Entra»',
        testo: [
          'Per un secondo leggi «Verifico…». Se il telefono ti chiede di salvare la password, rispondi di sì.',
          'Resti dentro finché non tocchi «Esci»: la volta dopo l’admin si apre subito.',
          'Attenzione: «Esci» cancella dal telefono quello che non hai ancora salvato.',
        ],
        vedi: [{ tipo: 'primario', testo: 'Entra' }],
        tasti: ['Entra', 'Verifico…', 'Esci'],
      },
    ],
  },
  {
    id: 'aggiungere',
    titolo: 'Aggiungere un quadro',
    descrizione: 'Le foto, il titolo, l’anno: poi salvi, e il quadro è sul sito.',
    icona: 'plus',
    passi: [
      {
        titolo: 'Tocca «Nuova opera»',
        testo: ['In «Le mie opere» tocca il grande pulsante in fondo allo schermo.'],
        vedi: [{ tipo: 'primario', testo: 'Nuova opera', icona: 'plus' }],
        tasti: ['Nuova opera', 'Le mie opere'],
      },
      {
        titolo: 'Aggiungi le foto',
        testo: [
          '«Scatta foto» apre la fotocamera. «Dalla galleria» prende le foto che hai già, anche più di una insieme. Sull’iPhone tocca poi «Libreria foto».',
          'Puoi mettere da 1 a 8 foto. Su ogni foto leggi «Preparo…» per qualche secondo.',
        ],
        vedi: [
          { tipo: 'foto', testo: 'Scatta foto', icona: 'camera' },
          { tipo: 'foto', testo: 'Dalla galleria', icona: 'gallery' },
        ],
        tasti: ['Scatta foto', 'Dalla galleria', 'Preparo…'],
        altri: ['Libreria foto'],
      },
      {
        titolo: 'La prima foto è la copertina',
        testo: [
          'Metti per prima la foto del quadro intero: ha la stella e la scritta «Copertina». Le altre possono essere dettagli.',
          'Per raddrizzare una foto o cambiare la copertina, guarda «Le foto» nella Guida.',
        ],
        vedi: [{ tipo: 'copertina', testo: 'Copertina' }],
        tasti: ['Copertina'],
        altri: ['Le foto'],
      },
      {
        titolo: 'Titolo, anno e misure',
        testo: [
          'Scrivi il titolo. Se il quadro non ha un titolo, lascia vuoto.',
          'In «Anno» c’è già l’anno di oggi: cambialo se hai dipinto il quadro prima.',
          'Le misure sono in centimetri: prima la larghezza, poi l’altezza. Sul sito si vedono solo se ci sono tutte e due.',
        ],
        tasti: ['Anno'],
      },
      {
        titolo: 'Il resto, se vuoi',
        testo: [
          '«Tecnica», «Collezione», «Testo» e «Colore della pennellata» puoi anche lasciarli come sono.',
          'Nel testo, per un nuovo paragrafo lascia una riga vuota.',
          'Il colore è la pennellata dietro al quadro, sul sito. Se non sai, lascia «Automatico».',
        ],
        tasti: ['Tecnica', 'Collezione', 'Testo', 'Colore della pennellata', 'Automatico'],
      },
      {
        titolo: 'In fondo, due interruttori',
        testo: [
          '«Visibile sul sito» è già acceso: spegnilo solo se il quadro non deve ancora vedersi.',
          '«In evidenza in home» è spento: accendilo se vuoi il quadro tra i 3 grandi della home, la pagina iniziale del sito.',
        ],
        vedi: [
          { tipo: 'interruttore', testo: 'Visibile sul sito', acceso: true },
          { tipo: 'interruttore', testo: 'In evidenza in home', acceso: false },
        ],
        tasti: ['Visibile sul sito', 'In evidenza in home'],
      },
      {
        titolo: 'Tocca «Salva»',
        testo: [
          'Il pulsante è sempre in basso sullo schermo. Tieni lo schermo acceso finché non compare «Fatto!».',
          'Il sito si aggiorna da solo in 1–3 minuti.',
          'Poi tocca «Aggiungi un’altra opera» per il prossimo quadro, oppure «Torna alle opere».',
        ],
        vedi: [{ tipo: 'primario', testo: 'Salva', icona: 'check' }],
        tasti: ['Salva', 'Fatto!', 'Aggiungi un’altra opera', 'Torna alle opere'],
      },
      {
        titolo: 'Non perdi niente',
        testo: [
          'Se esci prima di salvare, foto e testi restano sul telefono. Solo «Esci» li cancella.',
          'Quando riapri «Nuova opera» leggi «Stai continuando un’opera non salvata». Per partire da zero tocca «Ricomincia».',
        ],
        tasti: ['Esci', 'Nuova opera', 'Stai continuando un’opera non salvata', 'Ricomincia'],
      },
    ],
  },
  {
    id: 'foto',
    titolo: 'Le foto',
    descrizione: 'Raddrizzare, colori più vivi, copertina, togliere una foto.',
    icona: 'camera',
    passi: [
      {
        titolo: 'Il quadro è storto?',
        testo: [
          'Si vede il muro intorno, o il quadro è venuto un po’ storto? Sotto la foto appena aggiunta tocca «Raddrizza».',
          'Serve solo per la foto del quadro intero, non per i dettagli.',
        ],
        vedi: [{ tipo: 'strumento', testo: 'Raddrizza', icona: 'straighten' }],
        tasti: ['Raddrizza'],
      },
      {
        titolo: 'Controlla i quattro punti',
        testo: [
          'L’admin prova a mettere da solo i quattro punti sugli angoli del quadro: controllali.',
          'Se uno non è giusto, appoggia il dito vicino al punto e trascinalo sull’angolo: una lente ti fa vedere l’angolo da vicino.',
          'Quando i quattro punti sono a posto, tocca «Raddrizza».',
        ],
        tasti: ['Raddrizza'],
      },
      {
        titolo: 'Guarda i bordi',
        testo: [
          'Vedi il quadro dritto, senza muro. Va bene? Tocca «Sì, va bene».',
          'Se manca un pezzo o si vede ancora il muro, tocca «Sposta i punti» e correggi.',
          'Troppo largo o troppo stretto? Scrivi le misure del quadro e raddrizza di nuovo: con le misure ha la forma giusta.',
        ],
        vedi: [
          { tipo: 'primario', testo: 'Sì, va bene', icona: 'check' },
          { tipo: 'secondario', testo: 'Sposta i punti' },
        ],
        tasti: ['Sì, va bene', 'Sposta i punti'],
      },
      {
        titolo: 'Ci hai ripensato?',
        testo: [
          'Sotto una foto raddrizzata c’è «Togli il raddrizzamento»: la foto torna com’era. Puoi anche toccare di nuovo «Raddrizza».',
          'Dopo «Salva» resta solo la foto raddrizzata: controlla bene i bordi prima di salvare.',
        ],
        tasti: ['Togli il raddrizzamento', 'Raddrizza', 'Salva'],
      },
      {
        titolo: 'Colori più vivi',
        testo: [
          'Sotto ogni foto nuova questo interruttore è già acceso: toglie il velo grigio e ravviva un po’ i colori.',
          'Se i colori non sono più quelli del quadro, spegnilo: la foto torna com’era.',
        ],
        vedi: [{ tipo: 'interruttore', testo: 'Colori più vivi', acceso: true }],
        tasti: ['Colori più vivi'],
      },
      {
        titolo: 'Una foto già sul sito',
        testo: [
          'Su una foto già sul sito «Raddrizza» e «Colori più vivi» non ci sono.',
          'Aggiungi di nuovo la stessa foto, tocca «Raddrizza» sulla nuova e togli la vecchia con la ×.',
          'Se la vecchia era la copertina, tocca «Fai copertina» sulla nuova.',
        ],
        tasti: ['Raddrizza', 'Colori più vivi', 'Fai copertina'],
      },
      {
        titolo: 'Cambiare la copertina',
        testo: [
          'La prima foto è la copertina, quella che si vede nella lista e sul sito.',
          'Su un’altra foto tocca «Fai copertina»: diventa lei la prima.',
        ],
        vedi: [{ tipo: 'fai-copertina', testo: 'Fai copertina' }],
        tasti: ['Fai copertina'],
      },
      {
        titolo: 'Togliere una foto',
        testo: [
          'Tocca la × in alto sulla foto, poi «Togli la foto».',
          'Dal sito la foto sparisce solo quando tocchi «Salva».',
        ],
        vedi: [
          { tipo: 'chiudi' },
          { tipo: 'conferma', testo: 'Togli la foto', icona: 'trash' },
        ],
        tasti: ['Togli la foto', 'Salva'],
      },
    ],
  },
  {
    id: 'senza-titolo',
    titolo: 'Un quadro vecchio o senza titolo',
    descrizione: 'Il nome giusto e l’anno giusto, anche per i quadri di anni fa.',
    icona: 'frame',
    passi: [
      {
        titolo: 'Senza titolo? Lascia vuoto',
        testo: [
          'Se il quadro non ha un titolo, lascia vuoto «Titolo».',
          'Quando salvi, l’admin lo chiama «Senza titolo n. 1», «Senza titolo n. 2» e così via.',
        ],
        tasti: ['Titolo'],
        altri: ['Senza titolo n. 1', 'Senza titolo n. 2'],
      },
      {
        titolo: 'Il nome lo vedi prima',
        testo: [
          'Sotto «Titolo» leggi già il nome che avrà il quadro.',
          'Un titolo vero puoi darglielo anche più tardi: apri il quadro, scrivilo e tocca «Salva».',
        ],
        tasti: ['Titolo', 'Salva'],
      },
      {
        titolo: 'L’anno di quando l’hai dipinto',
        testo: [
          'In «Anno» trovi già l’anno di oggi.',
          'Per un quadro di qualche anno fa scrivi l’anno in cui l’hai dipinto, non quello in cui lo carichi.',
        ],
        tasti: ['Anno'],
      },
      {
        titolo: 'Non ricordi l’anno?',
        testo: [
          'Puoi anche lasciare vuoto «Anno»: va bene lo stesso.',
          'Anche le misure si possono lasciare vuote.',
        ],
        tasti: ['Anno'],
      },
    ],
  },
  {
    id: 'modificare',
    titolo: 'Modificare un quadro',
    descrizione: 'Cambiare foto, titolo, testo o misure.',
    icona: 'pencil',
    passi: [
      {
        titolo: 'Tocca il quadro',
        testo: ['In «Le mie opere» tocca il quadro che vuoi cambiare: si apre.'],
        tasti: ['Le mie opere'],
      },
      {
        titolo: 'Cambia quello che vuoi',
        testo: [
          'Puoi cambiare le foto, il titolo, le misure e il testo, come quando hai aggiunto il quadro.',
          'In alto, in «Sul sito», ci sono due interruttori: «In evidenza in home» e «Visibile sul sito».',
          'Se il quadro è visibile, lì trovi anche «Vedi sul sito».',
        ],
        tasti: ['Sul sito', 'In evidenza in home', 'Visibile sul sito', 'Vedi sul sito'],
      },
      {
        titolo: 'Tocca «Salva»',
        testo: [
          'Poi, quando leggi «Fatto!», tocca «Torna alle opere».',
          'Il sito si aggiorna da solo in 1–3 minuti.',
        ],
        vedi: [{ tipo: 'primario', testo: 'Salva', icona: 'check' }],
        tasti: ['Salva', 'Fatto!', 'Torna alle opere'],
      },
      {
        titolo: 'Se esci senza salvare',
        testo: [
          'Se tocchi la freccia in alto a sinistra, l’admin ti chiede «Uscire senza salvare?». Per restare tocca «Continua a modificare».',
          'Se invece chiudi l’admin, le modifiche restano sul telefono: riapri il quadro e leggi «Hai modifiche non ancora salvate».',
          'Tocca «Salva» per tenerle, oppure «Annulla modifiche» per tornare a com’era.',
        ],
        tasti: ['Uscire senza salvare?', 'Continua a modificare', 'Hai modifiche non ancora salvate', 'Salva', 'Annulla modifiche'],
      },
    ],
  },
  {
    id: 'collezioni',
    titolo: 'Le collezioni',
    descrizione: 'Le serie di quadri: crearle, riempirle, metterle in ordine.',
    icona: 'collezioni',
    passi: [
      {
        titolo: 'Che cos’è una collezione',
        testo: [
          'Una collezione è una serie di quadri.',
          'Sul sito, nella pagina «Opere», i quadri di una collezione stanno insieme, con il nome e il testo della collezione.',
        ],
        tasti: ['Opere'],
      },
      {
        titolo: 'Crearne una',
        testo: [
          'In «Le mie opere» tocca «Collezioni», poi «Nuova collezione».',
          'Scrivi il nome. «Periodo» e «Testo» puoi lasciarli vuoti. Poi tocca «Salva».',
          'Qui le modifiche non restano sul telefono: tocca «Salva» prima di uscire.',
        ],
        vedi: [
          { tipo: 'piccolo', testo: 'Collezioni', icona: 'collezioni' },
          { tipo: 'primario', testo: 'Nuova collezione', icona: 'plus' },
        ],
        tasti: ['Le mie opere', 'Collezioni', 'Nuova collezione', 'Periodo', 'Testo', 'Salva'],
      },
      {
        titolo: 'Metterci i quadri',
        testo: [
          'Apri un quadro della serie. In «Collezione» scegli la collezione e tocca «Salva».',
          'Fallo per ogni quadro della serie.',
        ],
        tasti: ['Collezione', 'Salva'],
      },
      {
        titolo: 'Nella pagina iniziale',
        testo: [
          'Apri la collezione e accendi «In home», poi tocca «Salva».',
          'La collezione compare anche nella pagina iniziale del sito (la home), con alcuni dei suoi quadri.',
        ],
        vedi: [
          { tipo: 'interruttore', testo: 'In home', acceso: true },
          { tipo: 'etichetta', testo: 'In home', stile: 'home', icona: 'home' },
        ],
        tasti: ['In home', 'Salva'],
      },
      {
        titolo: 'Quando si vede sul sito',
        testo: [
          'Una collezione si vede sul sito solo se ha almeno un quadro visibile. Prima, nella lista leggi «Non si vede sul sito».',
          'Se leggi «Non ancora sistemata», il nome è scritto solo nei quadri. Toccala e tocca «Salva»: periodo e testo puoi aggiungerli se vuoi.',
        ],
        vedi: [{ tipo: 'etichetta', testo: 'Non si vede sul sito', stile: 'hidden', icona: 'eyeOff' }],
        tasti: ['Non si vede sul sito', 'Non ancora sistemata', 'Salva'],
      },
      {
        titolo: 'Cambiare l’ordine',
        testo: [
          'In «Collezioni» tocca «Cambia l’ordine».',
          'Sposta le collezioni con le frecce. Poi tocca «Salva l’ordine».',
          'Sul sito le collezioni appaiono in quest’ordine.',
        ],
        vedi: [{ tipo: 'frecce' }],
        tasti: ['Collezioni', 'Cambia l’ordine', 'Salva l’ordine'],
      },
      {
        titolo: 'Cambiare il nome',
        testo: [
          'Apri la collezione, scrivi il nome nuovo e tocca «Salva».',
          'Anche i quadri della collezione prendono da soli il nome nuovo.',
        ],
        tasti: ['Salva'],
      },
      {
        titolo: 'Eliminarla',
        testo: [
          'Apri la collezione e in fondo tocca «Elimina collezione». Poi tocca di nuovo «Elimina la collezione».',
          'I quadri non spariscono: restano sul sito, fuori dalla collezione.',
        ],
        vedi: [{ tipo: 'pericolo', testo: 'Elimina collezione', icona: 'trash' }],
        tasti: ['Elimina collezione', 'Elimina la collezione'],
      },
    ],
  },
  {
    id: 'in-evidenza',
    titolo: 'In evidenza nella pagina iniziale',
    descrizione: 'I 3 quadri grandi in cima alla pagina iniziale.',
    icona: 'star',
    passi: [
      {
        titolo: 'I 3 quadri grandi',
        testo: [
          'In cima alla pagina iniziale del sito (la home) ci sono 3 quadri grandi, accanto al tuo motto.',
          'Sono i primi 3 quadri «In evidenza» della lista in «Le mie opere».',
        ],
        tasti: ['In evidenza', 'Le mie opere'],
      },
      {
        titolo: 'Accendi l’interruttore',
        testo: [
          'Apri il quadro. In alto accendi «In evidenza in home» e tocca «Salva».',
          'Per un quadro nuovo, l’interruttore è in fondo.',
        ],
        vedi: [{ tipo: 'interruttore', testo: 'In evidenza in home', acceso: true }],
        tasti: ['In evidenza in home', 'Salva'],
      },
      {
        titolo: 'Guarda la lista',
        testo: [
          'Nella lista il quadro ha la stella «In evidenza».',
          'Se invece leggi «In evidenza, non in home», il quadro non va in home. Succede se è nascosto, o se più su ci sono già 3 quadri in evidenza.',
        ],
        vedi: [
          { tipo: 'etichetta', testo: 'In evidenza', stile: 'star', icona: 'star' },
          { tipo: 'etichetta', testo: 'In evidenza, non in home', stile: 'hidden', icona: 'star' },
        ],
        tasti: ['In evidenza', 'In evidenza, non in home'],
      },
      {
        titolo: 'Scegli quali 3',
        testo: [
          'Vanno in home i primi 3 quadri in evidenza della lista. Per scegliere quali, cambia l’ordine: guarda «Cambiare l’ordine dei quadri» nella Guida.',
          'Se ne accendi meno di 3, il sito completa da solo con i primi quadri della lista.',
        ],
        altri: ['Cambiare l’ordine dei quadri'],
      },
    ],
  },
  {
    id: 'pennellata',
    titolo: 'Il colore della pennellata',
    descrizione: 'Il colore dietro al quadro, sul sito.',
    icona: 'brush',
    passi: [
      {
        titolo: 'Che cos’è',
        testo: [
          'Sul sito, dietro ai quadri, c’è una pennellata di colore.',
          'Con «Automatico» il colore lo sceglie il sito. La foto del quadro non cambia mai.',
        ],
        tasti: ['Automatico'],
      },
      {
        titolo: 'Scegli un colore',
        testo: [
          'Apri il quadro. In «Colore della pennellata» tocca «Ocra», «Rosso», «Terracotta», «Ottanio» o «Blu».',
          'Poi tocca «Salva». Per lasciar scegliere di nuovo il sito, tocca «Automatico».',
        ],
        tasti: ['Colore della pennellata', 'Ocra', 'Rosso', 'Terracotta', 'Ottanio', 'Blu', 'Salva', 'Automatico'],
      },
    ],
  },
  {
    id: 'ordine',
    titolo: 'Cambiare l’ordine dei quadri',
    descrizione: 'Decidere quali quadri vengono prima sul sito.',
    icona: 'reorder',
    passi: [
      {
        titolo: 'Tocca «Cambia l’ordine»',
        testo: ['È in «Le mie opere», sopra la lista.'],
        vedi: [{ tipo: 'piccolo', testo: 'Cambia l’ordine', icona: 'reorder' }],
        tasti: ['Cambia l’ordine', 'Le mie opere'],
      },
      {
        titolo: 'Usa le frecce',
        testo: [
          'Con le frecce sposti un quadro più su o più giù.',
          'La stella segna i 3 quadri che vanno nella pagina iniziale.',
        ],
        vedi: [{ tipo: 'frecce' }],
      },
      {
        titolo: 'Tocca «Salva l’ordine»',
        testo: [
          'Sul sito quest’ordine vale dentro ogni collezione. Con «Annulla» lasci tutto com’era.',
          'Un quadro nuovo è il primo della sua collezione. Senza collezione va in fondo, tra le «Altre opere».',
        ],
        vedi: [
          { tipo: 'secondario', testo: 'Annulla' },
          { tipo: 'primario', testo: 'Salva l’ordine', icona: 'check' },
        ],
        tasti: ['Salva l’ordine', 'Annulla'],
        altri: ['Altre opere'],
      },
    ],
  },
  {
    id: 'nascondere',
    titolo: 'Nascondere o eliminare un quadro',
    descrizione: 'Toglierlo dal sito per un po’, oppure per sempre.',
    icona: 'eyeOff',
    passi: [
      {
        titolo: 'Nascondere, per un po’',
        testo: [
          'Apri il quadro. In alto spegni «Visibile sul sito» e tocca «Salva».',
          'Nella lista il quadro appare più chiaro, con la scritta «Nascosta».',
        ],
        vedi: [
          { tipo: 'interruttore', testo: 'Visibile sul sito', acceso: false },
          { tipo: 'etichetta', testo: 'Nascosta', stile: 'hidden', icona: 'eyeOff' },
        ],
        tasti: ['Visibile sul sito', 'Salva', 'Nascosta'],
      },
      {
        titolo: 'Farlo tornare',
        testo: ['Apri il quadro, riaccendi «Visibile sul sito» e tocca «Salva».'],
        tasti: ['Visibile sul sito', 'Salva'],
      },
      {
        titolo: 'Nascosto non vuol dire segreto',
        testo: [
          'Un quadro nascosto non si vede sul sito, ma chi sa cercare può ancora trovarlo.',
          'Non caricare mai foto o testi privati. Se succede per errore, avvisa subito Martino.',
        ],
      },
      {
        titolo: 'Eliminare, per sempre',
        testo: [
          'Solo per un quadro messo per sbaglio o per prova: un quadro eliminato non torna più. Per toglierlo per un po’, nascondilo.',
          'Apri il quadro, in fondo tocca «Elimina opera», poi «Elimina per sempre».',
        ],
        vedi: [{ tipo: 'pericolo', testo: 'Elimina opera', icona: 'trash' }],
        tasti: ['Elimina opera', 'Elimina per sempre'],
      },
    ],
  },
  {
    id: 'profilo',
    titolo: 'Il profilo (Chi sono)',
    descrizione: 'Il tuo ritratto, il motto e la biografia.',
    icona: 'user',
    passi: [
      {
        titolo: 'Tocca «Profilo»',
        testo: ['È in «Le mie opere», sopra la lista. In «Profilo» cambi la pagina «Chi sono» del sito e il motto.'],
        vedi: [{ tipo: 'piccolo', testo: 'Profilo', icona: 'user' }],
        tasti: ['Profilo', 'Le mie opere', 'Chi sono'],
      },
      {
        titolo: 'Il ritratto',
        testo: [
          'Una tua foto, meglio in verticale. Tocca «Scatta foto» o «Dalla galleria».',
          'Per toglierla tocca la × e poi «Togli il ritratto».',
        ],
        tasti: ['Scatta foto', 'Dalla galleria', 'Togli il ritratto'],
      },
      {
        titolo: 'Il motto',
        testo: [
          'In «Motto» scrivi una frase breve: è il grande titolo scritto a mano in cima alla pagina iniziale.',
          'Più è breve, più grandi sono le lettere.',
        ],
        tasti: ['Motto'],
      },
      {
        titolo: 'La biografia',
        testo: ['In «Biografia» scrivi il tuo testo. Per un nuovo paragrafo lascia una riga vuota.'],
        tasti: ['Biografia'],
      },
      {
        titolo: 'Tocca «Salva»',
        testo: [
          'Il sito si aggiorna da solo in 1–3 minuti.',
          'Se chiudi l’admin senza salvare, ritrovi le modifiche in «Profilo»: tocca «Salva» oppure «Annulla modifiche».',
        ],
        vedi: [{ tipo: 'primario', testo: 'Salva', icona: 'check' }],
        tasti: ['Salva', 'Profilo', 'Annulla modifiche'],
      },
    ],
  },
  {
    id: 'sul-sito',
    titolo: 'Quando si vede sul sito?',
    descrizione: 'Dopo che hai salvato, il sito si aggiorna da solo in 1–3 minuti.',
    icona: 'clock',
    passi: [
      {
        titolo: 'Salvato vuol dire al sicuro',
        testo: [
          'Quando leggi «Fatto!» quello che hai fatto è salvato.',
          'Poi il sito si aggiorna da solo in 1–3 minuti.',
        ],
        tasti: ['Fatto!'],
      },
      {
        titolo: 'Pubblicazione in corso',
        testo: [
          'Mentre il sito si aggiorna, in «Le mie opere» compare questa riga.',
          'Puoi continuare a lavorare tranquilla.',
        ],
        vedi: [{ tipo: 'stato', testo: 'Pubblicazione in corso… (1–3 minuti)', stile: 'running' }],
        tasti: ['Le mie opere', 'Pubblicazione in corso… (1–3 minuti)'],
      },
      {
        titolo: 'Online ✓',
        testo: [
          'Quando leggi «Online ✓» il sito è aggiornato.',
          'Ora puoi toccare «Vedi sul sito» per guardare il quadro sul sito.',
        ],
        vedi: [
          { tipo: 'stato', testo: 'Online ✓', stile: 'online' },
          { tipo: 'secondario', testo: 'Vedi sul sito', icona: 'external' },
        ],
        tasti: ['Online ✓', 'Vedi sul sito'],
      },
      {
        titolo: 'Non vedi ancora la modifica?',
        testo: [
          'Aspetta «Online ✓». Poi sul sito trascina la pagina verso il basso: si ricarica.',
          'Per tornare all’admin tocca «Fine» in alto (su Android la ×), oppure riapri l’icona «TIZ Admin».',
        ],
        tasti: ['Online ✓', 'TIZ Admin'],
        altri: ['Fine'],
      },
    ],
  },
  {
    id: 'problemi',
    titolo: 'Se qualcosa non va',
    descrizione: 'Cosa fare quando leggi un messaggio che non capisci.',
    icona: 'alert',
    passi: [
      {
        titolo: 'Niente paura',
        testo: [
          'Quello che hai salvato non si perde.',
          'Quasi sempre basta toccare «Riprova».',
        ],
        vedi: [{ tipo: 'primario', testo: 'Riprova', icona: 'refresh' }],
        tasti: ['Riprova'],
      },
      {
        titolo: 'La password non va',
        testo: [
          'Se leggi «E-mail o password non corretti», tocca l’occhio e controlla le maiuscole e gli spazi.',
          'Poi tocca di nuovo «Entra».',
        ],
        tasti: ['E-mail o password non corretti', 'Entra'],
      },
      {
        titolo: 'Niente rete',
        testo: [
          'Se leggi «Connessione assente», controlla il Wi-Fi o i dati mobili.',
          'Poi tocca «Riprova».',
        ],
        tasti: ['Connessione assente', 'Riprova'],
      },
      {
        titolo: 'Problema nella pubblicazione',
        testo: [
          'Se leggi «Problema nell’ultima pubblicazione», quello che hai salvato è al sicuro, ma il sito non si è aggiornato: resta com’era.',
          'Chiama Martino: con «Dettagli» lui vede cosa è successo.',
        ],
        vedi: [{ tipo: 'stato', testo: 'Problema nell’ultima pubblicazione', stile: 'error' }],
        tasti: ['Problema nell’ultima pubblicazione', 'Dettagli'],
      },
      {
        titolo: 'La lista sembra vecchia',
        testo: [
          'In «Le mie opere» tocca la freccia che gira, in alto a destra.',
          'Così l’admin ricarica i tuoi quadri.',
        ],
        vedi: [{ tipo: 'icona', icona: 'refresh' }],
        tasti: ['Le mie opere'],
      },
      {
        titolo: 'La chiave è scaduta',
        testo: [
          'Se leggi «La chiave di accesso è scaduta…» e Martino ti ha detto che l’ha rinnovata, entra di nuovo con e-mail e password.',
          'Altrimenti chiama Martino. Le modifiche non salvate restano sul telefono.',
        ],
        tasti: ['La chiave di accesso è scaduta'],
      },
      {
        titolo: 'Per tutto il resto',
        testo: [
          'Chiama Martino.',
          'Se perdi il telefono, o hai detto la password a qualcuno, avvisalo subito.',
        ],
      },
    ],
  },
];

/**
 * The «?» of a screen opens the topic for that screen (screens/guida.js helpButton). Keys are what the
 * screens pass; values are topic ids of GUIDA.
 */
export const AIUTO = {
  nuova: 'aggiungere',
  modifica: 'modificare',
  collezioni: 'collezioni',
  profilo: 'profilo',
};

/** Words a non-technical reader should never meet (checked by the test, case-insensitive, whole words). */
export const PAROLE_VIETATE = [
  'commit', 'deploy', 'slug', 'repository', 'repo', 'indexeddb', 'url', 'github', 'token', 'json', 'api',
  'cache', 'browser', 'server', 'database', 'upload', 'download', 'localstorage', 'workflow', 'build', 'login',
];

/** The topic `id`, or null. */
export function topicById(id) {
  return GUIDA.find((t) => t.id === id) || null;
}
