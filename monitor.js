const os = require('os');
const express = require('express');
const cors = require('cors');
const si = require('systeminformation');
const Database = require('better-sqlite3');
const { execSync } = require('child_process');

const app = express();
app.use(express.static('/var/www/deltavare'));
app.use(cors());
const db = new Database('/var/www/deltavare/database.db');

db.exec("CREATE TABLE IF NOT EXISTS stats (id INTEGER PRIMARY KEY AUTOINCREMENT, temp TEXT, load TEXT, ram TEXT, time DATETIME DEFAULT CURRENT_TIMESTAMP)");

const port = 3000;
const TDP = 65;
const IDLE_W = 10;
const PKT_OFFSET = '+5 hours';

// Helper: get current PKT time string
function pktNow() {
    return new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().replace('T', ' ').substring(0, 19);
}

// Background Data Collection
async function collectAndSave() {
    try {
        const cpuTemp = await si.cpuTemperature();
        const mem = await si.mem();
        const currentLoad = await si.currentLoad();
        const insert = db.prepare('INSERT INTO stats (temp, load, ram, time) VALUES (?, ?, ?, ?)');
        insert.run(
            `${cpuTemp.main || '35'}`,
            `${currentLoad.currentLoad.toFixed(1)}`,
            `${(mem.available / 1024 / 1024).toFixed(0)}`,
            pktNow()
        );
    } catch (e) { console.error("DB Write Error:", e); }
}
setInterval(collectAndSave, 30000);

// Latest reading
app.get('/api/stats', (req, res) => {
    const row = db.prepare('SELECT * FROM stats ORDER BY id DESC LIMIT 1').get();
    res.json(row || { status: "No data" });
});

// History with hours param
app.get('/api/history', (req, res) => {
    const hours = parseFloat(req.query.hours) || 1;
    const cutoff = new Date(Date.now() + 5 * 60 * 60 * 1000 - hours * 3600000)
        .toISOString().replace('T', ' ').substring(0, 19);
    const rows = db.prepare(
        'SELECT * FROM stats WHERE time >= ? ORDER BY id ASC'
    ).all(cutoff);
    res.json(rows);
});

// Energy calculated from last reboot
const { execSync: execSyncBoot } = require('child_process');
let BOOT_TIME;
try {
    const bootStr = execSyncBoot("uptime -s").toString().trim();
    // uptime -s returns local time (PKT), convert to JS Date correctly
    BOOT_TIME = new Date(bootStr.replace(' ', 'T') + '+05:00');
    console.log('Boot time detected (PKT):', BOOT_TIME);
} catch (e) {
    BOOT_TIME = new Date(Date.now() - os.uptime() * 1000);
    console.warn('Could not read uptime -s, using fallback:', BOOT_TIME);
}

app.get('/api/energy', (req, res) => {
    try {
        // Convert boot time to PKT string for DB comparison
        const bootPKT = new Date(BOOT_TIME.getTime() + 0)
            .toISOString().replace('T', ' ').substring(0, 19);
        // Boot time is already in UTC internally, convert to PKT string
        const bootPKTStr = new Date(BOOT_TIME.getTime() + 5 * 60 * 60 * 1000)
            .toISOString().replace('T', ' ').substring(0, 19);

        const rows = db.prepare(
            "SELECT load, time FROM stats WHERE time >= ? ORDER BY id ASC"
        ).all(bootPKTStr);

        if (rows.length < 2) return res.json({ totalWh: 0, totalKwh: '0.000000', readings: rows.length, since: bootPKTStr });

        let totalWh = 0;
        for (let i = 1; i < rows.length; i++) {
            const prev = new Date(rows[i - 1].time.replace(' ', 'T'));
            const curr = new Date(rows[i].time.replace(' ', 'T'));
            const hoursElapsed = (curr - prev) / 3600000;
            if (hoursElapsed > 10 / 60) continue;
            const watts = IDLE_W + (parseFloat(rows[i].load) / 100) * (TDP - IDLE_W);
            totalWh += watts * hoursElapsed;
        }

        res.json({
            totalWh: totalWh.toFixed(4),
            totalKwh: (totalWh / 1000).toFixed(6),
            readings: rows.length,
            since: bootPKTStr,
            until: rows[rows.length - 1].time
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ==========================================
// EXTREME LIFETIME ENERGY TRACKER
// ==========================================

db.exec("CREATE TABLE IF NOT EXISTS energy_daily (date TEXT PRIMARY KEY, kwh REAL)");

function updateDailyEnergy() {
    try {
        // Use PKT date
        const today = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().split('T')[0];

        const rows = db.prepare("SELECT load, time FROM stats WHERE time LIKE ? ORDER BY id ASC").all(today + '%');
        if (rows.length < 2) return;

        let totalWh = 0;
        for (let i = 1; i < rows.length; i++) {
            const prev = new Date(rows[i - 1].time.replace(' ', 'T'));
            const curr = new Date(rows[i].time.replace(' ', 'T'));
            const hoursElapsed = (curr - prev) / 3600000;
            if (hoursElapsed > 10 / 60) continue;
            const watts = IDLE_W + (parseFloat(rows[i].load) / 100) * (TDP - IDLE_W);
            totalWh += watts * hoursElapsed;
        }

        const kwh = totalWh / 1000;
        db.prepare("INSERT OR REPLACE INTO energy_daily (date, kwh) VALUES (?, ?)").run(today, kwh);
    } catch (e) { console.error("Lifetime Energy Sync Error:", e); }
}

setInterval(updateDailyEnergy, 600000);
setTimeout(updateDailyEnergy, 5000);

app.get('/api/energy/lifetime', (req, res) => {
    try {
        updateDailyEnergy();
        const rows = db.prepare("SELECT * FROM energy_daily ORDER BY date DESC LIMIT 30").all().reverse();
        const total = db.prepare("SELECT SUM(kwh) as total FROM energy_daily").get();
        res.json({
            lifetime: total.total || 0,
            daily: rows
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Expose boot time to frontend
app.get('/api/boottime', (req, res) => {
    res.json({ bootTime: BOOT_TIME.toISOString() });
});

// Docker container stats
app.get('/api/docker', (req, res) => {
    try {
        const out = execSync(
            'docker stats --no-stream --format "{{.ID}}|{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}"',
            { timeout: 8000 }
        ).toString().trim();

        if (!out) return res.json([]);

        const containers = out.split('\n').map(line => {
            const [id, name, cpu, memUsage, memPerc] = line.split('|');
            const [memUsed, memLimit] = (memUsage || '').split(' / ');
            return {
                id: (id || '').trim(),
                name: (name || '').trim(),
                cpu: (cpu || '0%').trim(),
                memUsed: (memUsed || '--').trim(),
                memLimit: (memLimit || '--').trim(),
                memPerc: (memPerc || '0%').trim(),
                status: 'running'
            };
        });

        res.json(containers);
    } catch (e) {
        res.json([]);
    }
});

// Top processes by memory
app.get('/api/processes', async (req, res) => {
    try {
        const data = await si.processes();
        const top = data.list
            .filter(p => p.name && p.mem > 0)
            .sort((a, b) => b.mem - a.mem)
            .slice(0, 10)
            .map(p => ({
                name: p.name,
                cpu: p.cpu.toFixed(1),
                mem: (p.mem).toFixed(1),
                memMb: (p.memVsz / 1024).toFixed(0)
            }));
        res.json(top);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Archive old data
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ARCHIVE_DIR = '/var/www/deltavare/archives';

function archiveAndClean() {
    try {
        if (!fs.existsSync(ARCHIVE_DIR)) fs.mkdirSync(ARCHIVE_DIR, { recursive: true });

        // Cutoff = PKT now minus 30 days
        const cutoff = new Date(Date.now() + 5 * 60 * 60 * 1000 - 30 * 24 * 3600000)
            .toISOString().replace('T', ' ').substring(0, 19);

        const old = db.prepare(
            "SELECT * FROM stats WHERE time < ? ORDER BY id ASC"
        ).all(cutoff);

        if (old.length === 0) {
            console.log('DB cleanup: nothing to archive yet.');
            return;
        }

        const header = 'id,temp,load,ram,time\n';
        const csv = header + old.map(r =>
            `${r.id},${r.temp},${r.load},${r.ram},${r.time}`
        ).join('\n');

        const from = old[0].time.split(' ')[0];
        const to   = old[old.length - 1].time.split(' ')[0];
        const csvFile  = path.join(ARCHIVE_DIR, `stats_${from}_to_${to}.csv`);
        const gzipFile = csvFile + '.gz';

        fs.writeFileSync(csvFile, csv);

        const input  = fs.createReadStream(csvFile);
        const output = fs.createWriteStream(gzipFile);
        const gz     = zlib.createGzip({ level: 9 });

        input.pipe(gz).pipe(output);

        output.on('finish', () => {
            fs.unlinkSync(csvFile);
            db.prepare("DELETE FROM stats WHERE time < ?").run(cutoff);
            console.log(`DB cleanup: archived ${old.length} rows to ${gzipFile}`);
        });

    } catch (e) {
        console.error('Archive/cleanup error:', e);
    }
}

archiveAndClean();
setInterval(archiveAndClean, 86400000);

app.listen(port, () => console.log(`Deltavare Monitor active on port ${port}`));
