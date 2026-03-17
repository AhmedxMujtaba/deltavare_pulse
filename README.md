# Deltavare Pulse

A self-hosted, real-time server monitoring dashboard built for the Deltavare internal stack. Runs on a bare-metal Ubuntu Server and displays live system metrics through a retro CRT-style web interface.

---

## Screenshots

<div align="center">

**Dashboard Overview**

<img width="1568" height="700" alt="image" src="https://github.com/user-attachments/assets/4b5ebb26-d48c-4fab-8d26-2f9ed16bc620" />


<br><br>

**Docker Containers & Top Processes**

<img width="1568" height="730" alt="image" src="https://github.com/user-attachments/assets/1ba7fb54-9dfd-4ae8-b545-76997c18bb58" />


<br><br>

**Real-time Graphs**

<img width="1568" height="617" alt="image" src="https://github.com/user-attachments/assets/be30a25f-0519-4baa-ab68-a30084229339" />


<br><br>

**Mobile View**

<img width="451" height="711" alt="image" src="https://github.com/user-attachments/assets/7b916e72-1faa-4f82-9d47-149004f5f38f" />


</div>

---

## Features

- **Live System Stats** — CPU temperature, RAM usage, CPU load, estimated power draw
- **Server Uptime Counter** — live ticker that survives reboots
- **Docker Container Monitor** — per-container CPU, RAM, and memory usage with visual bars
- **Top Processes** — top 10 processes by memory usage, live refresh
- **Real-time Graphs** — CPU load, CPU temp, RAM free, and estimated power over 1H / 6H / 24H
- **Session Energy Tracker** — calculates kWh consumed since last boot using TDP-based estimation
- **Lifetime Energy Tracker** — daily kWh ledger persisted across reboots with Daily / Weekly / Monthly bar charts
- **Report Export** — download full system report as PDF, CSV, JSON, or TXT
- **Auto Archive** — stats older than 30 days are compressed to `.gz` and purged from the database

---

## Stack

| Layer | Technology |
|---|---|
| OS | Ubuntu Server 22.04 Minimized |
| Runtime | Node.js |
| Framework | Express.js |
| Database | SQLite (better-sqlite3) |
| Process Manager | PM2 |
| Frontend | Vanilla JS + Chart.js |
| Containers | Docker (n8n, Evolution API, PostgreSQL) |

---

## Hardware

- **Machine:** HP Pro 3300 SFF
- **CPU:** Intel Core i3-2120 @ 3.30GHz
- **RAM:** 2GB DDR3
- **TDP:** 65W (used for power estimation)

---

## Project Structure

```
deltavare-pulse/
├── monitor.js        # Express API + data collection + energy tracker
├── index.html        # Frontend dashboard
├── package.json
├── seed.js           # One-time DB seeder for testing
├── archives/         # Compressed CSV archives (auto-generated)
└── database.db       # SQLite database (gitignored)
```

---

## API Endpoints

| Endpoint | Description |
|---|---|
| `GET /api/stats` | Latest single reading |
| `GET /api/history?hours=1` | Historical stats for given hours |
| `GET /api/energy` | Energy used since last boot |
| `GET /api/energy/lifetime` | All-time energy ledger + daily breakdown |
| `GET /api/boottime` | Server boot timestamp |
| `GET /api/docker` | Live Docker container stats |
| `GET /api/processes` | Top 10 processes by memory |

---

## Setup

### 1. Clone the repo
```bash
git clone git@github.com:AhmedxMujtaba/deltavare_pulse.git
cd deltavare_pulse
```

### 2. Install dependencies
```bash
npm install
```

### 3. Start with PM2
```bash
pm2 start monitor.js --name system-api
pm2 save
pm2 startup
```

### 4. Access the dashboard
```
http://<your-server-ip>:3000
```

---

## Energy Estimation

Power draw is estimated using the formula:

```
watts = IDLE_W + (cpu_load / 100) * (TDP - IDLE_W)
```

Where `IDLE_W = 10W` and `TDP = 65W`. These values are hardcoded for the HP Pro 3300 and can be adjusted in `monitor.js`.

---

## Timezone

All timestamps are stored and displayed in **PKT (Asia/Karachi, UTC+5)**.

---

## Part of Deltavare Stack

This dashboard monitors the following services running on the same machine:

- **n8n** — workflow automation (port 5678)
- **Evolution API** — WhatsApp gateway (port 8080)
- **PostgreSQL** — primary database (port 5432)

---

*Deltavare Solutions*
