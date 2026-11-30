# LANtern

LANtern ist eine lokal betriebene Webapp für LAN-Partys. Features, Versionen und Abnahmen stehen im [Produktplan](LANtern-Produktplan.md). Die Implementierung folgt dem [Arbeitsplan](LANtern-Arbeitsplan.md). Die [Entwicklungsregeln](AGENTS.md) beschreiben die Zuständigkeiten von Frontend, Fachlogik und Backend.

## Harness starten

Mit Node.js 24 und npm lässt sich der Harness im Projektverzeichnis ausführen.

```sh
npm ci
npm run check:harness
```

Der Harness läuft nach der Installation lokal. Er prüft den Code mit ESLint und testet seine Regeln an kleinen, temporären TypeScript-Projekten. Dabei müssen gültige Modulimporte bestehen und ein Serverimport aus der UI, ein Importzyklus, ein Typfehler und ein bedingt aufgerufener React-Hook auffallen.

| Entwicklungsstand | Befehl | Was er prüft |
| --- | --- | --- |
| Jetzt, auch ohne App | `npm run check:harness` | Linting und ausführbare Selbsttests der Konfiguration |
| Ab dem ersten Anwendungscode in `0.1-01` | `npm run typecheck` und `npm run check:architecture` | Strikte TypeScript-Prüfung und Abhängigkeiten unter `src/` |
| Mit den Unit-Tests aus der Basisphase | `npm run check` | Harness, Typen, Architektur und fachliche Unit-Tests |
| Mit Testdatenbank und Produktionsbuild | `npm run check:full` | Zusätzlich Integrationstests und Build |

Der Build-Befehl entsteht in `0.1-01`. In `0.1-04` bindet Astra die tatsächlichen Testläufe als `test:unit` und `test:integration` in die vorhandene package.json ein. Fehlende Skripte oder fehlgeschlagene Prüfungen beenden den jeweiligen Sammelbefehl mit einem Fehler. Die LAN-Abnahmen sind als eigene Schritte im Arbeitsplan aufgeführt.
