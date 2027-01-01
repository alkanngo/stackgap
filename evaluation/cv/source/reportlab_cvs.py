"""Draws three CVs with reportlab. Everyone and everything here is invented."""

from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    FrameBreak,
    ListFlowable,
    PageTemplate,
    Paragraph,
    Spacer,
)
from reportlab import rl_config

OUT = Path(__file__).resolve().parent.parent / "pdf"
WIDTH, HEIGHT = A4

rl_config.invariant = 1

FONTS = "/usr/share/fonts/truetype"
for name, file in [
    ("Carlito", "crosextra/Carlito-Regular.ttf"),
    ("Carlito-Bold", "crosextra/Carlito-Bold.ttf"),
    ("DejaVu", "dejavu/DejaVuSans.ttf"),
    ("DejaVu-Bold", "dejavu/DejaVuSans-Bold.ttf"),
    ("Liberation", "liberation/LiberationSans-Regular.ttf"),
    ("Liberation-Bold", "liberation/LiberationSans-Bold.ttf"),
]:
    pdfmetrics.registerFont(TTFont(name, f"{FONTS}/{file}"))
for family in ("Carlito", "DejaVu", "Liberation"):
    pdfmetrics.registerFontFamily(
        family, normal=family, bold=f"{family}-Bold", italic=family, boldItalic=f"{family}-Bold"
    )
# Without this the canvas would name Helvetica, which it does not embed.
rl_config.canvas_basefontname = "Carlito"


def styles(font, size, accent, heading_color=None):
    base = ParagraphStyle("body", fontName=font, fontSize=size, leading=size * 1.38, spaceAfter=3)
    return {
        "name": ParagraphStyle("name", base, fontName=f"{font}-Bold", fontSize=22, leading=26),
        "role": ParagraphStyle("role", base, fontSize=size + 2, textColor=HexColor(accent)),
        "h": ParagraphStyle(
            "h",
            base,
            fontName=f"{font}-Bold",
            fontSize=size + 1.5,
            textColor=HexColor(heading_color or accent),
            spaceBefore=9,
            spaceAfter=4,
        ),
        "job": ParagraphStyle("job", base, fontName=f"{font}-Bold", spaceBefore=5, spaceAfter=1),
        "p": base,
        "small": ParagraphStyle("small", base, fontSize=size - 1.5, textColor=HexColor("#666666")),
    }


def flow(s, blocks, bullet="•"):
    story = []
    for kind, value in blocks:
        if kind == "bullets":
            items = [Paragraph(item, s["p"]) for item in value]
            story.append(
                ListFlowable(
                    items,
                    bulletType="bullet",
                    start=bullet,
                    leftIndent=11,
                    bulletFontName="DejaVu",
                    bulletFontSize=s["p"].fontSize - 2,
                )
            )
        elif kind == "gap":
            story.append(Spacer(1, value))
        elif kind == "frame":
            story.append(FrameBreak())
        else:
            story.append(Paragraph(value, s[kind]))
    return story


def footer(canvas, text):
    canvas.setFont("Carlito", 7.5)
    canvas.setFillColor(HexColor("#888888"))
    canvas.drawRightString(WIDTH - 12 * mm, 7 * mm, text)


def cv03():
    """Swedish tester: a narrow skills column to the left of the experience."""
    left = Frame(0, 12 * mm, 66 * mm, HEIGHT - 20 * mm, leftPadding=8 * mm, rightPadding=5 * mm)
    right = Frame(
        66 * mm, 12 * mm, WIDTH - 66 * mm, HEIGHT - 20 * mm, leftPadding=8 * mm, rightPadding=12 * mm
    )

    def page(canvas, doc):
        canvas.saveState()
        canvas.setFillColor(HexColor("#eef1f4"))
        canvas.rect(0, 0, 66 * mm, HEIGHT, stroke=0, fill=1)
        footer(canvas, "Påhittat CV, gjort för test")
        canvas.restoreState()

    doc = BaseDocTemplate(str(OUT / "cv-03.pdf"), pagesize=A4, initialFontName="Carlito")
    doc.addPageTemplates([PageTemplate("p", [left, right], onPage=page)])
    s = styles("Carlito", 10.5, "#14506e")
    side = [
        ("h", "Kontakt"),
        ("p", "sam.fingersson@example.com"),
        ("p", "070-174 06 23"),
        ("p", "Låtsasallén 12, Testköping"),
        ("h", "Testning"),
        ("p", "Testautomatisering<br/>Selenium WebDriver<br/>Playwright<br/>Postman / Newman<br/>JMeter (prestanda)<br/>Cucumber (BDD)"),
        ("h", "Programmering"),
        ("p", "C#, .NET<br/>JavaScript<br/>SQL"),
        ("h", "Verktyg"),
        ("p", "Azure DevOps<br/>Jira, Xray<br/>Git<br/>TestRail"),
        ("h", "Certifikat"),
        ("p", "ISTQB Foundation (2019)<br/>ISTQB Agile Tester (2021)"),
        ("h", "Språk"),
        ("p", "Svenska – modersmål<br/>Engelska – mycket god<br/>Finska – god"),
        ("frame", None),
    ]
    main = [
        ("name", "Sam Fingersson"),
        ("role", "Testare och testledare"),
        ("gap", 6),
        ("p", "Sju år som testare, de senaste tre som testledare. Jag tycker att kvalitet är hela teamets ansvar och att en testares viktigaste arbete ofta görs innan någon har skrivit en rad kod, när kraven fortfarande går att fråga om."),
        ("h", "Erfarenhet"),
        ("job", "Testledare, Attrappförsäkringar AB · 2023 – nu"),
        ("bullets", [
            "Planerar och följer upp testningen för två utvecklingsteam som bygger kundportalen för skadeanmälan.",
            "Byggde om regressionstesterna från manuella testfall i Excel till automatiska tester med Playwright som körs i pipelinen i Azure DevOps varje natt.",
            "Införde utforskande testsessioner inför varje release och ett gemensamt sätt att rapportera buggar.",
            "Kontrollerar tillgängligheten mot WCAG innan nya sidor släpps.",
        ]),
        ("job", "Testautomatiserare, Skenbolaget Handel · 2020 – 2023"),
        ("bullets", [
            "Skrev UI-tester i C# med Selenium och NUnit för e-handelsplattformen.",
            "API-tester i Postman mot ett trettiotal REST-tjänster, och lasttester med JMeter inför julhandeln.",
            "Verifierade data direkt i SQL Server när gränssnittet sa en sak och ordern en annan.",
        ]),
        ("job", "Testare, Mockup Mobile Studios · 2018 – 2020"),
        ("bullets", [
            "Manuell testning av appar för iOS och Android på en hylla full av telefoner.",
            "Skrev de första automatiska testerna med Appium.",
        ]),
        ("h", "Utbildning"),
        ("p", "Mjukvarutestare, yrkeshögskola 2016 – 2018.<br/>Fristående kurs i Java-programmering, 7,5 hp, 2019."),
        ("h", "Fritid"),
        ("p", "Orientering, korsord och att vara domare i ungdomsfotboll."),
        ("small", "Referenser lämnas på begäran. Jag samtycker till att mina uppgifter behandlas i denna rekrytering."),
    ]
    doc.build(flow(s, side) + flow(s, main))


def cv07():
    """English mobile developer: letter-spaced headings, icons before the contact details."""
    frame = Frame(18 * mm, 14 * mm, WIDTH - 36 * mm, HEIGHT - 28 * mm)

    def page(canvas, doc):
        canvas.saveState()
        canvas.setFillColor(HexColor("#c2410c"))
        canvas.rect(0, HEIGHT - 5 * mm, WIDTH, 5 * mm, stroke=0, fill=1)
        footer(canvas, "Fictional CV, made for testing")
        canvas.restoreState()

    doc = BaseDocTemplate(str(OUT / "cv-07.pdf"), pagesize=A4, initialFontName="Carlito")
    doc.addPageTemplates([PageTemplate("p", [frame], onPage=page)])
    s = styles("DejaVu", 9, "#c2410c")

    def heading(text):
        return ("h", text.upper())

    s["h"].fontSize = 10
    blocks = [
        ("name", "Jules Mockridge"),
        ("role", "Mobile developer — iOS &amp; Android"),
        ("gap", 4),
        ("p", "✉ jules.mockridge@example.org &nbsp;&nbsp; ☎ (503) 555-0187 &nbsp;&nbsp; ⌂ 900 Pretend Street, Faketon<br/>⌨ github.com/jmockridge-sample"),
        heading("About"),
        ("p", "Six years of shipping apps that people actually keep on their phones. Started native on Android, moved to Swift, and for the last couple of years I have also built cross-platform with Flutter when it is the right trade."),
        heading("Toolbox"),
        ("bullets", [
            "<b>iOS:</b> Swift, SwiftUI, UIKit, Combine, XCTest",
            "<b>Android:</b> Kotlin, Jetpack Compose, coroutines, Room",
            "<b>Cross-platform:</b> Flutter (Dart), a bit of React Native",
            "<b>Back end when needed:</b> Node.js, Firebase, GraphQL",
            "<b>Process:</b> Git, Fastlane, Bitrise, CI/CD, Figma handoff, Kanban",
        ]),
        heading("Work"),
        ("job", "✦ Lead mobile developer · Lorem Fitness Labs · 2023 – today"),
        ("bullets", [
            "Rebuilt the training app in SwiftUI and Jetpack Compose with a shared design system; crash-free sessions rose from 98.1% to 99.8%.",
            "Added offline sync for workouts so that the app works in basement gyms.",
            "Own the release train: TestFlight, Play Console, staged rollouts and the occasional hotfix.",
        ]),
        ("job", "✦ Mobile developer · Nimbus Pretend Transit · 2020 – 2023"),
        ("bullets", [
            "Native Android ticketing app in Kotlin (migrated from Java), with Bluetooth validation on board.",
            "Worked with the backend team on a GraphQL gateway so that the apps could stop making eleven calls to show one screen.",
        ]),
        ("job", "✦ Junior developer · Placeholder Agency · 2019 – 2020"),
        ("bullets", [
            "Client apps in Ionic and a couple of WordPress sites.",
        ]),
        heading("Study"),
        ("p", "B.S. in Software Engineering, Faketon State University, 2019. Senior project: an augmented-reality campus map built in Unity with C#."),
        heading("Beyond code"),
        ("p", "Speaker at a local mobile meetup, amateur ceramics, two cats. English (native), Portuguese (intermediate)."),
    ]
    story = []
    for item in blocks:
        if item[0] == "h":
            story.append(SpacedHeading(item[1], s["h"]))
        else:
            story += flow(s, [item], bullet="▸")
    doc.build(story)


class SpacedHeading(Spacer):
    """Letter spacing through the character space, so each word stays a word in the file."""

    def __init__(self, text, style):
        super().__init__(1, style.fontSize + 16)
        self.text, self.style = text, style

    def draw(self):
        t = self.canv.beginText(0, 5)
        t.setFont(self.style.fontName, self.style.fontSize)
        t.setFillColor(self.style.textColor)
        t.setCharSpace(3.2)
        t.textOut(self.text)
        t.setCharSpace(0)
        self.canv.drawText(t)


def cv11():
    """Swedish junior, fresh from school: skills as comma lines."""
    frame = Frame(22 * mm, 16 * mm, WIDTH - 44 * mm, HEIGHT - 32 * mm)

    def page(canvas, doc):
        canvas.saveState()
        footer(canvas, "Påhittat CV, gjort för test")
        canvas.restoreState()

    doc = BaseDocTemplate(str(OUT / "cv-11.pdf"), pagesize=A4, initialFontName="Carlito")
    doc.addPageTemplates([PageTemplate("p", [frame], onPage=page)])
    s = styles("Liberation", 10, "#4d7c0f")
    blocks = [
        ("name", "Noor Testström"),
        ("role", "Nyutexaminerad fullstackutvecklare"),
        ("p", "noor.teststrom@example.se · 070-174 06 76 · Fiktivstigen 3, Exempelby · github.com/noor-testar"),
        ("h", "Profil"),
        ("p", "Jag tog examen i juni och söker mitt första riktiga utvecklarjobb. Innan utbildningen jobbade jag fyra år i butik, så jag är van vid kunder, stress och att fråga när jag inte förstår. Jag lär mig snabbt och vill gärna ha kollegor som säger ifrån om min kod kan bli bättre."),
        ("h", "Tekniska kunskaper"),
        ("p", "JavaScript, TypeScript, React, Node.js, Express, HTML, CSS, Bootstrap, Java, Spring Boot, MySQL, MongoDB, Git, GitHub, Docker (grunderna), REST-API:er, Figma, Scrum"),
        ("h", "Utbildning"),
        ("job", "Systemutvecklare Java och JavaScript, 400 yh-poäng · Exempelbyns yrkeshögskola · 2025 – 2027"),
        ("p", "Kurser: objektorienterad programmering, databaser och SQL, frontendramverk, backendutveckling, agila arbetssätt, testdriven utveckling, molntjänster (en introduktion till AWS) och två LIA-perioder."),
        ("job", "Samhällsvetenskapsprogrammet · Exempelgymnasiet · 2016 – 2019"),
        ("h", "Praktik och projekt"),
        ("job", "LIA, Lorem Webb AB · 20 veckor, 2026 – 2027"),
        ("bullets", [
            "Byggde ett internt bokningsverktyg för konferensrum i React och Express, med inloggning och en MySQL-databas.",
            "Rättade buggar i en kunds webbshop och skrev mina första tester i Jest.",
        ]),
        ("job", "Examensarbete · Receptbanken"),
        ("bullets", [
            "En webbapp i grupp om tre där man sparar recept och får en inköpslista. Next.js och MongoDB, driftsatt på Vercel.",
        ]),
        ("job", "Eget projekt · Väderbot"),
        ("bullets", [
            "Liten bot i Python som varnar min odlingsförening för nattfrost.",
        ]),
        ("h", "Arbetslivserfarenhet"),
        ("job", "Butiksbiträde och kassaansvarig, Skenlivs Matmarknad · 2019 – 2025"),
        ("p", "Kassa, inventering, schemaläggning av extrapersonal och upplärning av nyanställda."),
        ("h", "Övrigt"),
        ("p", "Svenska, arabiska och engelska. B-körkort. Jag spelar gärna brädspel, tränar thaiboxning och är kassör i en kulturförening."),
        ("p", "Referenser: min LIA-handledare och min tidigare butikschef, kontaktuppgifter lämnas på begäran."),
    ]
    doc.build(flow(s, blocks))


cv03()
cv07()
cv11()
