# Traduzione italiana dell'SRD 5.2.1: regole e glossario

Questa cartella contiene la traduzione italiana del compendio del modulo
SRD 5.2. `tools/srd52-extract.py` la unisce al testo inglese estratto dal PDF:
ogni nome e ogni testo diventa `{ "en": …, "it": … }`.

Un file per raccolta (`spells.json`, `rules.json`…), con le voci per id:

```json
{
  "fireball": {
    "name": "Palla di fuoco",
    "summary": "Invocazione di 3° livello · Stregone, Mago",
    "data": { "time": "Azione", "range": "45 metri" },
    "text": "*Invocazione di 3° livello (Stregone, Mago)*\n\n**Tempo di lancio:** azione …"
  }
}
```

Quello che manca resta in inglese, con il segno «in inglese» nel
compendio: si può tradurre una voce alla volta.

## Fonti e licenza

- Testo di partenza: **SRD 5.2.1** in inglese (CC-BY-4.0).
- Terminologia: la traduzione italiana ufficiale dell'**SRD 5.1**
  (CC-BY-4.0, <https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1_IT.pdf>).
  Nomi di incantesimi, mostri, oggetti, condizioni e abilità seguono quella,
  quando c'è; i termini nuovi del 2024 si traducono nello stesso stile.
- L'attribuzione nel `module.json` cita entrambi i documenti e dice che il
  testo è tradotto e modificato.

## Regole di stile

1. **Seconda persona**, come il testo 2024: "Scegli una creatura", non
   "L'incantatore sceglie" (lo stile dell'SRD 5.1).
2. **Metri**: 5 piedi = 1,5 m (30 piedi = 9 m, 60 = 18 m, 120 = 36 m);
   miglia: 1 miglio = 1,5 km; libbre: 1 lb = 0,5 kg. Virgola decimale.
   Misure piccole (incantesimi): 1 pollice = 2,5 cm, 1 piede = 30 cm,
   1 gallone = 4 litri, 1 piede quadrato = 0,09 m², 1 piede cubo = un cubo
   di 30 cm.
3. **Maiuscole**: i termini di gioco che l'inglese scrive con la maiuscola
   (Advantage, Bonus Action, Prone) in italiano vanno in minuscolo
   (vantaggio, azione bonus, prono), tranne nomi di azioni, condizioni e
   privilegi quando sono titoli o nomi propri (l'azione Scatto, la
   condizione Prono, il privilegio Ira).
4. **Collegamenti e dadi restano**: `[[@spells/fireball|Palla di fuoco]]`
   cambia solo il testo dopo `|`; `[[2d6]]` e `[[1d20+4|+4]]` non cambiano;
   `[[#spells/ranger|Incantesimi del ranger]]` cambia solo il testo.
5. **Formato**: stessi titoli `###`/`####`, stesse tabelle, stessi elenchi
   dell'originale. Grassetto e corsivo negli stessi punti.
6. Niente parole aggiunte o tolte rispetto alle regole: tradurre, non
   riassumere.

## Glossario

### Caratteristiche e abilità

| Inglese | Italiano |
|---|---|
| Strength, Dexterity, Constitution | Forza, Destrezza, Costituzione |
| Intelligence, Wisdom, Charisma | Intelligenza, Saggezza, Carisma |
| ability check / modifier / score | prova di caratteristica / modificatore / punteggio |
| Acrobatics, Animal Handling, Arcana, Athletics | Acrobazia, Addestrare animali, Arcano, Atletica |
| Deception, History, Insight, Intimidation | Inganno, Storia, Intuizione, Intimidire |
| Investigation, Medicine, Nature, Perception | Indagare, Medicina, Natura, Percezione |
| Performance, Persuasion, Religion | Intrattenere, Persuasione, Religione |
| Sleight of Hand, Stealth, Survival | Rapidità di mano, Furtività, Sopravvivenza |
| proficiency / Proficiency Bonus / Expertise | competenza / bonus di competenza / maestria |

### Tiri e combattimento

| Inglese | Italiano |
|---|---|
| D20 Test | prova del d20 |
| attack roll / saving throw / DC | tiro per colpire / tiro salvezza / CD |
| Advantage / Disadvantage | vantaggio / svantaggio |
| Hit Points / Temporary Hit Points / Hit Point Dice | punti ferita / punti ferita temporanei / dadi vita |
| Armor Class (AC) | Classe Armatura (CA) |
| Initiative / Speed | iniziativa / velocità |
| Action / Bonus Action / Reaction | azione / azione bonus / reazione |
| Attack, Dash, Disengage, Dodge, Help, Hide | Attacco, Scatto, Disimpegno, Schivata, Aiuto, Nascondersi |
| Influence, Magic, Ready, Search, Study, Utilize | Influenzare, Magia, Preparare, Cercare, Studiare, Usare |
| Opportunity Attack | attacco di opportunità |
| Critical Hit | colpo critico |
| melee / ranged / reach / range | in mischia / a distanza / portata / gittata |
| Unarmed Strike | colpo senz'armi |
| Cover, Half / Three-Quarters / Total | copertura, mezza / tre quarti / totale |
| Difficult Terrain | terreno difficile |
| Death Saving Throw | tiro salvezza contro la morte |
| Short Rest / Long Rest | riposo breve / riposo lungo |
| Heroic Inspiration | ispirazione eroica |
| Resistance / Vulnerability / Immunity | resistenza / vulnerabilità / immunità |
| Weapon Mastery (property) | maestria nelle armi (proprietà di maestria) |

### Condizioni

| Inglese | Italiano |
|---|---|
| Blinded, Charmed, Deafened | Accecato, Affascinato, Assordato |
| Exhaustion | Indebolimento |
| Frightened, Grappled, Incapacitated, Invisible | Spaventato, Afferrato, Incapacitato, Invisibile |
| Paralyzed, Petrified, Poisoned, Prone | Paralizzato, Pietrificato, Avvelenato, Prono |
| Restrained, Stunned, Unconscious | Trattenuto, Stordito, Privo di sensi |

### Danni

| Inglese | Italiano |
|---|---|
| Acid, Bludgeoning, Cold, Fire, Force | acido, contundenti, freddo, fuoco, forza |
| Lightning, Necrotic, Piercing, Poison | fulmine, necrotici, perforanti, veleno |
| Psychic, Radiant, Slashing, Thunder | psichici, radiosi, taglienti, tuono |

"3d6 Fire damage" = "3d6 danni da fuoco"; "2d8 Piercing damage" = "2d8 danni
perforanti".

### Magia

| Inglese | Italiano |
|---|---|
| spell / cantrip / spell slot / spellcasting | incantesimo / trucchetto / slot incantesimo / incantesimi (privilegio) |
| Casting Time / Range / Components / Duration | Tempo di lancio / Gittata / Componenti / Durata |
| Self / Touch / Instantaneous | incantatore / contatto / istantanea |
| Concentration / Ritual | concentrazione / rituale |
| Spellcasting Ability / Spellcasting Focus | caratteristica da incantatore / focus da incantatore |
| prepared spells | incantesimi preparati |
| Using a Higher-Level Spell Slot | Con uno slot di livello superiore |
| Cantrip Upgrade | Potenziamento del trucchetto |
| Abjuration, Conjuration, Divination, Enchantment | Abiurazione, Evocazione, Divinazione, Ammaliamento |
| Evocation, Illusion, Necromancy, Transmutation | Invocazione, Illusione, Necromanzia, Trasmutazione |
| Arcane Focus / Druidic Focus / Holy Symbol | focus arcano / focus druidico / simbolo sacro |
| Attunement | sintonia |
| spell attack / spell save DC | tiro per colpire con incantesimo / CD del tiro salvezza dei tuoi incantesimi |
| spellcasting ability modifier | modificatore della caratteristica da incantatore |
| Magic action | azione Magia |
| sphere / cube / cone / line / emanation (aree) | sfera di X metri di raggio / cubo di X metri / cono di X metri / linea lunga X e larga Y / emanazione di X metri |
| half as much damage on a success | se lo supera la metà di questi danni |

Intestazione di un incantesimo: `*Invocazione di 3° livello (Stregone, Mago)*`
oppure `*Trucchetto di invocazione (Mago)*`, poi **Tempo di lancio:**,
**Gittata:**, **Componenti:**, **Durata:**.

Attenzione: *Conjuration* è **Evocazione** e *Evocation* è **Invocazione**,
come nell'SRD 5.1 italiano.

### Creature

| Inglese | Italiano |
|---|---|
| Tiny, Small, Medium, Large, Huge, Gargantuan | Minuscola, Piccola, Media, Grande, Enorme, Mastodontica |
| Aberration, Beast, Celestial, Construct, Dragon | Aberrazione, Bestia, Celestiale, Costrutto, Drago |
| Elemental, Fey, Fiend, Giant, Humanoid | Elementale, Folletto, Immondo, Gigante, Umanoide |
| Monstrosity, Ooze, Plant, Undead | Mostruosità, Melma, Vegetale, Non morto |
| Challenge Rating (CR) / XP | Grado di Sfida (GS) / PE |
| Darkvision, Blindsight, Tremorsense, Truesight | scurovisione, vista cieca, percezione tellurica, vista pura |
| Passive Perception | Percezione passiva |
| Legendary Actions / Resistance | azioni leggendarie / resistenza leggendaria |
| Multiattack | Multiattacco |
| AC / HP / Speed / Senses / Languages | CA / PF / Velocità / Sensi / Linguaggi |
| Traits / Actions / Bonus Actions | Tratti / Azioni / Azioni bonus |
| Melee Attack Roll: ... Hit: | *Tiro per colpire in mischia:* ... *Colpito:* |
| Saving Throw / Failure / Success | *Tiro salvezza su X:* / *Fallimento:* / *Successo:* |
| Str Dex Con Int Wis Cha | For Des Cos Int Sag Car |

### Classi

| Inglese | Italiano |
|---|---|
| Barbarian, Bard, Cleric, Druid | Barbaro, Bardo, Chierico, Druido |
| Fighter, Monk, Paladin, Ranger | Guerriero, Monaco, Paladino, Ranger |
| Rogue, Sorcerer, Warlock, Wizard | Ladro, Stregone, Warlock, Mago |
| class feature / subclass / level | privilegio di classe / sottoclasse / livello |
| Ability Score Improvement | Aumento dei punteggi di caratteristica |
| Extra Attack / Epic Boon | Attacco extra / Dono epico |
| Fighting Style | Stile di combattimento |
| Eldritch Invocation / Metamagic | Supplica occulta / Metamagia |
| Pact Magic | Magia del patto |
| Rage, Unarmored Defense, Reckless Attack | Ira, Difesa senza armatura, Attacco irruento |
| Bardic Inspiration, Channel Divinity, Wild Shape | Ispirazione bardica, Incanalare divinità, Forma selvatica |
| Second Wind, Action Surge, Indomitable | Recuperare energie, Azione impetuosa, Indomito |
| Martial Arts, Focus Points, Stunning Strike | Arti marziali, punti concentrazione, Colpo stordente |
| Lay On Hands, Divine Smite, Aura of Protection | Imposizione delle mani, Punizione divina, Aura di protezione |
| Favored Enemy, Hunter's Mark | Nemico prescelto, Marchio del cacciatore |
| Sneak Attack, Cunning Action, Uncanny Dodge | Attacco furtivo, Azione scaltra, Schivata prodigiosa |
| Sorcery Points, Font of Magic | punti stregoneria, Fonte di magia |
| Spellbook, Arcane Recovery | libro degli incantesimi, Recupero arcano |

I titoli dei privilegi nel testo sono "#### Livello N: Nome" (classe) e
"### Livello N: Nome" (sottoclasse): da lì l'estrattore prende i privilegi
tradotti di "Aggiungi alla scheda", che devono coincidere per livello con
quelli inglesi.

### Origini e talenti

| Inglese | Italiano |
|---|---|
| Background / Species / Lineage / Legacy | background / specie / lignaggio / eredità |
| Acolyte, Criminal, Sage, Soldier | Accolito, Criminale, Sapiente, Soldato |
| Dragonborn, Dwarf, Elf, Gnome, Goliath | Dragonide, Nano, Elfo, Gnomo, Goliath |
| Halfling, Human, Orc, Tiefling | Halfling, Umano, Orco, Tiefling |
| Drow, High Elf, Wood Elf / Forest Gnome, Rock Gnome | Drow, Elfo alto, Elfo dei boschi / Gnomo delle foreste, Gnomo delle rocce |
| Origin / General / Fighting Style / Epic Boon Feat | Talento delle origini / generale / Stile di combattimento / Dono epico |
| Prerequisite / Repeatable | Prerequisito / Ripetibile |
| Alert, Magic Initiate, Savage Attacker, Skilled | Allerta, Iniziato alla magia, Attaccante selvaggio, Abile |
| Ability Score Improvement, Grappler | Aumento dei punteggi di caratteristica, Lottatore |
| Archery, Defense, Great Weapon Fighting, Two-Weapon Fighting | Tiro, Difesa, Combattere con armi possenti, Combattere con due armi |
| Boon of ... | Dono della prodezza in combattimento, del viaggio dimensionale, del fato, dell'offensiva irresistibile, del richiamo degli incantesimi, dello spirito notturno, della vista pura |

Altezze delle specie: un piede = 30 cm (circa 5–7 piedi = circa 1,5–2,1 metri).

### Equipaggiamento e monete

| Inglese | Italiano |
|---|---|
| CP, SP, EP, GP, PP | MR, MA, ME, MO, MP |
| Simple / Martial weapons | armi semplici / da guerra |
| Light / Medium / Heavy armor, Shield | armatura leggera / media / pesante, scudo |
| Finesse, Heavy, Light, Loading, Range, Reach | accurata, pesante, leggera, ricarica, gittata, portata |
| Thrown, Two-Handed, Versatile, Ammunition | da lancio, a due mani, versatile, munizioni |
| Mastery: Cleave, Graze, Nick, Push | Maestria: Fendere, Sfiorare, Intaccare, Spingere |
| Sap, Slow, Topple, Vex | Fiaccare, Rallentare, Rovesciare, Irritare |
| Bludgeoning, Piercing, Slashing | contundenti, perforanti, taglienti |
| Arrow, Bolt, Bullet, Needle | freccia, quadrello, proiettile, ago |
| Adventuring Gear / Artisan's Tools / Other Tools | equipaggiamento da avventura / strumenti da artigiano / altri strumenti |
| Cost / Weight / Ability / Utilize / Craft / Variants | Costo / Peso / Caratteristica / Usare / Creare / Varianti |
| Explorer's, Dungeoneer's, Burglar's, Priest's Pack | dotazione da esploratore, da speleologo, da scassinatore, da sacerdote |

Nelle tabelle le proprietà delle armi hanno l'iniziale maiuscola, come nomi:
«Accurata, Leggera, Lancio (gittata 6/18)». Pesi: 1 lb = 0,5 kg; capacità:
1 piede cubo = 30 litri, 1 gallone = 4 litri, 1 pinta = 0,5 litri, 1 oncia =
30 millilitri. Costi: virgola delle migliaia inglese → punto (1.500 MO).

### Oggetti magici

| Inglese | Italiano |
|---|---|
| Wondrous Item, Armor, Weapon, Potion, Ring, Rod, Scroll, Staff, Wand | oggetto meraviglioso, armatura, arma, pozione, anello, verga, pergamena, bastone, bacchetta |
| Common, Uncommon, Rare, Very Rare, Legendary, Artifact | comune, non comune, raro, molto raro, leggendario, artefatto (concordati col genere) |
| Requires Attunement (by a Wizard) | richiede sintonia (da parte di un mago) |
| Regaining Charges / Charge Cost | Recuperare le cariche / Costo in cariche |
| Retributive Strike, Curse | Colpo di ritorsione, Maledizione |
| Bag of Holding, Handy Haversack, Portable Hole | Borsa conservante, Zaino pratico, Buco portatile |
| Spell Scroll, Potion of Healing, Sphere of Annihilation | Pergamena magica, Pozione di guarigione, Sfera dell'annientamento |
| Sending Stones, Sovereign Glue, Universal Solvent | Pietre dei messaggi, Colla suprema, Solvente universale |
| Mysterious Deck, Vorpal Sword, Staff of the Magi | Mazzo misterioso, Spada vorpal, Bastone dei magi |

La riga di tipo e rarità in corsivo apre ogni voce ed è anche la nota della
scheda: «Oggetto meraviglioso, raro (richiede sintonia da parte di un mago)».
Gli incantesimi citati nelle tabelle hanno il nome italiano dell'incantesimo.
Le dosi da un'oncia diventano «dosi da 30 grammi» (o 30 millilitri per i
liquidi); 0 °F = −18 °C.

### Mostri

| Inglese | Italiano |
|---|---|
| Size Type (Tag), Alignment | *Tipo Taglia (etichetta), allineamento*: «Folletto Piccolo (goblinoide), caotico neutrale» |
| Initiative / Skills / Gear | Iniziativa / Abilità / Equipaggiamento |
| Vulnerabilities / Resistances / Immunities | Vulnerabilità / Resistenze / Immunità |
| CR 1/4 (XP 50; PB +2) | GS 1/4 (PE 50; BC +2) |
| Reactions / Legendary Action Uses: 3 (4 in Lair) | Reazioni / Usi delle azioni leggendarie: 3 (4 nella tana) |
| Trigger / Response | *Innesco:* / *Risposta:* |
| First Failure / Failure or Success / Hit or Miss | *Primo fallimento:* / *Fallimento o successo:* / *Colpito o mancato:* |
| Recharge 5–6 / 3/Day / 1/Day Each / At Will | Ricarica 5–6 / 3/giorno / 1/giorno ciascuno / A volontà |
| Bloodied / Emanation / Swallowed | Sanguinante / emanazione / inghiottito |
| Multiattack, Bite, Claw, Rend, Pack Tactics | Multiattacco, Morso, Artiglio, Squartare, Tattiche del branco |
| Telepathy 120 ft. | telepatia 36 m |

Nel testo il mostro si chiama con il suo nome e l'articolo («il drago»,
«l'orsogufo», «la megera»), e aggettivi e participi concordano con il genere
del nome («viene colpita», «se stesso»). Le distanze sono in metri (5 piedi =
1,5 m); «portata 1,5 m» e «gittata 24/96 m» negli attacchi.
