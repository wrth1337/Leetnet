# LANtern – Projektbasis

## Idee und Name
- Webapp für LAN-Partys: Chat, Downloads, Ankündigungen, Support und Nutzerverwaltung
- **Name:** LANtern – Wortspiel aus **LAN + lantern** („Laterne“)
- Claim-Idee: **„Alles für eure LAN an einem Ort.“**

## Frontend und Design
- **React + Next.js + TypeScript**
- Gemeinsame Komponenten, aber austauschbare Skins:
  - **Modern Skin**
  - **Classic/Oldschool Skin** auf Basis von `cs16.css`
- Theme-Wechsel über zentrale CSS-Variablen; keine fest codierten Farben in Komponenten

## Architektur und Betrieb
- **PostgreSQL** als zentrale Datenbank
- Selbst gehostet im LAN, Betrieb über **Docker Compose**
- Vorgesehene Dienste:
  - Next.js-Webapp
  - Socket.IO-Realtime-Chat
  - PostgreSQL
  - Reverse Proxy für HTTPS
  - Persistentes Datei-Volume
- App soll im LAN auch ohne Internet funktionieren; keine Laufzeit-Abhängigkeit von externen Diensten
- Zielgröße zunächst etwa **50–100 Nutzer**; bei großen Downloads sind eher LAN-Bandbreite und Festplatte relevant als die Datenbank

## TeamSpeak 3
- Backend fragt den TeamSpeak-Server über **ServerQuery** ab
- Mögliche Informationen: Erreichbarkeit/Status und aktuelle Nutzerzahl
- ServerQuery-Zugangsdaten bleiben serverseitig; keine direkten Abfragen aus dem Browser
- Status serverseitig periodisch abfragen und zwischenspeichern

## Dateien
- Datei-Metadaten in PostgreSQL, zum Beispiel:
  - Name, Kategorie, Upload-Zeit, Uploader, Größe, Speicherkennung
- Dateiinhalt auf Server-Disk oder NAS in einem persistenten Docker-Volume
- Downloads über HTTPS; Berechtigungen bei jeder Anfrage serverseitig prüfen
- Datei wird nicht allein durch eine erratbare URL zugänglich
- Datenbank und Datei-Volume gemeinsam sichern

## Chat
- **Socket.IO** für Live-Nachrichten und Chat-Status
- PostgreSQL ist die dauerhafte Quelle für Chatnachrichten; Socket.IO ist nur für Live-Zustellung
- Beim Öffnen eines Chats zunächst etwa **20 letzte Nachrichten** laden
- Ältere Nachrichten bei Bedarf per Cursor/Pagination nachladen und oben anfügen
- Nachricht vor dem Live-Versand serverseitig prüfen und in PostgreSQL speichern
- Bei Wiederverbindung verpasste Nachrichten aus PostgreSQL nachladen
- 1:1-Chats und von Admins erstellte Chaträume
- Socket.IO-Rooms sind Verteiler, keine Berechtigungsdatenbank

## Benutzer, Gruppen und Rechte
- Benutzer und Gruppen in PostgreSQL
- Rechte aus einer fest definierten Liste, zum Beispiel:
  - `party.settings.update`
  - `users.manage`
  - `files.upload`
  - `files.delete`
  - `chat.rooms.create`
  - `chat.rooms.manage`
- Rollen wie **Teilnehmer**, **Moderator** und **Admin**
- Eigene Rollen können später aus bekannten Berechtigungen zusammengestellt werden
- Rechte haben einen klaren Geltungsbereich:
  - global für die App
  - für eine Dateikategorie
  - für einen Chatraum
- Gruppen können Zugriff auf Dateikategorien oder Chaträume erhalten
- Dateien erben zunächst die Rechte ihrer Kategorie
- Einzelrechte und Ausnahmen für einzelne Dateien können später ergänzt werden
- Backend prüft Berechtigungen bei jeder geschützten Aktion; Frontend-Ausblenden ist keine Sicherheitsprüfung
- Standardmäßig Zugriff verweigern, wenn keine passende Berechtigung besteht

## Versteckte/Admin-Chaträume
- Admin-Raum kann nur für eine Gruppe wie **Admins** sichtbar sein
- Nicht berechtigte Nutzer sehen den Raum nicht in der Raumliste
- Auch Verlauf, Suche, Benachrichtigungen und Socket.IO-Beitritt serverseitig schützen

## HTTP / HTTPS
- Entwicklung lokal zunächst über HTTP, etwa `localhost`
- Vor dem Einsatz in der LAN-Party HTTPS testen
- Für internes HTTPS ein Zertifikat verwenden, dem die Geräte vertrauen
- HTTP ist in einem geschlossenen LAN möglich, schützt aber Logins, Cookies und Nachrichten nicht vor Mitlesen im Netzwerk

## Noch zu entscheiden
- Welche Standardrollen gibt es zum Start?
- Welche Gruppen und Dateikategorien werden benötigt?
- Sollen Chaträume Gruppen zugeordnet oder Nutzer einzeln hinzugefügt werden?
- Wie soll das interne HTTPS-Zertifikat bereitgestellt werden?
- Welche konkreten Upload-Limits und Dateitypen sind erlaubt?
