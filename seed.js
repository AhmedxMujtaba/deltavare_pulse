const Database = require('better-sqlite3');

// 1. ABSOLUTE PATH: Target the exact production database
const db = new Database('/var/www/deltavare/database.db');

console.log(">> Initiating Deltavare Database Injection...");

// Initialize tables just in case
db.exec("CREATE TABLE IF NOT EXISTS stats (id INTEGER PRIMARY KEY AUTOINCREMENT, temp TEXT, load TEXT, ram TEXT, time DATETIME DEFAULT CURRENT_TIMESTAMP)");
db.exec("CREATE TABLE IF NOT EXISTS energy_daily (date TEXT PRIMARY KEY, kwh REAL)");

// ---------------------------------------------------------
// PART A: Seed 40 Days of Lifetime Energy (For the Bar Chart)
// ---------------------------------------------------------
console.log(">> Injecting 40 days of Lifetime Energy data...");
const insertEnergy = db.prepare("INSERT OR REPLACE INTO energy_daily (date, kwh) VALUES (?, ?)");

// Using a transaction makes database inserts 100x faster
db.transaction(() => {
    for (let i = 40; i >= 1; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        
        // Generate random kWh between 0.35 and 0.85
        const kwh = (Math.random() * 0.5 + 0.35).toFixed(3);
        insertEnergy.run(dateStr, kwh);
    }
})();

// ---------------------------------------------------------
// PART B: Seed 24 Hours of High-Res Stats (For the Line Charts)
// ---------------------------------------------------------
console.log(">> Injecting 24 hours of high-res system stats...");
const insertStat = db.prepare("INSERT INTO stats (temp, load, ram, time) VALUES (?, ?, ?, ?)");

const now = new Date();

db.transaction(() => {
    // Generate 1 reading per minute for the last 24 hours (1440 rows)
    for (let i = 1440; i >= 0; i--) {
        const pastTime = new Date(now.getTime() - (i * 60000));
        const timeStr = pastTime.toISOString().replace('T', ' ').substring(0, 19);
        
        // Math magic to create a realistic "server load wave"
        const wave = Math.sin(i / 100); 
        
        // Base values + wave modifier + slight random noise
        const temp = (45 + (wave * 8) + (Math.random() * 3)).toFixed(1);
        const load = (25 + (wave * 20) + (Math.random() * 5)).toFixed(1);
        const ram = Math.floor(800 + (wave * 100) + (Math.random() * 50)).toString();
        
        insertStat.run(temp, load, ram, timeStr);
    }
})();

console.log(">> INJECTION COMPLETE! You can refresh the dashboard.");
