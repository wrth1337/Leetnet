# LANtern – Projektbasis

## Idee und Name
- WebApp für Lan-Partys
    - Chat und co
- Name: LANtern. Zusammensetzung aus LAN + Lantern oder auch LAN und intern
- Claim: Eine zentrale Anlaufstelle für alle Teilnehmer einer Lan-Party - Alles an einem Ort

## Allgemeines
- WebApp wird schrittweise um Features erweitert.
    - Super Wichtig ist, dass die Basis am Anfang schon sehr sehr sauber ist und zulässt, dass man stetig neue Features hinzufügt
- Generell so alles lokal verfügbar sein - Online-Betrieb ist explizit NICHT vorgesehen
    - Berücksichtigen bei irgendwelchen Imports (Fonts z.b.)
    - Und auch beim ersten "Skin", bzw. dem erstmal Default-Aussehen: https://cs16.samke.me/

## Tech-Stack
- Später alles schön in Docker-Compose
- Frontend: React
- Backend: Gerne auswählen - vermutlich macht NextJS Sinn
- Datenbank: PSQL
- Sprache vom Front- und Backend sollte Typescript sein

- Besonders wichtig fürs Frontend!
    - Das ganze soll so konzipiert werden mit Komponenten, dass man theoretisch das CSS Zeug austauschen kann - Stichwort Skins/Themes

## Features
1. Benutzerverwaltung (Es gibt so gesehen Admins und Nutzer)
2. Rechteverwaltung (Muss gut durchdacht werden, damit später Features hinzugefügt werden können und entsprechend mit der Rechteverwaltung interagieren)
    - Auch Gruppen
3. Admin-Dashboard
4. Chat
    - 1:1 Chat - Also persönliche Chats
    - Chaträume - Hier auch schon Rechte relevant. Öffentliche Chaträume - Chaträume, wo nur manche Gruppen schreiben können, andere aber lesen - Chaträume, nur für bestimmte Gruppen (Admins können aber alle sehen)
    - Das ganze vermutlich per SocketIO
    - Aber auch persistenze Speicherung in PSQL von Nachrichten -> Öffnen von Chat lädt letzte 20 Nachrichten, nach oben scrollen lädt mehr
5. Beiträge
    - Nutzergruppen sollen Beiträge erstellen können (Ist quasi eine Berechtigung: Sowas wie "darf Beiträge verfassen")
    - Werden auf der "Homepage" angezeigt als Vorschau
    - Anwendungsfall: z.b. ein Beitrag übers Pizza bestellen, damit alle Bescheid wissen.
    - Beiträge haben dann quasi eine eigene Seite
    - Beiträge können auch oben in die NavBar hinzugefügt werden
        - Damit man z.b. auch einen Beitrag machen kann, wo vieles erklärt wird -> Netzwerk-Situation, Strom, usw
6. Dateien
    - Benutzergruppen können Dateien hochladen (Nicht jeder darf hochladen)
    - Datei-Metadaten werden in PSQL gespeichert
        - Name, Kategorie(?), Upload-Zeitstempel, Uploader, Größe, Speicherpfad
    - Dateiinhalt auf Server-Disk, oder NAS in einem persistenten Docker-Volume
    - Download über HTTP(S) -> Berechtigung zum Download muss auch erteilt und geprüft werden
    - Datei wird nicht allein durch URL zugänglich (weil erratbar)
7. TeamSpeak 3
    - Relativ einfaches Features
    - In den Einstellungen kann man die IP eines TeamSpeak 3 Servers hinterlegen (und was sonst noch benötigt wird)
    - Mögliche Informationen werden auf der Homepage angezeigt
        - Erreichbarkeit/Status
        - Aktuelle Nutzerzahl
        - IP-Adresse (ggf. auch direkt Join-Button, der TS3-Client beim Benutzer startet)
8. "Ankündigungen"
    - Stehen auf der Homepage vorne
    - Unsicher, ob nötig
9. Benachrichtigungen
    - Ich stelle mir eine Glocke, oder was auch immer vor in der Navbar
    - Ungelesene Nachrichten
    - Ankündigungen