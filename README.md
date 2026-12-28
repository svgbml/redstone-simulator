# Redstone Simulator

Bouw een redstoneschakeling van Minecraft in je browser en zie per tik wat er gebeurt, zonder het spel te openen.

*English: build Minecraft redstone circuits in your browser and watch them tick by tick. Use the English button at the top right.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Een XOR-schakeling met signaalsterktes, het schuine beeld en het tijddiagram" width="1200"></picture>
<!-- screenshots:end -->

## Gebruiken

1. Download `Redstone-Simulator.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Zet hendel A om, kies een ander voorbeeld of klik op *Leegmaken* en bouw zelf.

Installeren is niet nodig.

## Wat het kan

- Bouwen in lagen, met redstone, fakkels, versterkers, vergelijkers, hendels, knoppen, lampen, observeerders, vaten, redstoneblokken, doelwitten, steen en glas
- Afspelen op de snelheid van het spel, trager, sneller of tik voor tik
- Uitleg per blok: hoe sterk is het signaal, en waarom reageert dit blok wel of niet
- Een tijddiagram van hendels, knoppen, lampen en elk ander blok dat je kiest
- Een waarheidstabel tot en met 6 hendels, die meldt of de schakeling een geheugen heeft of nooit stil wordt
- `.schem` en `.litematic` openen, en opslaan als `.schem` voor WorldEdit en Litematica
- 12 voorbeelden, van een NOT-poort tot een cijferslot en een doorbrandende fakkel

## Internet en updates

Je schakelingen blijven op je eigen computer. Het gedownloade programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Waar je op moet letten

- De regels zijn die van Java Edition. Bedrock werkt op punten anders.
- Zuigers, trechters, deuren, rails en andere bewegende delen doen niets. In een geopend bestand blijven ze staan en meldt het programma hoeveel het er zijn.
- Het programma rekent in redstonetikken van 0,1 seconde. Trucs met 0-tick of 1 gametick kloppen niet.
- In het spel kan de volgorde van updates afhangen van de plek in de wereld. Zulke schakelingen kunnen zich daar anders gedragen.

## Waarop het is getest

- Elke regel uit de lijst hieronder heeft een eigen test: signaalverlies, richting van redstone, glas en steen, vertraging, vergrendelen, vergelijken en aftrekken, doorbranden, lampen, knoppen en observeerders.
- In 600 willekeurige schakelingen klopt elk blok met zijn ingangen zodra alles stil is.
- Het Python-pakket [litemapy](https://pypi.org/project/litemapy/) las vier opgeslagen `.schem`-bestanden, en de `.litematic`-bestanden die het daarvan maakte kwamen hier gelijk terug.
- De bediening is getest in Chromium. Niet getest: Firefox, Safari, plakken in een echte Minecraft-wereld en een vergelijking met het spel zelf.

## Bronnen

Minecraft Wiki: [Redstone mechanics](https://minecraft.wiki/w/Redstone_mechanics), [Redstone Dust](https://minecraft.wiki/w/Redstone_Dust), [Redstone Repeater](https://minecraft.wiki/w/Redstone_Repeater), [Redstone Comparator](https://minecraft.wiki/w/Redstone_Comparator), [Redstone Torch](https://minecraft.wiki/w/Redstone_Torch), [Redstone Lamp](https://minecraft.wiki/w/Redstone_Lamp), [Button](https://minecraft.wiki/w/Button) en [Observer](https://minecraft.wiki/w/Observer). De regels voor de vorm van redstone zijn nagekeken in de broncode van [MCHPRS](https://github.com/MCHPR/MCHPRS) (MIT). Het bestandsformaat is [Sponge Schematic 2](https://github.com/SpongePowered/Schematic-Specification/blob/master/versions/schematic-2.md). Het lettertype is [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans) (SIL Open Font License, zie `fonts/LICENSE`).

Bestaat al: [CraftMC](https://craftmc.net/tools/minecraft-redstone-circuit-designer) heeft een online ontwerper met meer blokken, waaronder zuigers, in twee lagen. Dit programma is een los bestand dat zonder internet werkt, met minstens 8 lagen, een waarheidstabel en een tijddiagram.

Geen officieel Minecraft-product. Niet goedgekeurd door of verbonden met Mojang of Microsoft. De tekeningen zijn zelf gemaakt.

## Voor ontwikkelaars

JavaScript in één HTML-bestand, omdat een simulator om op te klikken zo zonder installatie werkt. Er zijn geen dependencies. `engine.js` bevat de regels, `format.js` de bestanden, `examples.js` de voorbeelden, `art.js` de tekeningen en `app.js` de bediening. De bestanden die met `kit` beginnen komen uit [tool-starter](https://github.com/svgbml/tool-starter). `build.js` is uitgebreid, zodat het lettertype in het bestand komt.

```
node --test       # tests
node build.js     # maakt dist/Redstone-Simulator.html
node look.js      # bouwt een schakeling in een echte browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, schrijf `release-notes.md` en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt.
