# RiftHelper

## LinkQueue / LFG

La web abre primero el buscador LFG de League of Legends. El menú lateral lleva a las estadísticas de RiftHelper Web y el encabezado ofrece la descarga de la aplicación de escritorio.

Para habilitar el enlace de Discord, configura `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` y `DISCORD_REDIRECT_URI` en el entorno del servidor. Registra el callback correspondiente en Discord Developer Portal; en producción debe ser `https://rift-helper.com/auth/discord/callback`. En desarrollo, Vite usa `http://localhost:5173/auth/discord/callback` y reenvía `/auth` al backend local. Mantén las credenciales fuera del repositorio.

Las publicaciones LFG se guardan en `web/server/lfg_posts.json` por defecto. En un hosting con disco efímero se perderán al recrearse el servicio; configura `LFG_POSTS_FILE` en un volumen persistente para conservarlas.

Herramientas de estadísticas de **League of Legends**: un **bot de Discord** y una **página web** para consultar partidas, invocadores y maestrías en el servidor **EUW**.

## Estado

En desarrollo activo. Ambas piezas comparten cliente de la API de Riot y assets de DataDragon.

## Discord bot

Comandos para verificar y enlazar invocadores, consultar el perfil y las maestrías de campeones dentro de Discord.

## Web

Buscador de invocadores al estilo op.gg con tema neon:

- Perfil con rango (color por tier), nivel, icono y winrate.
- Últimas 20 partidas con el detalle de los **10 jugadores**: runas, build, oro, farm, daño, visión, KDA y nivel final.
- Por partida: pestaña **General** (tablero de equipos), **Métricas** (curvas de oro, daño, XP y CS por minuto) y **Build** (habilidades Q/W/E/R y orden de habilidades del timeline).
- Pestaña **En vivo**: si el invocador está en partida, un punto verde lo indica en el perfil y se muestran los 10 jugadores con su campeón, hechizos de invocador, runas, la cola y los baneos.
- Enlaces compartibles: `/?name=Nombre&tag=1234`.

### Ejecutar la web

```powershell
# backend (FastAPI) en http://127.0.0.1:8000
cd web/server
poetry run python -m rifthelper.server

# frontend (desarrollo) en http://localhost:5173
cd web
npm install
npm run dev
```

## Estructura

```
bot/      bot de Discord (discord.py)
web/      web (React + Vite + FastAPI)
assets/   iconos servidos por la web (campeones, runas, ítems, rangos)
```

## Stack

- Python 3.12 · discord.py · FastAPI
- React 18 · Vite · recharts

## Aviso

RiftHelper no está afiliado a Riot Games. Los datos provienen de la API oficial de Riot y de DataDragon.


## Practice leaderboard

Challenge awards cumulative points per dodge according to its spawn rank. Iron through Challenger award 10, 14, 19, 25, 32, 40, 49, 59, 70 and 82 points respectively. Free practice does not submit scores. Runs are submitted on loss, restart or leaving practice. Pending runs retry when practice is reopened.

The desktop app detects the signed-in League client Riot ID (name and tag). On the web, or when the client is unavailable, enter the Riot ID manually. Scores are grouped by the case-insensitive Riot ID. Scores are reported by the client and are intended for a casual leaderboard.

The server stores scores in SQLite. Set `PRACTICE_LEADERBOARD_DB` to a file on a persistent disk in production, for example `/var/data/practice_leaderboard.sqlite3` on Render with a mounted persistent disk. Without persistent storage, scores can be lost when the service is replaced.
