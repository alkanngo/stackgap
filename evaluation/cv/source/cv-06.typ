// Påhittat CV, gjort för test.
#set document(title: "CV Bo Mönstersson", date: none)
#set page(paper: "a4", margin: (x: 24mm, y: 18mm),
  footer: align(right, text(7pt, fill: gray)[Påhittat CV, gjort för test]))
#set text(font: "Libertinus Serif", size: 10.5pt, lang: "sv")
#set par(justify: true)
#show heading.where(level: 1): it => align(center, block(below: 6pt)[#text(20pt)[#smallcaps(it.body)]])
#show heading.where(level: 2): it => block(above: 15pt, below: 8pt)[
  #text(12pt, weight: "bold", tracking: 0.6pt)[#smallcaps(it.body)] #v(-7pt) #line(length: 100%, stroke: 0.5pt)]
#let post(titel, tid) = block(above: 9pt, below: 6pt)[#strong(titel) #h(1fr) #emph(tid)]

= Bo Mönstersson
#align(center)[Civilingenjör, inbyggda system \
  bo.monstersson\@example.se · 070-174 06 88 · Provgatan 21, 000 00 Mönsterås Södra (påhittat)]

== Profil
Utvecklare av inbyggd mjukvara med tolv års erfarenhet från fordon och industri. Jag skriver helst C
nära hårdvaran, men har de senaste åren även arbetat en del i modern C++. Jag är noggrann med
felhantering, eftersom det är besvärligt att uppdatera något som sitter längst in i en maskin.

== Kompetens
#grid(columns: (36mm, 1fr), row-gutter: 6pt,
  smallcaps[Språk], [C (C99/C11), C++17, Python, assembler (ARM Cortex-M)],
  smallcaps[Realtid och OS], [FreeRTOS, Zephyr, inbyggd Linux med Yocto, bare metal],
  smallcaps[Gränssnitt], [CAN, LIN, SPI, I2C, UART, Modbus, Ethernet och TCP/IP],
  smallcaps[Verktyg], [Git, CMake, Jenkins, Lauterbach, oscilloskop och logikanalysator],
  smallcaps[Standarder], [MISRA C, ISO 26262, AUTOSAR Classic],
)

== Anställningar
#post[Senior utvecklare, Fiktronik AB][2021 – nu]
Styrenhet för elektriska arbetsmaskiner på en STM32 med FreeRTOS. Jag ansvarar för CAN-stacken och
bootloadern, har infört uppdatering över nätet med signerade avbilder och byggt en testrigg där
hårdvaran simuleras (HIL) och körs av Jenkins varje natt. Testskripten är skrivna i Python.

#post[Konsult, Låtsaskonsult Teknik][2017 – 2021]
Uppdrag hos fordonstillverkare och underleverantörer. Bland annat diagnostikfunktioner (UDS) i en
AUTOSAR-baserad styrenhet, verifiering med Vector CANoe och kravhantering i DOORS. Ett halvår med
modellbaserad utveckling i MATLAB/Simulink.

#post[Utvecklare, Testmätare Instrument AB][2014 – 2017]
Firmware till batteridrivna mätinstrument: strömsnåla lägen, drivrutiner för givare och ett enkelt
användargränssnitt på en liten skärm. Schemagranskning tillsammans med elektronikkonstruktörerna och
en del mönsterkortslayout i Altium.

== Utbildning
#post[Civilingenjör elektroteknik, Påhittade tekniska högskolan][2009 – 2014]
Inriktning inbyggda system. Kurser i reglerteknik, signalbehandling, digitalkonstruktion med VHDL
och realtidssystem. Examensarbete: schemaläggning av periodiska uppgifter på en flerkärnig
mikrokontroller.

== Kurser
Funktionssäkerhet enligt ISO 26262 (3 dagar, 2019). Säker C-programmering (2022). Skrivarkurs för
ingenjörer (2023).

== Övrigt
Svenska och engelska. Läser tyska på kvällstid. Reparerar gamla rörradioapparater, åker
långfärdsskridsko och är ledare i scoutkåren. Nyfiken på Rust, men har inte använt det i arbetet.
