# Melding

Alle meldingen lopen via `toonMelding()` uit `public/js/shared/melding.js`: toasts (`.ht-toast`, soorten `--info`, `--fout`, `--succes` of teamschijf) in het aria-live-gebied `.ht-meldingen` bovenaan, met sluitkruisje van 48px en optionele actieknop (`.ht-toast__actie`). Ze sluiten vanzelf na 30 s (leiding kan dit aanpassen); de timer pauzeert bij hover of focus. Banners (`.ht-banner`) staan in de pagina voor scherm-, verbindings- en bevestigingsberichten. Toasts schuiven in (280ms), niet bij reduced motion.
